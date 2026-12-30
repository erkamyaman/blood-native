import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { repository } from '../tools/project.mjs'
import { replay } from '../tools/replay.mjs'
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

test('invalid stacks fail before the text rule and generate a working regression', t => {
  const root = mkdtempSync(join(tmpdir(), 'bn-structure-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  cpSync(join(repository, 'packages/blood-native/tests/verify-navigation'), root, { recursive: true })
  const path = join(root, 'src/main.blood')
  const app = readFileSync(path, 'utf8')
  writeFileSync(path, app.replace(/v\.col\("screen".*?\) \{ v =>/, 'v.stack("screen") { v =>'))
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args, '--project', root], { encoding: 'utf8' })
  const result = run('verify', '--platform', 'android')
  assert.equal(result.status, 1, result.stderr)
  const failure = JSON.parse(result.stdout).results[0]
  assert.match(failure.structureError, /screen\/tab.*v\.screen/)
  assert.deepEqual(failure.trace.steps, [])
  assert.equal(run('test').status, 1)
  writeFileSync(path, app)
  assert.equal(run('test').status, 0)
  assert.equal(run('verify', '--structure', '--platform', 'android').status, 0)
})

test('structure checks catch duplicate keys and invalid tabs after a tap', t => {
  const root = mkdtempSync(join(tmpdir(), 'bn-tabs-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  cpSync(join(repository, 'packages/blood-native/tests/verify-navigation'), root, { recursive: true })
  const path = join(root, 'src/main.blood')
  const app = readFileSync(path, 'utf8')
  writeFileSync(path, app.replace('v.text("title"', 'v.text("tab"'))
  const duplicate = verify(root, undefined, 'Android')
  assert.match(duplicate.structureError, /Duplicate/)
  assert.equal(duplicate.trace.structure, true)
  writeFileSync(path, app.replace('v.button("back", "Back to Inbox", .Back, button)', 'v.tabs("tabs", native.Tabs {}) { v =>\n            v.tab("first", native.Tab {}, true, .Back) { v => v.text("ok", "OK", button) }\n            v.text("bad", "Oops", button)\n        }'))
  for (const platform of ['Ios', 'Android']) {
    const failure = verify(root, undefined, platform)
    assert.match(failure.structureError, /tabs\/bad.*v\.tab/)
    assert.equal(failure.trace.steps.length, 1)
  }
})

test('a trapped app action saves a regression only after reproducing the trap', t => {
  const root = mkdtempSync(join(tmpdir(), 'bn-overflow-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  cpSync(join(repository, 'packages/blood-native/tests/verify-navigation'), root, { recursive: true })
  const path = join(root, 'src/main.blood')
  const app = readFileSync(path, 'utf8')
  writeFileSync(path, app.replace('s.screen = 1', 's.screen = (9223372036854775807i64 - s.screen) + 1'))
  const result = verify(root, undefined, 'Android')
  assert.match(result.trap, /integer_overflow.*main.blood:11/)
  assert.deepEqual(result.trace.steps, [['tap', 'screen/open']])
  assert.equal(replay(root, result.trace).mismatch, result.trap)
  writeFileSync(join(root, 'src/overflow_tests.blood'), result.test)
  writeFileSync(path, app)
  assert.equal(spawnSync(process.execPath, [cli, 'test', '--project', root]).status, 0)
})
