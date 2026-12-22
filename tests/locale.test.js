/**
 * The English and Chinese locale files must expose exactly the same keys,
 * so the Plugin Manager never falls back to a raw key in one language.
 *
 * @author weapon111 (https://github.com/weapon111)
 * @license MIT — attribution to weapon111 is mandatory.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

function loadLocale(name) {
  const url = new URL(`../locale/${name}.json`, import.meta.url)
  return JSON.parse(readFileSync(url, 'utf8'))
}

// Keys themselves contain dots (e.g. "dialog.alsoFiles"), so flatten to
// [path, value] pairs instead of trying to look values up by path later.
function flattenEntries(value, prefix = '') {
  const entries = []
  for (const [key, child] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (child !== null && typeof child === 'object') entries.push(...flattenEntries(child, path))
    else entries.push([path, child])
  }
  return entries.sort(([a], [b]) => (a < b ? -1 : 1))
}

test('locale/en.json and locale/zh.json have identical keys', () => {
  const keysOf = (name) => flattenEntries(loadLocale(name)).map(([key]) => key)
  assert.deepEqual(keysOf('zh'), keysOf('en'))
})

test('every locale value is a non-empty string', () => {
  for (const name of ['en', 'zh']) {
    for (const [key, value] of flattenEntries(loadLocale(name))) {
      assert.equal(typeof value, 'string', `${name}:${key}`)
      assert.ok(value.length > 0, `${name}:${key}`)
    }
  }
})
