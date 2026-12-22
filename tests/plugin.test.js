/**
 * Smoke test: the host entry point still loads and exposes the plugin
 * contract after the pure helpers moved to `lib/pure.js`. Importing
 * `index.js` has no side effects beyond computing the DSH home path.
 *
 * @author weapon111 (https://github.com/weapon111)
 * @license MIT — attribution to weapon111 is mandatory.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'

test('index.js exposes name, inject, and apply', async () => {
  const plugin = await import('../index.js')
  assert.equal(plugin.name, 'delete-conversation')
  assert.deepEqual(plugin.inject, ['workspaceRegistry', 'sessionPersistence', 'storageDomain'])
  assert.equal(typeof plugin.apply, 'function')
})
