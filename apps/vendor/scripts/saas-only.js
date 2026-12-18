#!/usr/bin/env node
'use strict';

/**
 * Runs the given command only in SaaS mode (NEXT_PUBLIC_PLATFORM_MODE=saas), otherwise
 * exits 0 without doing anything. Keeps the Vendor console out of the Internal build:
 * `turbo run build` still visits this workspace, but it does nothing there.
 *   node scripts/saas-only.js next build
 */
const { spawnSync } = require('node:child_process');

function isSaasEnv(env = process.env) {
  return String(env.NEXT_PUBLIC_PLATFORM_MODE || '').trim().toLowerCase() === 'saas';
}

module.exports = { isSaasEnv };

if (require.main === module) {
  const cmd = process.argv.slice(2);
  if (!isSaasEnv()) {
    console.log('[vendor] Skipped: the Vendor console is SaaS only (set NEXT_PUBLIC_PLATFORM_MODE=saas).');
    process.exit(0);
  }
  const win = process.platform === 'win32';
  const quote = (a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
  const r = win
    ? spawnSync(cmd.map(quote).join(' '), { stdio: 'inherit', shell: true })
    : spawnSync(cmd[0], cmd.slice(1), { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
