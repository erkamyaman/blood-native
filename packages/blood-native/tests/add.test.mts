import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { repository } from '../tools/project.mjs'

function app(t: TestContext, fail = false, preload: string[] = []) {
  const root = mkdtempSync(join(tmpdir(), 'power app '))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const bin = join(root, 'node_modules/expo/bin')
  mkdirSync(bin, { recursive: true })
  mkdirSync(join(root, 'screens'))
  writeFileSync(join(root, 'package.json'), JSON.stringify({ 'blood-native': { app: 'screens' } }))
  writeFileSync(join(root, 'screens/package.blood'), 'Package { name: "power" }')
  writeFileSync(join(bin, '../package.json'), '{}')
  writeFileSync(join(bin, 'cli'), `
    const fs = require('node:fs')
    fs.appendFileSync('calls', process.argv.slice(2).join(' '))
    if (process.argv[3] === 'expo-battery' && fs.existsSync('screens/battery.blood')) fs.unlinkSync('screens/battery.blood')
    if (process.env.FAIL_INSTALL) process.exit(1)
    const pkg = process.argv[3]
    fs.mkdirSync('node_modules/' + pkg, { recursive: true })
    fs.writeFileSync('node_modules/' + pkg + '/index.js', '')
    fs.writeFileSync('node_modules/' + pkg + '/package.json', '{}')
    const app = JSON.parse(fs.readFileSync('package.json', 'utf8'))
    app.dependencies = { ...app.dependencies, [pkg]: '*' }
    fs.writeFileSync('package.json', JSON.stringify(app))
  `)
  const add = (name = 'battery', ...args: string[]) => spawnSync(process.execPath,
    [...preload, join(repository, 'packages/blood-native/bin/blood-native.mjs'), 'add', name, '--project', root, ...args],
    { encoding: 'utf8', env: { ...process.env, FAIL_INSTALL: fail ? '1' : '' } })
  return { add, file: join(root, 'screens/battery.blood'), calls: join(root, 'calls') }
}

test('dry run and unknown packages leave the app alone', (t) => {
  const { add, file, calls } = app(t)
  const plan = add('battery', '--dry-run')
  assert.equal(plan.status, 0, plan.stderr)
  assert.match(plan.stdout, /expo install expo-battery/)
  assert.match(plan.stdout, /battery.blood/)
  const unknown = add('other')
  assert.equal(unknown.status, 1)
  assert.match(unknown.stderr, /Usage:/)
  assert.ok(!existsSync(file) && !existsSync(calls))
})

test('add uses the local Expo CLI once and respects the app namespace', (t) => {
  const { add, file, calls } = app(t)
  const first = add()
  assert.equal(first.status, 0, first.stderr)
  assert.match(readFileSync(file, 'utf8'), /^namespace power/)
  const again = add()
  assert.equal(again.status, 0, again.stderr)
  assert.match(again.stdout, /Keep .*battery.blood/)
  assert.equal(readFileSync(calls, 'utf8'), 'install expo-battery')
})

test('a binding with Windows line endings is not a local edit', (t) => {
  const { add, file } = app(t)
  add()
  const windows = readFileSync(file, 'utf8').replaceAll('\n', '\r\n')
  writeFileSync(file, windows)
  const again = add()
  assert.equal(again.status, 0, again.stderr)
  assert.equal(readFileSync(file, 'utf8'), windows)
})

test('local edits stop the install', (t) => {
  const { add, file, calls } = app(t)
  writeFileSync(file, 'keep this')
  assert.equal(add().status, 1)
  assert.equal(readFileSync(file, 'utf8'), 'keep this')
  assert.ok(!existsSync(calls))
})

test('an Expo failure leaves no binding', (t) => {
  const { add, file, calls } = app(t, true)
  assert.equal(add().status, 1)
  assert.ok(existsSync(calls) && !existsSync(file))
})

