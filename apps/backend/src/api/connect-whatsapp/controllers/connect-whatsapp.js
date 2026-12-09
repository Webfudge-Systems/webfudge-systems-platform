'use strict';

const { isSaas } = require('../../../utils/platform');

const RAW = Symbol.for('unparsedBody');
const send = (ctx, r) => {
  ctx.status = r.status;
  ctx.body = r.body;
};

module.exports = {
  async webhook(ctx) {
    if (!isSaas()) return ctx.notFound();
    const { channelId, secret } = ctx.params;
    const r = await require('../../../utils/connect-whatsapp').handleWebhook({
      channelId, urlSecret: secret, rawBody: ctx.request.body?.[RAW],
      signature: ctx.get('x-gupshup-signature') || ctx.get('x-hub-signature-256'), body: ctx.request.body,
    });
    send(ctx, r);
  },

  /** Lets an operator (or Gupshup's URL check) confirm the URL + secret without sending a payload. */
  async ping(ctx) {
    if (!isSaas()) return ctx.notFound();
    const r = await require('../../../utils/connect-whatsapp').handleWebhook({ channelId: ctx.params.channelId, urlSecret: ctx.params.secret, rawBody: null, signature: null, urlOnly: true, body: { type: 'ping' } });
    if (r.status === 200) ctx.body = { ok: true };
    else send(ctx, r);
  },
};
