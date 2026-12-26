import './hooks.mts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { stepTimesLabel, timeline } = await import('../web/inspector.ts')

test('the timeline uses one scale, newest first, without reordering history', () => {
  const step = { step: 1, engineMs: 3, hostMs: 1, commits: 1, operations: 1, counts: { Root: 1 } }
  const samples = [step, { ...step, step: 2, engineMs: 0 }]
  const view = timeline(samples, 1)
  assert.equal(view.current, step)
  assert.deepEqual(view.rows.map(r => [r.step, r.engine, r.host]), [[2, 0, 25], [1, 75, 25]])
  assert.equal(samples[0], step)
  assert.equal(timeline(samples, 0).current?.step, 2)
  assert.equal(timeline([]).current, undefined)
  assert.equal(timeline([{ ...step, engineMs: 0, hostMs: 0 }]).rows[0].host, 0)
})

test('the inspector labels sample count, median and p95 as step times in milliseconds', () => {
  assert.equal(stepTimesLabel(null), 'Step times (ms) · no samples')
  assert.equal(
    stepTimesLabel({ samples: 5, engine: { median: 3, p95: 100 }, host: { median: 30, p95: 50 } }),
    'Step times (ms) · 5 samples — Engine median 3.00, p95 100.00 · Host median 30.00, p95 50.00',
  )
  assert.equal(
    stepTimesLabel({ samples: 1, engine: { median: 2.5, p95: 2.5 }, host: { median: 0.5, p95: 0.5 } }),
    'Step times (ms) · 1 sample — Engine median 2.50, p95 2.50 · Host median 0.50, p95 0.50',
  )
})
