'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAiClient, createMockProvider, runToolLoop, validateToolInput, toApiName, AiCreditsExhaustedError } = require('../src');

const countTool = (extra = {}) => ({
  key: 'grow.leads_summary',
  description: 'Count leads.',
  input: { type: 'object', properties: { days: { type: 'integer', maximum: 365 }, by: { type: 'string', enum: ['status', 'source'] } }, required: ['days'], additionalProperties: false },
  run: async (input) => ({ days: input.days, total: 12, converted: 3 }),
  ...extra,
});

function setup(responses, meter) {
  const provider = createMockProvider({ responses });
  const client = createAiClient({ provider, meter, retries: 0 });
  return { provider, client };
}

test('tool names are API safe', () => {
  assert.equal(toApiName('grow.leads_summary'), 'grow__leads_summary');
  assert.equal(toApiName('a b/c'), 'a_b_c');
});

test('validateToolInput: required, unknown keys, types, enum, bounds', () => {
  const schema = countTool().input;
  assert.equal(validateToolInput(schema, { days: 30 }), null);
  assert.match(validateToolInput(schema, {}), /Missing required/);
  assert.match(validateToolInput(schema, { days: 30, x: 1 }), /Unknown field/);
  assert.match(validateToolInput(schema, { days: 'a' }), /must be integer/);
  assert.match(validateToolInput(schema, { days: 30, by: 'owner' }), /one of/);
  assert.match(validateToolInput(schema, { days: 999 }), /too large/);
  assert.match(validateToolInput(schema, 'x'), /object/);
});

test('loop runs a tool, feeds the result back and returns the final text', async () => {
  const { client, provider } = setup([
    { toolCalls: [{ name: 'grow__leads_summary', input: { days: 30 } }] },
    'You had 12 leads and 3 converted.',
  ]);
  const seen = [];
  const out = await runToolLoop(client, {
    feature: 'assistant.chat',
    system: 'sys',
    messages: [{ role: 'user', content: 'How many leads in 30 days?' }],
    tools: [countTool()],
    onToolCall: (c) => seen.push(c),
  });
  assert.equal(out.text, 'You had 12 leads and 3 converted.');
  assert.equal(out.steps, 2);
  assert.equal(out.hitStepLimit, false);
  assert.deepEqual(out.toolsUsed, ['grow.leads_summary']);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].ok, true);

  // Second request carries the assistant tool_use turn and a matching tool_result.
  const second = provider.calls[1].messages;
  assert.equal(second[1].role, 'assistant');
  const use = second[1].content.find((b) => b.type === 'tool_use');
  assert.equal(second[2].role, 'user');
  assert.equal(second[2].content[0].tool_use_id, use.id);
  assert.match(second[2].content[0].content, /<tool_data tool="grow.leads_summary">/);
  assert.match(second[2].content[0].content, /"total":12/);
  // Tools are declared with API-safe names and a JSON schema.
  assert.equal(provider.calls[0].tools[0].name, 'grow__leads_summary');
  assert.ok(provider.calls[0].tools[0].input_schema.properties.days);
  assert.ok(out.usage.inputTokens > 0);
  assert.ok(out.credits >= 2); // two metered calls, 1 credit minimum each
});

test('unknown tool and invalid input become error results and the loop continues', async () => {
  let ran = 0;
  const { client, provider } = setup([
    { toolCalls: [{ name: 'does__not_exist', input: {} }, { name: 'grow__leads_summary', input: { days: 'x' } }] },
    'Sorry, I could not look that up.',
  ]);
  const out = await runToolLoop(client, {
    feature: 'assistant.chat',
    messages: [{ role: 'user', content: 'hi' }],
    tools: [countTool({ run: async () => { ran += 1; return {}; } })],
  });
  assert.equal(ran, 0);
  assert.equal(out.text, 'Sorry, I could not look that up.');
  const results = provider.calls[1].messages[2].content;
  assert.equal(results.length, 2);
  assert.ok(results.every((r) => r.is_error));
  assert.match(results[0].content, /Unknown tool/);
  assert.match(results[1].content, /must be integer/);
  assert.deepEqual(out.toolsUsed, []);
});

