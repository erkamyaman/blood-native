import './hooks.mts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { StepSample } from '../src/profile.ts'

const { StepHistory, stepTimes } = await import('../src/profile.ts')

const sample = (step: number, engineMs: number, hostMs: number): StepSample => ({ step, engineMs, hostMs, commits: 1, operations: 1, counts: {} })

test('step times summarize engine and host separately with median and p95', () => {
  const samples = [
    sample(1, 1, 10),
    sample(2, 2, 40),
    sample(3, 3, 20),
    sample(4, 4, 30),
    sample(5, 100, 50),
  ]
  assert.deepEqual(stepTimes(samples), {
    samples: 5,
    engine: { median: 3, p95: 100 },
    host: { median: 30, p95: 50 },
  })
  assert.deepEqual(samples.map(entry => entry.step), [1, 2, 3, 4, 5])
})

test('step times handle an even count with the average of the middle values', () => {
  const samples = [sample(1, 1, 8), sample(2, 5, 2), sample(3, 3, 4), sample(4, 9, 6)]
  assert.deepEqual(stepTimes(samples), {
    samples: 4,
    engine: { median: 4, p95: 9 },
    host: { median: 5, p95: 8 },
  })
})

test('step times handle an empty history and a single sample', () => {
  assert.equal(stepTimes([]), null)
  assert.deepEqual(stepTimes([sample(1, 2.5, 0.5)]), {
    samples: 1,
    engine: { median: 2.5, p95: 2.5 },
    host: { median: 0.5, p95: 0.5 },
  })
})

test('step times keep the chronological order after history wraparound', () => {
  const history = new StepHistory(3)
  for (const entry of [sample(1, 1, 9), sample(2, 4, 8), sample(3, 2, 7), sample(4, 8, 6), sample(5, 3, 5)]) history.record(entry)
  const samples = history.read()
  assert.deepEqual(samples.map(entry => entry.step), [3, 4, 5])
  assert.deepEqual(stepTimes(samples), {
    samples: 3,
    engine: { median: 3, p95: 8 },
    host: { median: 6, p95: 7 },
  })
  assert.deepEqual(samples.map(entry => entry.step), [3, 4, 5])
})