test('a binding removed during installation is restored', (t) => {
  const { add, file } = app(t)
  assert.equal(add().status, 0)
  const expected = readFileSync(file, 'utf8')
  rmSync(join(file, '../../node_modules/expo-battery'), { recursive: true })
  const again = add()
  assert.equal(again.status, 0, again.stderr)
  assert.equal(readFileSync(file, 'utf8'), expected)
})

test('a drive without hard links can still install a binding', (t) => {
  const shim = `
    import fs from 'node:fs'
    import { syncBuiltinESMExports } from 'node:module'
    fs.linkSync = () => { throw Object.assign(new Error('no hard links'), { code: 'ENOTSUP' }) }
    syncBuiltinESMExports()
  `
  const { add, file } = app(t, false, ['--import', 'data:text/javascript,' + encodeURIComponent(shim)])
  const result = add()
  assert.equal(result.status, 0, result.stderr)
  assert.match(readFileSync(file, 'utf8'), /^namespace power/)
})

test('a broken reinstall restores the existing binding and a manifest alone is insufficient', (t) => {
  const { add, file } = app(t)
  assert.equal(add().status, 0)
  const expected = readFileSync(file, 'utf8')
  rmSync(join(file, '../../node_modules/expo-battery/index.js'))
  const cli = join(file, '../../node_modules/expo/bin/cli')
  writeFileSync(cli, "require('node:fs').unlinkSync('screens/battery.blood'); process.exit(1)")
  assert.equal(add().status, 1)
  assert.equal(readFileSync(file, 'utf8'), expected)
})

test('a repaired install can supply a new entry point', (t) => {
  const { add, file } = app(t)
  const root = join(file, '../..')
  const pkg = join(root, 'node_modules/expo-battery')
  mkdirSync(pkg)
  writeFileSync(join(root, 'package.json'), JSON.stringify({
    'blood-native': { app: 'screens' }, dependencies: { 'expo-battery': '*' },
  }))
  writeFileSync(join(root, 'node_modules/expo/bin/cli'), `
    const fs = require('node:fs')
    fs.writeFileSync('node_modules/expo-battery/package.json', JSON.stringify({ main: 'battery.js' }))
    fs.writeFileSync('node_modules/expo-battery/battery.js', '')
  `)
  const result = add()
  assert.equal(result.status, 0, result.stderr)
  assert.ok(existsSync(file))
})

for (const [key, dependency, module, method, event, field] of [
  ['network', 'expo-network', 'ExpoNetwork', 'getNetworkStateAsync', 'onNetworkStateChanged', 'isConnected: bool'],
  ['accelerometer', 'expo-sensors', 'ExponentAccelerometer', 'isAvailableAsync', 'accelerometerDidUpdate', 'z: f64'],
] as const) {
  test(key + ' previews, installs once and keeps user edits', (t) => {
    const { add, file, calls } = app(t)
    const binding = join(file, '..', key + '.blood')
    const plan = add(key, '--dry-run')
    assert.equal(plan.status, 0, plan.stderr)
    assert.match(plan.stdout, new RegExp(dependency))
    assert.ok(!existsSync(binding) && !existsSync(calls))
    const first = add(key)
    assert.equal(first.status, 0, first.stderr)
    const source = readFileSync(binding, 'utf8')
    assert.match(source, /^namespace power/)
    assert.ok(source.includes(`"${module}", "${method}"`))
    assert.ok(source.includes(event) && source.includes(field))
    assert.equal(add(key).status, 0)
    writeFileSync(binding, 'mine')
    assert.equal(add(key).status, 1)
    assert.equal(readFileSync(binding, 'utf8'), 'mine')
    assert.equal(readFileSync(calls, 'utf8'), 'install ' + dependency)
  })
}

