/**
 * Unit tests for the pure helpers in `lib/pure.js` (zero dependencies,
 * `node:test`). Assertions follow the real behavior of the extracted code,
 * with emphasis on the deletion safety model.
 *
 * @author weapon111 (https://github.com/weapon111)
 * @license MIT — attribution to weapon111 is mandatory.
 */

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'

import {
  ID_PATTERN,
  encodeSegment,
  parseEvents,
  isForbiddenProducedPath,
  spillHash,
} from '../lib/pure.js'

describe('ID_PATTERN (session id validation)', () => {
  test('accepts typical session ids', () => {
    for (const id of [
      'session-550e8400-e29b-41d4-a716-446655440000',
      '550e8400-e29b-41d4-a716-446655440000',
      'a',
      'A1._-x',
      'a'.repeat(201), // 1 + 200 trailing chars is the maximum
    ]) {
      assert.equal(ID_PATTERN.test(id), true, id)
    }
  })

  test('rejects path traversal and absolute paths', () => {
    for (const id of [
      '../etc/passwd',
      '..',
      '.',
      '/etc/passwd',
      '/tmp/session-x',
      'a/b',
      'a\\b',
      'C:\\Windows',
      'session-../x',
    ]) {
      assert.equal(ID_PATTERN.test(id), false, id)
    }
  })

  test('rejects empty, over-long, and otherwise unsafe ids', () => {
    for (const id of [
      '',
      'a'.repeat(202),
      '-leading-dash',
      '_leading-underscore',
      '.hidden',
      'has space',
      'has~tilde',
      'has:colon',
      '会话',
      'id\n',
    ]) {
      assert.equal(ID_PATTERN.test(id), false, JSON.stringify(id))
    }
  })
})

describe('encodeSegment', () => {
  test('leaves safe ids untouched', () => {
    assert.equal(encodeSegment('session-abc_1.2'), 'session-abc_1.2')
    assert.equal(encodeSegment('550e8400-e29b-41d4-a716-446655440000'),
      '550e8400-e29b-41d4-a716-446655440000')
  })

  test('escapes dot segments so they can never traverse', () => {
    assert.equal(encodeSegment('.'), '~002E')
    assert.equal(encodeSegment('..'), '~002E~002E')
  })

  test('escapes unsafe characters as ~XXXX', () => {
    assert.equal(encodeSegment('~'), '~007E')
    assert.equal(encodeSegment('a/b'), 'a~002Fb')
    assert.equal(encodeSegment('a b'), 'a~0020b')
    assert.equal(encodeSegment('é'), '~00E9')
    // Surrogate pairs are escaped per UTF-16 code unit, matching the host.
    assert.equal(encodeSegment('😀'), '~D83D~DE00')
  })

  test('encoded output is always a single safe path segment', () => {
    for (const id of ['../x', '/abs/path', 'a\\b', '..', '.']) {
      const encoded = encodeSegment(id)
      assert.equal(encoded.includes('/'), false, encoded)
      assert.equal(encoded.includes('\\'), false, encoded)
      assert.notEqual(encoded, '.')
      assert.notEqual(encoded, '..')
    }
  })

  test('throws on an empty segment', () => {
    assert.throws(() => encodeSegment(''), /cannot encode an empty path segment/)
  })
})

describe('isForbiddenProducedPath', () => {
  const home = resolve('/tmp/dsh-home-fixture')

  test('blocks every DSH-owned subtree and the subtree root itself', () => {
    for (const name of ['sessions', 'storages', 'attachments', 'cache', 'plugins', 'profiles']) {
      assert.equal(isForbiddenProducedPath(join(home, name), home), true, name)
      assert.equal(
        isForbiddenProducedPath(join(home, name, 'nested', 'file.jsonl'), home), true, name)
    }
  })

  test('allows deliverables elsewhere, including directly under the DSH home', () => {
    assert.equal(isForbiddenProducedPath(join(home, 'my-deliverable.txt'), home), false)
    assert.equal(isForbiddenProducedPath(join(home, 'workspace', 'out.md'), home), false)
    assert.equal(isForbiddenProducedPath(resolve('/tmp/some-project/out.md'), home), false)
  })

  test('does not block sibling directories that merely share a prefix', () => {
    assert.equal(isForbiddenProducedPath(join(home, 'sessions-backup', 'x'), home), false)
    assert.equal(isForbiddenProducedPath(join(home, 'cache2', 'x'), home), false)
  })

  test('normalizes .. before deciding, in both directions', () => {
    // Escaping out of a protected subtree lands outside it.
    assert.equal(
      isForbiddenProducedPath(join(home, 'sessions', '..', 'deliverable.txt'), home), false)
    // Sneaking into a protected subtree via .. is still blocked.
    assert.equal(
      isForbiddenProducedPath(join(home, 'other', '..', 'sessions', 'x.jsonl'), home), true)
  })

  test('comparison is case-insensitive, matching the original implementation', () => {
    assert.equal(isForbiddenProducedPath(join(home, 'SESSIONS', 'x.jsonl'), home), true)
  })
})

describe('parseEvents', () => {
  test('parses JSONL object rows and skips blank lines', () => {
    const text = '{"type":"a"}\n\n  {"type":"b"}  \n'
    assert.deepEqual(parseEvents(text), [{ type: 'a' }, { type: 'b' }])
  })

  test('ignores incomplete or invalid trailing lines', () => {
    const text = '{"type":"a"}\n{"type":"b",\nnot json\n'
    assert.deepEqual(parseEvents(text), [{ type: 'a' }])
  })

  test('keeps only object values (arrays count as objects)', () => {
    const text = '42\n"x"\nnull\ntrue\n[1,2]\n{"ok":true}\n'
    assert.deepEqual(parseEvents(text), [[1, 2], { ok: true }])
  })

  test('empty text yields no events', () => {
    assert.deepEqual(parseEvents(''), [])
    assert.deepEqual(parseEvents('\n\n'), [])
  })
})

describe('spillHash', () => {
  test('is the first 12 hex chars of sha256(sessionId)', () => {
    // Well-known sha256 vectors: sha256('abc') = ba7816bf8f01…,
    // sha256('') = e3b0c44298fc…
    assert.equal(spillHash('abc'), 'ba7816bf8f01')
    assert.equal(spillHash(''), 'e3b0c44298fc')
  })

  test('is deterministic, 12 lowercase hex chars, and id-sensitive', () => {
    const hash = spillHash('session-550e8400-e29b-41d4-a716-446655440000')
    assert.match(hash, /^[0-9a-f]{12}$/)
    assert.equal(spillHash('session-550e8400-e29b-41d4-a716-446655440000'), hash)
    assert.notEqual(spillHash('session-550e8400-e29b-41d4-a716-446655440001'), hash)
  })
})
