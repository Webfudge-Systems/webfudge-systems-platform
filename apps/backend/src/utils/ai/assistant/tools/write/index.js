'use strict';

/**
 * Assistant write tools (roadmap step 2). Contract: docs/FUDGE_AI_ASSISTANT_STEP2.md.
 *
 *   registerWriteActions(runner, strapi)  defines one agent action per tool on the P5 runner
 *   writeTools(strapi)                    registry-shaped tools for the step-1 tool loop
 *
 * A write tool's `run` only ever creates a pending proposal. Execution is the action's `execute`,
 * reached solely through runner.approve (a human click on the card, or the Accounts queue).
 */

const { AiError } = require('@webfudge/ai');
const { createProposalService } = require('./proposals');
const { validateInput, toJsonSchema } = require('./validate');

const factories = [
  require('./grow-create-lead'),
  require('./grow-create-contact'),
  require('./work-create-task'),
  require('./invoice-create-draft'),
  require('./people-request-leave'),
  ...require('./grow-records'),
  ...require('./grow-automations'),
  ...require('./work-records'),
  ...require('./connect-chat'),
];

const defs = new WeakMap();
function definitions(strapi) {
  if (!defs.has(strapi)) defs.set(strapi, factories.map((f) => f(strapi)));
  return defs.get(strapi);
}

function registerWriteActions(runner, strapi) {
  for (const tool of definitions(strapi)) {
    runner.define({
      key: tool.action,
      label: tool.label,
      outbound: Boolean(tool.outbound), // true = the customer gets a message (chat replies)
      requiresApproval: true, // but a human confirms before it executes
      permission: (actor, input) => tool.canWrite(actor, input, actor.orgId),
      describe: (input) => tool.label.replace(/^./, (c) => c.toUpperCase()) + (input?.name || input?.companyName || input?.billToName ? ` "${input.name || input.companyName || input.billToName}"` : ''),
      async execute(rawInput, { actor, orgId, record }) {
        const exp = record?.aiMeta?.expiresAt ? Date.parse(record.aiMeta.expiresAt) : null;
        if (exp && exp < Date.now()) throw new AiError('This suggestion expired before it was confirmed. Ask again to get a fresh one.', { code: 'AI_PROPOSAL_EXPIRED', status: 410 });
        const input = validateInput(tool.schema, rawInput); // stored JSON is not trusted either
        // Records belong to the person who asked, even when a manager confirms from the queue.
        const userId = record?.actorId ?? actor?.id;
        return tool.execute(input, { orgId, userId, actor: { ...actor, id: userId }, record });
      },
      undo: tool.undo ? (undoData, ctx) => tool.undo(undoData, ctx) : undefined, // a sent message cannot be taken back
    });
  }
}

/**
 * Registry-shaped tools. `getRunner` is `() => getActionRunner(strapi)` (lazy to avoid a require cycle).
 * Tool `run` args follow the step-1 contract: ({ strapi, ctx, orgId, user, conversationId? }, input).
 */
function writeTools(strapi, getRunner) {
  const tools = definitions(strapi);
  const service = createProposalService(strapi, { propose: (a) => getRunner().propose(a) }, tools);
  return tools.map((t) => ({
    key: t.key,
    app: t.app,
    write: true,
    action: t.action,
    permission: t.permission,
    description: t.description,
    input: toJsonSchema({ type: 'object', properties: t.schema.properties }),
    /** Human-readable summary and field list for a given (validated) input. */
    preview: (input, env) => t.preview(validateInput(t.schema, input), env),
    /** Loop-facing: creates a pending proposal and returns "awaiting_confirmation". Never writes domain data. */
    async run({ ctx, orgId, user, conversationId = null }, input) {
      const actor = { id: user?.id ?? ctx?.state?.user?.id ?? null, orgId, ctx: { state: ctx.state } };
      return service.propose({ toolKey: t.key, rawInput: input, actor, orgId, conversationId });
    },
  }));
}

module.exports = { registerWriteActions, writeTools, definitions };
