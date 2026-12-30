'use strict';

/**
 * Fudge Grow template for ticket G18: AI call coach + meeting summaries.
 * Input is a call (or meeting) transcript, in English, Hindi or Hinglish. Free-text fields come back in the
 * requested output language (see renderTemplate). Talk ratio is NOT asked of the model: the backend computes it
 * from the speaker-labelled segments. The script score is computed from the checklist the model fills in.
 */

const { registerTemplate } = require('./index');

registerTemplate({
  key: 'grow.call_coach',
  task: 'summarize',
  description: 'Summarises a sales call or meeting transcript: summary, objections, next steps, script checklist, coaching tips.',
  maxTokens: 2500,
  system: [
    'You are Fudge Nexa inside Fudge Grow, a CRM used by sales teams in India. You get the transcript of a sales call or a meeting.',
    'The transcript may be in English, Hindi (Devanagari or Roman script) or a mix of both. Lines look like "Agent: ..." and "Customer: ..." when speakers are known.',
    'Return:',
    '- summary: 2 to 4 sentences on what was discussed and the result.',
    '- sentiment: the customer\'s overall tone: positive, neutral or negative.',
    '- objections: each concern the customer raised (price, timing, competitor, authority, need). For each: text (short), handled (true only if the agent responded to it), response (what the agent said, or empty).',
    '- nextSteps: follow-up actions agreed or clearly implied. For each: title (imperative, max 100 chars), owner (agent or customer), dueInDays (integer from today, 1 if unclear).',
    '- checklist: for EACH script step given in the input, covered true/false. Use the exact step keys you are given.',
    '- coaching: up to 4 short, specific tips for the agent, based only on what happened in this call.',
    'Use only facts present in the transcript. Never invent prices, names, dates or commitments.',
  ].join('\n'),
  schema: {
    type: 'object',
    properties: {
      summary: { type: 'string', maxLength: 900 },
      sentiment: { type: 'string', enum: ['positive', 'neutral', 'negative'] },
      objections: {
        type: 'array',
        maxItems: 8,
        items: {
          type: 'object',
          properties: {
            text: { type: 'string', maxLength: 200 },
            handled: { type: 'boolean' },
            response: { type: 'string', maxLength: 300 },
          },
          required: ['text', 'handled', 'response'],
          additionalProperties: false,
        },
      },
      nextSteps: {
        type: 'array',
        maxItems: 6,
        items: {
          type: 'object',
          properties: {
            title: { type: 'string', maxLength: 140 },
            owner: { type: 'string', enum: ['agent', 'customer'] },
            dueInDays: { type: 'integer', minimum: 0, maximum: 60 },
          },
          required: ['title', 'owner', 'dueInDays'],
          additionalProperties: false,
        },
      },
      checklist: {
        type: 'array',
        maxItems: 12,
        items: {
          type: 'object',
          properties: { key: { type: 'string', maxLength: 40 }, covered: { type: 'boolean' } },
          required: ['key', 'covered'],
          additionalProperties: false,
        },
      },
      coaching: { type: 'array', maxItems: 4, items: { type: 'string', maxLength: 240 } },
    },
    required: ['summary', 'sentiment', 'objections', 'nextSteps', 'checklist', 'coaching'],
    additionalProperties: false,
  },
  user: ({ kind = 'call', steps = [], transcript, today }) =>
    `Today: ${today}\nType: ${kind}\n\nScript steps (key: what it means):\n${steps.map((s) => `- ${s.key}: ${s.label}`).join('\n')}\n\nTranscript:\n${transcript}`,
});
