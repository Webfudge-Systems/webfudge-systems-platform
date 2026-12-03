import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'

const { isSaasEnv } = createRequire(import.meta.url)('../scripts/saas-only.js')

test('only saas mode runs Connect', () => {
  assert.equal(isSaasEnv({ NEXT_PUBLIC_PLATFORM_MODE: 'saas' }), true)
  assert.equal(isSaasEnv({ NEXT_PUBLIC_PLATFORM_MODE: ' SaaS ' }), true)
  assert.equal(isSaasEnv({ NEXT_PUBLIC_PLATFORM_MODE: 'internal' }), false)
  assert.equal(isSaasEnv({}), false)
})

test('internal mode skips the command and exits 0', () => {
  const env = { ...process.env, NEXT_PUBLIC_PLATFORM_MODE: 'internal' }
  const r = spawnSync(process.execPath, ['scripts/saas-only.js', process.execPath, '-e', 'process.exit(7)'], { env, encoding: 'utf8' })
  assert.equal(r.status, 0)
  assert.match(r.stdout, /Skipped/)
})

test('saas mode runs the command', () => {
  const env = { ...process.env, NEXT_PUBLIC_PLATFORM_MODE: 'saas' }
  const r = spawnSync(process.execPath, ['scripts/saas-only.js', process.execPath, '-e', 'process.exit(7)'], { env })
  assert.equal(r.status, 7)
})
