'use strict';

/** Minimal RFC 822 builder for the Gmail send API (multipart/alternative, UTF-8, RFC 2047 subject). */
const crypto = require('node:crypto');

const encWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);
const noCrlf = (s) => String(s ?? '').replace(/[\r\n]+/g, ' ').trim();
const b64lines = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');

function buildMime({ from, to, cc = [], subject, text, html, messageId, inReplyTo, references }) {
  const boundary = `wf_${crypto.randomBytes(12).toString('hex')}`;
  const headers = [
    `From: ${noCrlf(from)}`,
    `To: ${to.map(noCrlf).join(', ')}`,
    cc.length ? `Cc: ${cc.map(noCrlf).join(', ')}` : null,
    `Subject: ${encWord(noCrlf(subject))}`,
    `Message-ID: ${messageId}`,
    inReplyTo ? `In-Reply-To: ${noCrlf(inReplyTo)}` : null,
    references ? `References: ${noCrlf(references)}` : null,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ].filter(Boolean);
  const part = (type, body) => `--${boundary}\r\nContent-Type: ${type}; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64lines(body)}\r\n`;
  return `${headers.join('\r\n')}\r\n\r\n${part('text/plain', text)}${part('text/html', html)}--${boundary}--`;
}

module.exports = { buildMime };
