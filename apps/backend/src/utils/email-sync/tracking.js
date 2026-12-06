'use strict';

/**
 * Open and click tracking for emails sent from Grow.
 *  - pixel:  <img src=".../api/email-track/o/<trackingId>.gif">
 *  - links:  every http(s) link in the body is rewritten to .../api/email-track/c/<trackingId>?u=<url>&s=<hmac>
 * The click redirect only follows URLs whose signature matches, so it cannot be used as an open redirect.
 * Limits: image proxies (Apple Mail Privacy Protection, Gmail) can pre-load the pixel, so "opens" are a hint, not proof.
 */
const crypto = require('node:crypto');
const { emailConfig, hmac, safeEqual } = require('./config');

// 1x1 transparent GIF
const PIXEL_GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

const newTrackingId = () => crypto.randomBytes(16).toString('hex');
const TRACKING_ID_RE = /^[a-f0-9]{32}$/;

const linkSig = (trackingId, url, cfg) => hmac(`${trackingId}|${url}`, cfg);

function clickUrl(trackingId, url, cfg = emailConfig()) {
  const u = Buffer.from(url).toString('base64url');
  return `${cfg.publicUrl}/api/email-track/c/${trackingId}?u=${u}&s=${linkSig(trackingId, url, cfg)}`;
}

/** Returns the original URL when the signature matches and it is http(s); otherwise null. */
function verifyClick(trackingId, u, s, cfg = emailConfig()) {
  if (!TRACKING_ID_RE.test(String(trackingId || ''))) return null;
  let url;
  try {
    url = Buffer.from(String(u || ''), 'base64url').toString('utf8');
  } catch (_) {
    return null;
  }
  if (!/^https?:\/\//i.test(url) || !safeEqual(s, linkSig(trackingId, url, cfg))) return null;
  return url;
}

/** Rewrites links and appends the pixel. `html` must already be sanitized/escaped. */
function applyTracking(html, trackingId, cfg = emailConfig()) {
  if (!cfg.publicUrl) return html;
  const rewritten = String(html).replace(/(<a\s[^>]*?href=")(https?:\/\/[^"]+)(")/gi, (_m, a, url, z) => {
    const original = url.replace(/&amp;/g, '&');
    return `${a}${clickUrl(trackingId, original, cfg)}${z}`;
  });
  const pixel = `<img src="${cfg.publicUrl}/api/email-track/o/${trackingId}.gif" width="1" height="1" alt="" style="display:none" />`;
  return `${rewritten}${pixel}`;
}

module.exports = { PIXEL_GIF, TRACKING_ID_RE, newTrackingId, clickUrl, verifyClick, applyTracking };