test('runTool hook decides execution; unexposed errors are generic, exposed ones are shown', async () => {
  const { client, provider } = setup([
    { toolCalls: [{ name: 'grow__leads_summary', input: { days: 7 } }] },
    { toolCalls: [{ name: 'grow__leads_summary', input: { days: 8 } }] },
    'done',
  ]);
  let n = 0;
  const out = await runToolLoop(client, {
    feature: 'assistant.chat',
    messages: [{ role: 'user', content: 'x' }],
    tools: [countTool()],
    runTool: async () => {
      n += 1;
      if (n === 1) throw new Error('SELECT * FROM secrets failed');
      const e = new Error('You do not have access to leads.');
      e.expose = true;
      throw e;
    },
  });
  assert.equal(out.text, 'done');
  const r1 = provider.calls[1].messages[2].content[0].content;
  const r2 = provider.calls[2].messages[4].content[0].content;
  assert.doesNotMatch(r1, /secrets/);
  assert.match(r1, /The tool failed/);
  assert.match(r2, /do not have access to leads/);
});

test('a fatal (abort) tool error stops the loop', async () => {
  const { client } = setup([{ toolCalls: [{ name: 'grow__leads_summary', input: { days: 1 } }] }, 'never']);
  await assert.rejects(
    runToolLoop(client, {
      feature: 'assistant.chat',
      messages: [{ role: 'user', content: 'x' }],
      tools: [countTool()],
      runTool: async () => { const e = new Error('stop'); e.abort = true; throw e; },
    }),
    /stop/
  );
});

test('step limit: last step is forced to plain text and flagged', async () => {
  const ask = { toolCalls: [{ name: 'grow__leads_summary', input: { days: 1 } }] };
  const { client, provider } = setup([ask, ask, 'Here is what I found so far.']);
  const out = await runToolLoop(client, {
    feature: 'assistant.chat',
    messages: [{ role: 'user', content: 'x' }],
    tools: [countTool()],
    maxSteps: 3,
  });
  assert.equal(out.steps, 3);
  assert.equal(provider.calls.length, 3);
  assert.equal(provider.calls[0].toolChoice, undefined);
  assert.equal(provider.calls[2].toolChoice, 'none');
  assert.equal(out.hitStepLimit, true);
  assert.equal(out.text, 'Here is what I found so far.');
});

test('a model that ignores toolChoice none on the last step does not loop forever', async () => {
  const ask = { toolCalls: [{ name: 'grow__leads_summary', input: { days: 1 } }] };
  const { client, provider } = setup([ask, ask]);
  const out = await runToolLoop(client, {
    feature: 'assistant.chat',
    messages: [{ role: 'user', content: 'x' }],
    tools: [countTool()],
    maxSteps: 2,
  });
  assert.equal(provider.calls.length, 2);
  assert.equal(out.hitStepLimit, true);
  assert.equal(out.text, '');
});

test('big tool results are cut and marked', async () => {
  const { client, provider } = setup([{ toolCalls: [{ name: 'grow__leads_summary', input: { days: 1 } }] }, 'ok']);
  await runToolLoop(client, {
    feature: 'assistant.chat',
    messages: [{ role: 'user', content: 'x' }],
    tools: [countTool({ run: async () => ({ rows: 'x'.repeat(5000) }) })],
    maxResultChars: 200,
  });
  const content = provider.calls[1].messages[2].content[0].content;
  assert.match(content, /truncated="true"/);
  assert.ok(content.length < 400);
});

test('credit exhaustion from the meter stops the loop between steps', async () => {
  let checks = 0;
  const meter = {
    check: async () => { checks += 1; if (checks === 2) throw new AiCreditsExhaustedError({ allowance: 100, used: 100 }); },
    record: async () => {},
  };
  const { client } = setup([{ toolCalls: [{ name: 'grow__leads_summary', input: { days: 1 } }] }, 'never reached'], meter);
  await assert.rejects(
    runToolLoop(client, { feature: 'assistant.chat', messages: [{ role: 'user', content: 'x' }], tools: [countTool()] }),
    (e) => e.code === 'AI_CREDITS_EXHAUSTED'
  );
});

test('no tools: behaves like a single call', async () => {
  const { client, provider } = setup(['plain answer']);
  const out = await runToolLoop(client, { feature: 'assistant.chat', messages: [{ role: 'user', content: 'hi' }] });
  assert.equal(out.text, 'plain answer');
  assert.equal(out.steps, 1);
  assert.equal(provider.calls[0].tools, undefined);
});
