'use strict';

/**
 * Deterministic provider for tests and local end-to-end runs (AI_PROVIDER=mock).
 *
 *   const provider = createMockProvider({ responses: ['{"score": 80}', new Error('boom')] });
 *   const provider = createMockProvider({ respond: (req) => ({ text: '...' }) });
 *
 * Each queued item is a string (the text), an object { text, usage, stopReason, delayMs, toolCalls } or an
 * Error to throw. `toolCalls: [{ name, input }]` makes the mock ask for tools (stopReason "tool_use"),
 * like the real provider: `toolCalls` come back with ids and `content` holds the blocks to echo. With nothing queued and no `respond`, it answers with `defaultText`.
 * Every request is kept in `provider.calls` for assertions.
 */

function createMockProvider({ responses = [], respond, defaultText = 'ok', supportsJsonSchema = true } = {}) {
  const queue = [...responses];
  const calls = [];

  async function complete(req) {
    calls.push(req);
    let item = queue.length ? queue.shift() : respond ? await respond(req, calls.length) : defaultText;
    if (item instanceof Error) throw item;
    if (typeof item === 'string') item = { text: item };
    if (item.delayMs) await new Promise((r) => setTimeout(r, item.delayMs));
    const inputChars = JSON.stringify(req.messages || []).length + String(req.system || '').length;
    const toolCalls = (item.toolCalls || []).map((c, i) => ({ id: c.id || `toolu_mock_${calls.length}_${i}`, name: c.name, input: c.input || {} }));
    const content = [
      ...(item.text ? [{ type: 'text', text: item.text }] : []),
      ...toolCalls.map((c) => ({ type: 'tool_use', id: c.id, name: c.name, input: c.input })),
    ];
    return {
      text: item.text ?? '',
      toolCalls,
      content,
      model: item.model || req.model,
      stopReason: item.stopReason || (toolCalls.length ? 'tool_use' : 'end_turn'),
      usage: item.usage || {
        inputTokens: Math.ceil(inputChars / 4),
        outputTokens: Math.ceil(String(item.text ?? '').length / 4),
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      },
    };
  }

  return {
    name: 'mock',
    supportsJsonSchema,
    complete,
    calls,
    push: (...items) => queue.push(...items),
  };
}

module.exports = { createMockProvider };
