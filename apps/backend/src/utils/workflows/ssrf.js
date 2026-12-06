'use strict';

/** SSRF guard for webhook actions: https/http only, optional allow-list, never private/internal addresses. */
const dns = require('node:dns').promises;
const net = require('node:net');

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    const hex = v.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hex) { const n = (parseInt(hex[1], 16) << 16) | parseInt(hex[2], 16); return isPrivateIp([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255].join('.')); }
    return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb');
  }
  return true;
}

function allowList() {
  return String(process.env.WORKFLOW_WEBHOOK_ALLOWLIST || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}

const blocked = (msg) => Object.assign(new Error(msg), { code: 'URL_BLOCKED', retryable: false });

/** Throws URL_BLOCKED unless the URL is safe to call. Returns the pinned address to connect to. */
async function assertSafeUrl(raw, { lookup = (h) => dns.lookup(h, { all: true }), ignoreAllowList = false } = {}) {
  let u;
  try {
    u = new URL(String(raw));
  } catch {
    throw blocked('Webhook URL is not valid.');
  }
  if (!['https:', 'http:'].includes(u.protocol)) throw blocked('Webhook URL must be http or https.');
  if (u.username || u.password) throw blocked('Webhook URL must not contain credentials.');
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const list = ignoreAllowList ? [] : allowList();
  if (list.length && !list.some((a) => host === a || host.endsWith(`.${a}`))) throw blocked(`Webhook host ${host} is not on the allow-list.`);
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) throw blocked('Webhook URL points at an internal address.');
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host);
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw blocked('Webhook URL points at a private or internal address.');
  return { url: u, address: addrs[0].address };
}

module.exports = { isPrivateIp, assertSafeUrl };
