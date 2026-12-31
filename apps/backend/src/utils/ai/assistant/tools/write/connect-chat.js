'use strict';

/** Connect: answer a customer, let Nexa carry on a chat, close or hand over a chat. */

const { AiError } = require('@webfudge/ai');
const { runController } = require('../../run-controller');
const { appIsFull, invalid } = require('./common');
const { assertUndoWindow, teammate, nameOf, sentence, rows } = require('./edit-tool');

const CONNECT = 'api::connect.connect';
const conversationId = { type: 'integer', required: true, min: 1, description: 'Look the chat up first' };
const link = (id) => `/inbox?c=${id}`;

/** The chat as the user may see it in the Inbox (agents only see their own and unassigned chats). */
const chatFor = async (strapi, actor, id) => (await runController(strapi, CONNECT, 'getConversation', { state: actor.ctx.state, params: { id } })).data;
const nameIn = (c) => [c.contact?.firstName, c.contact?.lastName].filter(Boolean).join(' ') || c.contact?.phone || 'this customer';
const base = (strapi) => ({ app: 'connect', permission: { app: 'connect', module: 'inbox', access: 'write' }, canWrite: async (actor, _i, orgId) => Boolean(actor.id) && (await appIsFull(strapi, orgId, 'connect')) });

const sendReply = (strapi) => ({
  ...base(strapi),
  key: 'connect.send_reply', action: 'connect.chat.reply', label: 'send a reply', outbound: true,
  description: 'Propose a reply to a customer in an existing chat (WhatsApp, web chat, Instagram, email, SMS). Read the chat first and write the full message in the customer\'s language. It is sent only when the user presses Send on the card.',
  schema: { properties: { conversationId, message: { type: 'string', required: true, maxLength: 3000 } } },
  async preview(input, { actor }) {
    const c = await chatFor(strapi, actor, input.conversationId);
    return { verb: 'send', title: 'Reply', summary: `To ${nameIn(c)}`, fields: rows([['On', c.channel?.type && sentence(c.channel.type)], ['Message', input.message]]), warnings: c.status === 'resolved' ? ['This chat is closed. Sending reopens the conversation with the customer.'] : [] };
  },
  async execute(input, { actor }) {
    const c = await chatFor(strapi, actor, input.conversationId);
    await runController(strapi, CONNECT, 'sendMessage', { state: actor.ctx.state, params: { id: c.id }, body: { type: 'text', body: input.message } });
    return { result: { id: c.id, name: `Chat with ${nameIn(c)}`, app: 'connect', url: link(c.id) }, subject: { type: 'connect_conversation', id: c.id }, summary: `Replied to ${nameIn(c)}` };
  },
});

const letNexaChat = (strapi) => ({
  ...base(strapi),
  key: 'connect.let_nexa_chat', action: 'connect.chat.hand_to_ai', label: 'let Nexa answer a chat', outbound: true,
  description: 'Propose that the AI itself keeps talking with this customer until a goal is reached, for example "answer questions about pricing and book a call". A person can step in at any time.',
  schema: { properties: { conversationId, goal: { type: 'string', required: true, maxLength: 500 } } },
  async preview(input, { orgId, actor }) {
    const ready = await require('../../../../connect-ai/agent').readiness(orgId);
    if (!ready.ok) throw invalid(ready.message);
    const c = await chatFor(strapi, actor, input.conversationId);
    return { verb: 'start', title: 'Nexa takes this chat', summary: `With ${nameIn(c)}`, fields: [{ label: 'Goal', value: input.goal }], warnings: ['Nexa will answer this customer by itself until the goal is reached or it needs a person.'] };
  },
  async execute(input, { orgId, actor }) {
    const c = await chatFor(strapi, actor, input.conversationId);
    const r = await require('../../../../connect-ai/agent').takeOver(orgId, c.id, { goal: input.goal, by: 'assistant' });
    if (!r.ok) throw invalid(r.message);
    return { result: { id: c.id, name: `Chat with ${nameIn(c)}`, app: 'connect', url: link(c.id) }, subject: { type: 'connect_conversation', id: c.id }, summary: `Nexa took over the chat with ${nameIn(c)}` };
  },
});

const updateChat = (strapi) => {
  const apply = async (actor, id, { status, assignee }) => {
    if (assignee !== undefined) await runController(strapi, CONNECT, 'assignConversation', { state: actor.ctx.state, params: { id }, body: { userId: assignee } });
    if (status) await runController(strapi, CONNECT, 'setConversationStatus', { state: actor.ctx.state, params: { id }, body: { status } });
  };
  return {
    ...base(strapi),
    key: 'connect.update_chat', action: 'connect.chat.update', label: 'update a chat',
    description: 'Propose closing (resolved), reopening or parking a chat, or handing it to a teammate.',
    schema: { properties: { conversationId, status: { type: 'string', enum: ['open', 'pending', 'resolved'] }, assigneeUserId: { type: 'integer', min: 1 } } },
    async preview(input, { orgId, actor }) {
      if (!input.status && !input.assigneeUserId) throw invalid('Say what should change.');
      const c = await chatFor(strapi, actor, input.conversationId);
      const to = input.assigneeUserId ? nameOf(await teammate(strapi, orgId, input.assigneeUserId)) : null;
      return { verb: 'update', title: 'Update chat', summary: `With ${nameIn(c)}`, warnings: [], fields: rows([['Status', input.status && `${sentence(c.status)} → ${sentence(input.status)}`], ['Assigned to', to && `${nameOf(c.assignee) || 'Nobody'} → ${to}`]]) };
    },
    async execute(input, { actor }) {
      const c = await chatFor(strapi, actor, input.conversationId);
      await apply(actor, c.id, { status: input.status, assignee: input.assigneeUserId });
      return { result: { id: c.id, name: `Chat with ${nameIn(c)}`, app: 'connect', url: link(c.id) }, undoData: { id: c.id, before: { ...(input.status && { status: c.status }), ...(input.assigneeUserId && { assignee: c.assignee?.id ?? null }) } }, subject: { type: 'connect_conversation', id: c.id }, summary: `Updated the chat with ${nameIn(c)}` };
    },
    async undo({ id, before }, { record, actor }) {
      assertUndoWindow(record);
      if (!before) throw new AiError('This cannot be undone.', { code: 'AI_UNDO_EXPIRED', status: 409 });
      await apply(actor, id, before);
    },
  };
};

module.exports = [sendReply, letNexaChat, updateChat];