test('list and generate all typed Expo recipes together', async (t) => {
  const { add, file } = app(t)
  const cli = join(repository, 'packages/blood-native/bin/blood-native.mjs')
  const list = spawnSync(process.execPath, [cli, 'add', '--list'], { encoding: 'utf8' })
  assert.equal(list.status, 0, list.stderr)
  const recipes = list.stdout.trim().split('\n').map(line => line.trim().split(/\s+/))
  assert.equal(new Set(recipes.map(([key]) => key)).size, 29)
  for (const [key, dependency] of recipes) {
    const result = add(key)
    assert.equal(result.status, 0, result.stderr)
    const source = readFileSync(join(file, '..', key + '.blood'), 'utf8')
    assert.ok(source.startsWith('namespace power\n'))
    assert.ok(!source.includes('undefined'))
    const spec = JSON.parse(readFileSync(join(repository, 'packages/blood-native/tools/recipes', key + '.json'), 'utf8'))
    for (const entry of spec.bindings) {
      assert.ok(source.includes('pub fn ' + entry.as + '<'))
      assert.ok(source.includes('"' + spec.module + '", "' + (entry.method ?? entry.event) + '"'))
    }
    assert.ok(dependency.startsWith('expo-'))
  }
  const { cpSync } = await import('node:fs')
  const dir = join(file, '../..')
  cpSync(join(repository, 'blood/native'), join(dir, 'native'), { recursive: true })
  writeFileSync(join(dir, 'screens/package.blood'), 'Package { name: "power", deps: [Dep { name: "native", source: .Path { path: "../native" } }] }')
  writeFileSync(join(dir, 'workspace.blood'), 'Workspace { members: ["screens", "native"], toolchain: "0.0.28" }')
  for (const [key] of recipes) {
    assert.ok(existsSync(join(dir, 'screens', key + '.blood')), 'Missing binding for ' + key)
  }
  writeFileSync(join(dir, 'screens/access_tests.blood'), String.raw`namespace power

struct AccessState { label: str = "" }

@derive(Eq)
enum AccessMsg { Camera(GetCameraPermissionResult), Splash(HideSplashResult) }

priv fn receive_access(mut s: AccessState, move msg: AccessMsg, mut _: native.Cmds<AccessMsg>) {
    s.label = match move msg {
        .Camera(r) => match move r {
            .Ok(info) => if info.granted { "allowed" } else if info.canAskAgain { "retry" } else { "settings" }
            .Missing => "missing"
            .Invalid => "invalid"
            .Failed(reason) => move reason
        }
        .Splash(r) => match move r {
            .Ok => "hidden"
            .Missing => "missing"
            .Invalid => "invalid"
            .Failed(reason) => move reason
        }
    }
}

priv fn draw_access(s: AccessState, mut v: native.View<AccessMsg>) {
    get_camera_permission(mut v, "check") { move r => .Camera(move r) }
    hide_splash(mut v, "hide") { move r => .Splash(move r) }
    v.text("label", s.label, native.Style {})
}

test "denied access and a completed action" {
    let t = native.Test.open<AccessState, AccessMsg>(AccessState {}, draw_access, receive_access)
    assert t.called("ExpoCamera", "getCameraPermissionsAsync") == "[]"
    t.reply("ExpoCamera", 200, "{\"status\":\"denied\",\"granted\":false,\"canAskAgain\":false,\"expires\":\"never\"}")
    assert t.text("label") == "settings"
    t.reply("ExpoSplashScreen", 200, "null")
    assert t.text("label") == "hidden"
}

test "invalid permission and failed action" {
    let t = native.Test.open<AccessState, AccessMsg>(AccessState {}, draw_access, receive_access)
    t.reply("ExpoCamera", 200, "{}")
    assert t.text("label") == "invalid"
    t.reply("ExpoSplashScreen", 500, "failed")
    assert t.text("label") == "failed"
}
`)
  const check = spawnSync(process.env.BLOOD ?? 'blood', ['test', 'power'], { cwd: dir, encoding: 'utf8' })
  assert.equal(check.status, 0, check.stdout + check.stderr || check.error?.message)
})
