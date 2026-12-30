import assert from 'node:assert/strict'
import { test } from 'node:test'
import { encodeUtf8 } from '../src/wire.ts'

test('encodeUtf8 matches TextEncoder for valid text and lone surrogates', () => {
  const encoder = new TextEncoder()
  const samples = [
    '',
    'hello',
    'café',
    '😀',
    'a😀b',
    '\uD800A',
    '\uD800\uD83D\uDE00',
    '\uD800',
    '\uDFFF',
    'x\uDFFFy',
  ]
  for (const sample of samples) {
    assert.deepEqual(encodeUtf8(sample), [...encoder.encode(sample)], JSON.stringify(sample))
  }
})
