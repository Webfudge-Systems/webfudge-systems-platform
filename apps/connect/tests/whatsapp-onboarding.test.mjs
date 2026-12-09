import test from 'node:test'
import assert from 'node:assert/strict'
import { missingFields, STATE_LABEL, STATE_CLASS } from '../lib/whatsappState.js'

const provider = { fields: [{ key: 'appName', required: true }, { key: 'apiKey', required: true }, { key: 'signatureSecret', required: false }] }

test('missingFields lists only blank required fields', () => {
  assert.deepEqual(missingFields(provider, {}), ['appName', 'apiKey'])
  assert.deepEqual(missingFields(provider, { appName: 'x', apiKey: '  ' }), ['apiKey'])
  assert.deepEqual(missingFields(provider, { appName: 'x', apiKey: 'y' }), [])
  assert.deepEqual(missingFields(undefined, {}), [])
})

test('every channel state has a label and a style', () => {
  for (const s of ['live', 'awaiting_webhook', 'error', 'disconnected']) assert.ok(STATE_LABEL[s] && STATE_CLASS[s], s)
})
