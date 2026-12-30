import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { repository } from '../tools/project.mjs'
import { rules, verify } from '../tools/verify.mjs'

const cli = join(repository, 'packages/blood-native/bin/blood-native.mjs')
const spec = { when: ['screen/tab', 'Inbox'], expect: ['screen/title', 'Inbox'] }

test('verification accepts bounded searches and plain text', () => {
  for (const invalid of [
    { taps: ['x"'] }, { taps: null }, { when: ['a', '$oops'] }, { depth: -1 }, { limit: 4097 },
    { waitMs: 5001 }, { steps: [] }, { expect: ['title', '🔥'.repeat(70)] },
  ]) assert.throws(() => rules({ ...spec, ...invalid }))
})

test('discovers the missing return to Inbox and writes tests for both platforms', t => {
  const root = mkdtempSync(join(tmpdir(), 'bn-verify-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  cpSync(join(repository, 'packages/blood-native/tests/verify-navigation'), root, { recursive: true })
  const run = (command: 'verify' | 'test') => spawnSync(process.execPath, [cli, command, '--project', root], { encoding: 'utf8' })
  const path = join(root, 'src/main.blood')
  const app = readFileSync(path, 'utf8')
  writeFileSync(path, app.replace('    let button =', '    let _ = dbg("bn_verify_tests.blood:42: complete 1 1")\n    let button ='))
  const broken = run('verify')
  assert.equal(broken.status, 1, broken.stderr)
  const { results, output } = JSON.parse(broken.stdout)
  assert.deepEqual(results.map((r: { platform: string }) => r.platform), ['Ios', 'Android'])
  for (const result of results) {
    assert.equal(result.status, 'failed')
    assert.equal(result.checked, 3)
    assert.deepEqual(result.trace.steps, [['tap', 'screen/open'], ['tap', 'screen/back']])
  }
  const tests = readFileSync(output, 'utf8')
  const red = run('test')
  assert.equal(red.status, 1, red.stdout + red.stderr)
  assert.match(red.stdout, /2 failed/)
  writeFileSync(path, app.replace('s.screen = 2', 's.screen = 0'))
  const green = run('test')
  assert.equal(green.status, 0, green.stdout + green.stderr)
  assert.match(green.stdout, /2 passed/)
  const fixed = run('verify')
  assert.equal(fixed.status, 0, fixed.stderr)
  assert.equal(readFileSync(output, 'utf8'), tests)
  writeFileSync(join(root, 'verify.json'), JSON.stringify({ ...spec, taps: ['screen/opne'] }))
  const missed = run('verify')
  assert.equal(missed.status, 2, missed.stderr)
  for (const result of JSON.parse(missed.stdout).results) {
    assert.equal(result.status, 'unreached')
    assert.deepEqual(result.missingTaps, ['screen/opne'])
  }
  assert.equal(verify(root, { ...spec, limit: 1 }, 'Ios').status, 'limited')
  assert.equal(verify(root, { ...spec, when: ['none', ''] }, 'Android').status, 'unreached')
})
