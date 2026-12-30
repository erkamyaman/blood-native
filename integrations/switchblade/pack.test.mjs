import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

test('generate only available commands without replacing an installed pack', t => {
  const root = mkdtempSync(join(tmpdir(), 'bn launcher '))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const script = fileURLToPath(new URL('pack.mjs', import.meta.url))
  const generate = folder => spawnSync(process.execPath, [script, 'create', root, join(root,folder), 'device', 'emulator-5554'], {env:{...process.env, ANDROID_NDK_HOME:'/test ndk',BUILD_TOOLS:'36.0.1'}})
  const read = folder => readFileSync(join(root,folder,'switchblade.toml'),'utf8')
  assert.notEqual(generate('empty').status, 0)
  mkdirSync(join(root,'src'))
  writeFileSync(join(root,'src/main.blood'),'namespace app')
  assert.equal(generate('simple').status,0)
  const original = read('simple')
  assert.equal(JSON.parse(readFileSync(join(root,'simple','project.json'),'utf8')).env.ANDROID_NDK_HOME,'/test ndk')
  assert.equal(JSON.parse(readFileSync(join(root,'simple','project.json'),'utf8')).env.BUILD_TOOLS,'36.0.1')
  assert.match(original,/run-android/)
  assert.match(original,/run-ios/)
  assert.doesNotMatch(original,/replay-|record-|name = "verify"/)
  writeFileSync(join(root,'regression.yaml'),'')
  writeFileSync(join(root,'verify.json'),'{"expect":["screen/title","Inbox"]}')
  assert.notEqual(generate('simple').status,0)
  assert.equal(read('simple'),original)
  assert.equal(generate('full').status,0)
  assert.match(read('full'),/record-ios/)
  assert.match(read('full'),/replay-android/)
  assert.match(read('full'),/name = "verify"/)
})

test('Switchblade accepts the launcher and mobile packs', {skip: !process.env.SWITCHBLADE_BIN}, t => {
  const root = mkdtempSync(join(tmpdir(), 'bn validation '))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const local = path => fileURLToPath(new URL(path, import.meta.url))
  const pack = join(root, 'blood-native')
  const app = local('../../packages/blood-native/tests/verify-navigation')
  const result = spawnSync(process.execPath, [local('pack.mjs'), 'create', app, pack, 'device', 'emulator-5554'], {encoding: 'utf8'})
  assert.equal(result.status, 0, result.stderr)
  const validate = (path, slug, count) => {
    const run = spawnSync(process.env.SWITCHBLADE_BIN, ['ext', 'validate', path, '--json'], {
      encoding: 'utf8', env: {...process.env, HOME: root}
    })
    assert.ifError(run.error)
    assert.equal(run.status, 0, run.stderr || run.stdout)
    const report = JSON.parse(run.stdout)
    assert.equal(report.ok, true)
    assert.equal(report.slug, slug)
    assert.equal(report.commands, count)
    assert.deepEqual(report.warnings, [])
  }
  validate(join(pack, 'switchblade.toml'), 'blood-native', 10)
  validate(local('../../examples/switchblade/switchblade.toml'), 'mobile', 4)
})

test('replay previews only the failed assertion from this run', t => {
  const root = mkdtempSync(join(tmpdir(), 'bn replay '))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const script = fileURLToPath(new URL('pack.mjs', import.meta.url))
  const app = fileURLToPath(new URL('../../packages/blood-native/tests/verify-navigation', import.meta.url))
  const config = join(root, 'project.json')
  writeFileSync(config, JSON.stringify({app, devices: {ios:'phone', android:'emulator'}, env:{PATH:root}}))
  writeFileSync(join(root,'maestro'), `#!/bin/sh
set -eu
while [ "$#" -gt 0 ] && [ "$1" != "--debug-output" ]; do shift; done
[ "$#" -gt 1 ] || exit 1
cd "$2"
/bin/mkdir -p regression/screenshots
cd regression
printf '%s' "$STEPS" > commands.json
printf '\\211PNG\\r\\n\\032\\n' > screenshots/failed.png
exit "$STATUS"
`, {mode:0o700})
  const replay = (os, steps, status = 1) => {
    const run = spawnSync(process.execPath, [script, 'replay-'+os, config], {
      encoding:'utf8', env:{...process.env, TMPDIR:root, BN_NO_OPEN:'1', STEPS:JSON.stringify(steps), STATUS:String(status)}
    })
    assert.equal(run.status,status,run.stderr)
    const log = run.stdout.trim().split('\n').at(-1)
    return readFileSync(log,'utf8')
  }
  const step = (status,path='screenshots/failed.png') => ({
    command:{assertConditionCommand:{}},metadata:{status,artifacts:[{type:'SCREENSHOT',path}]}
  })
  for (const os of ['ios','android']) {
    assert.match(replay(os,[step('COMPLETED','screenshots/previous.png'),step('FAILED')]),/Screenshot: .*failed\.png/)
    assert.doesNotMatch(replay(os,[step('FAILED')],0),/Screenshot:/)
    assert.doesNotMatch(replay(os,[step('COMPLETED')]),/Screenshot:/)
    assert.doesNotMatch(replay(os,[step('FAILED','screenshots/missing.png')]),/Screenshot:/)
    const launch = {...step('FAILED'), command:{launchAppCommand:{}}}
    assert.doesNotMatch(replay(os,[step('FAILED'),launch]),/Screenshot:/)
    assert.doesNotMatch(replay(os,[step('FAILED','screenshots/../screenshots/failed.png')]),/Screenshot:/)
  }
})
