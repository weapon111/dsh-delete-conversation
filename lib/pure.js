/**
 * Pure helpers for the "Delete Conversation" bundle.
 *
 * Extracted verbatim from `index.js` so the safety-relevant logic (session
 * id validation, path-segment encoding, produced-path protection) can be
 * unit-tested with `node:test` and zero dependencies. Nothing here touches
 * the filesystem, the network, or host services; the one function that
 * needs the DSH home directory takes it as a parameter.
 *
 * @author weapon111 (https://github.com/weapon111)
 * @copyright Copyright (c) 2026 weapon111. All rights reserved.
 * @license MIT — attribution to weapon111 is mandatory.
 *          https://github.com/weapon111/dsh-delete-conversation
 */

import { createHash } from 'node:crypto'
import { join, resolve, sep } from 'node:path'

/**
 * Session ids must match this before they reach the filesystem, so `../`
 * and absolute-path traversal are rejected at the route boundary.
 */
export const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,200}$/

/** Parse all JSONL event rows from decoded log text. */
export function parseEvents(text) {
  const events = []
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try {
      const value = JSON.parse(trimmed)
      if (value !== null && typeof value === 'object') events.push(value)
    } catch {
      // Ignore incomplete trailing lines.
    }
  }
  return events
}

/** Reproduce dsh-session-persistence-jsonl's `encodeSegment(id)`. */
export function encodeSegment(id) {
  const raw = String(id)
  if (raw.length === 0) throw new Error('cannot encode an empty path segment')
  if (raw === '.') return '~002E'
  if (raw === '..') return '~002E~002E'
  let out = ''
  for (let index = 0; index < raw.length; index += 1) {
    const code = raw.charCodeAt(index)
    const ch = String.fromCharCode(code)
    if (ch !== '~' && /^[A-Za-z0-9._-]$/.test(ch)) out += ch
    else out += `~${code.toString(16).toUpperCase().padStart(4, '0')}`
  }
  return out
}

/**
 * Never follow a produced path into DSH-owned storage. Protecting the whole
 * home would also forbid a legitimate deliverable a user happens to keep
 * under ~/.dsh, so only the storage subtrees DSH itself owns are blocked.
 *
 * `home` is the resolved DSH home directory (see `HOME` in `index.js`).
 */
export function isForbiddenProducedPath(path, home) {
  const normalized = resolve(path).toLowerCase()
  const owned = ['sessions', 'storages', 'attachments', 'cache', 'plugins', 'profiles']
  for (const name of owned) {
    const root = resolve(join(home, name)).toLowerCase()
    if (normalized === root || normalized.startsWith(root + sep.toLowerCase())) return true
  }
  return false
}

/** dsh-spill-local: `<root>/session-<sha256(id)[:12]>/…` under OS tmpdir. */
export function spillHash(sessionId) {
  return createHash('sha256').update(sessionId).digest('hex').slice(0, 12)
}
