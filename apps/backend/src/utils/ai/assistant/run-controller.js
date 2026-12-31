'use strict';

/**
 * Runs one of our own API controllers for the signed-in user, inside this process. Nexa then follows exactly the same
 * rules as the screens (permissions, owner checks, activity log, notifications) instead of keeping a second copy of them.
 * Whatever the controller refuses comes back as an AiError with the controller's own message.
 */

const { AiError } = require('@webfudge/ai');

/** The model can read and react to these: a missing record or a bad value becomes "invalid input". */
const readable = (status) => ([400, 404, 409, 422].includes(status) ? 422 : status);

function refuse(status, fallback) {
  return (message, details) => {
    throw new AiError(message || fallback, { code: status === 403 ? 'AI_ACTION_FORBIDDEN' : 'AI_ACTION_REFUSED', status: readable(status), details });
  };
}

async function runController(strapi, uid, action, { state, params = {}, query = {}, body = {} } = {}) {
  const ctx = {
    state: { ...state },
    params,
    query,
    status: 200,
    body: undefined,
    request: { body: { data: body }, query, headers: {}, header: {}, files: {} },
    headers: {},
    get: () => '',
    set: () => {},
    badRequest: refuse(400, 'That is not valid.'),
    unauthorized: refuse(403, 'Sign in first.'),
    forbidden: refuse(403, 'You do not have access to that.'),
    notFound: refuse(404, 'That was not found.'),
    conflict: refuse(409, 'That changed in the meantime.'),
  };
  const returned = await strapi.controller(uid)[action](ctx);
  const out = returned ?? ctx.body;
  if (ctx.status >= 400) refuse(ctx.status, 'That did not work.')(out?.error?.message || out?.message);
  return out;
}

module.exports = { runController };
