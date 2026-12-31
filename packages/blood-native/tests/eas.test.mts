import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { repository } from '../tools/project.mjs'

function example(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'blood eas '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'package.json')
  const config = join(dir, 'eas.json')
  const app = { dependencies: { expo: '*', 'blood-native': '*' }, scripts: { test: 'blood-native test' } }
  writeFileSync(file, JSON.stringify(app))
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src/package.blood'), 'Package { name: "app" }')
  const run = (...args: string[]) => spawnSync(process.execPath, [
    join(repository, 'packages/blood-native/bin/blood-native.mjs'), 'eas', ...args,
  ], { cwd: dir, encoding: 'utf8', env: { ...process.env, EAS_BUILD: '' } })
  return { run, app, file, config }
}

test('EAS configuration is local, opt-in and repeatable', (t) => {
  const { run, app, file, config } = example(t)
  assert.equal(run().status, 0)
  assert.equal(existsSync(config), false)
  assert.equal(readFileSync(file, 'utf8'), JSON.stringify(app))
  const result = run('--apply')
  assert.equal(result.status, 0, result.stderr)
  const { build } = JSON.parse(readFileSync(config, 'utf8'))
  assert.equal(build.preview.android.buildType, 'apk')
  assert.equal(build.preview.ios.simulator, true)
  assert.equal(build.production.android.buildType, 'app-bundle')
  assert.equal(build.production.env.BLOOD_ENGINE, 'native')
  const scripts = JSON.parse(readFileSync(file, 'utf8')).scripts
  assert.equal(scripts.test, app.scripts.test)
  assert.equal(scripts['eas-build-post-install'], 'blood-native eas --worker')
  assert.match(run('--apply').stdout, /already installed/)
  assert.match(run('--worker').stderr, /only inside an EAS/)
})

test('custom EAS profiles and hooks survive configuration attempts', (t) => {
  const { run, app, file, config } = example(t)
  writeFileSync(config, '{"build":{}}')
  assert.equal(run('--apply').status, 1)
  assert.equal(readFileSync(file, 'utf8'), JSON.stringify(app))
  assert.equal(readFileSync(config, 'utf8'), '{"build":{}}')
  rmSync(config)
  const custom = JSON.stringify({ ...app, scripts: { 'eas-build-post-install': 'custom' } })
  writeFileSync(file, custom)
  assert.equal(run('--apply').status, 1)
  assert.equal(readFileSync(file, 'utf8'), custom)
  assert.equal(existsSync(config), false)
})
