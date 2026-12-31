import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { generateModule } from '../tools/module.mjs'
import { repository } from '../tools/project.mjs'

const sample = join(repository, 'docs/modules')
const command = join(repository, 'packages/blood-native/bin/blood-native.mjs')
const into = process.platform === 'win32' ? '\\| Out-File -Encoding ascii -LiteralPath' : '>'
const binding = { method: 'getBatteryLevelAsync', as: 'battery_level', returns: 'f64' }

test('rejects malformed contracts and conflicting generated names', () => {
  for (const invalid of [
    { module: 'x"\n' },
    { namespace: 'x y' },
    { bindings: [] },
    { bindings: [binding, binding] },
    { bindings: [{ ...binding, event: 'change' }] },
    { bindings: [{ ...binding, method: 'constructor' }] },
    { bindings: [{ ...binding, method: '${bad}' }] },
    { bindings: [{ ...binding, args: ['a,b'] }] },
    { bindings: [{ ...binding, returns: 'Text{}' }] },
    { bindings: [{ event: 'change', as: 'changed', returns: 'void' }] },
    { bindings: [{ ...binding, args: ['void'] }] },
    { bindings: [{ ...binding, as: 'mut' }] },
    { bindings: [{ ...binding, arg: ['str'] }] },
  ]) assert.throws(() => generateModule({ module: 'ExpoBattery', bindings: [binding], ...invalid }))
})

test('generated calls and subscriptions run on the Blood test host', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'blood-bindings-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const src = join(root, 'src')
  mkdirSync(src)
  writeFileSync(join(root, 'package.json'), '{}')
  copyFileSync(join(repository, 'template/src/package.blood'), join(src, 'package.blood'))
  copyFileSync(join(sample, 'main.blood'), join(src, 'main.blood'))
  const contract = join(repository, 'packages/blood-native/tools/recipes/battery.json')
  const cli = spawnSync(process.execPath, [command, 'module', contract], { cwd: root, encoding: 'utf8' })
  assert.equal(cli.status, 0, cli.stderr)
  assert.equal(cli.stdout, generateModule(JSON.parse(readFileSync(contract, 'utf8'))))
  mkdirSync(join(root, 'node_modules/expo-battery'), { recursive: true })
  writeFileSync(join(root, 'node_modules/expo-battery/package.json'), '{}')
  writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: { 'expo-battery': '*' } }))
  writeFileSync(join(root, 'node_modules/expo-battery/index.js'), '')
  const added = spawnSync(process.execPath, [command, 'add', 'battery'], { cwd: root, encoding: 'utf8' })
  assert.equal(added.status, 0, added.stderr)
  assert.ok(readFileSync(join(src, 'battery.blood'), 'utf8').startsWith(cli.stdout))
  writeFileSync(join(src, 'echo.blood'), generateModule({
    module: 'Echo',
    bindings: [{ method: 'run', as: 'echo', args: ['str', 'i32', 'bool'], returns: 'str' }],
  }))
  writeFileSync(join(src, 'echo_tests.blood'), String.raw`namespace app

priv fn echo_draw(s: State, mut v: native.View<Msg>) {
    echo(mut v, "task", "x\"y", 42, true) { move r =>
        if r is .Ok(text) && text == "received" { return .Power(.Ok(0.5)) }
        .Power(.Invalid)
    }
    v.text("label", s.label, native.Style {})
}

test "escaped positional args and a raw reply" {
    let t = native.Test.open<State, Msg>(State {}, echo_draw, on)
    assert t.called("Echo", "run") == "[\"x\\\"y\",42,true]"
    t.reply("Echo", 200, "received")
    assert t.text("label") == "50%"
}
`)
  const result = spawnSync(process.execPath, [command, 'test'], { cwd: root, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stdout + result.stderr)
  assert.match(result.stdout, /4 passed/)
})

test('generated generics cannot shadow a contract record', () => {
  const code = generateModule({ module: 'Echo', bindings: [
    { method: 'run', as: 'echo', args: ['Msg', 'Msg1'], returns: 'Msg' },
  ] })
  assert.match(code, /echo<Msg2>\(mut v: native.View<Msg2>, key: str, arg0: Msg, arg1: Msg1, send: \|move EchoResult\| -> Msg2\)/)
  assert.match(code, /decode<Msg>/)
})

test('module --check accepts what Blood reads as the same file', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'blood-module-endings-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const contract = join(repository, 'packages/blood-native/tools/recipes/battery.json')
  const output = join(root, 'battery.blood')
  const run = (...args: string[]) => spawnSync(process.execPath, [command, 'module', contract, ...args], { encoding: 'utf8' })
  const generated = run().stdout
  const windows = generated.replaceAll('\n', '\r\n')
  const check = (written: string, encoding: BufferEncoding = 'utf8') => {
    writeFileSync(output, written, encoding)
    return run('--check', output).status
  }
  assert.equal(check(windows), 0)
  assert.equal(check(`\uFEFF${windows}`), 0)
  assert.equal(check(windows.replace('f64', 'str')), 1)
  assert.equal(check(`\uFEFF${windows}`, 'utf16le'), 1)
})

test('module --check detects stale and missing output without writing', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'blood-module-check-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const contract = join(root, 'battery.json')
  const output = join(root, 'battery bindings.blood')
  copyFileSync(join(repository, 'packages/blood-native/tools/recipes/battery.json'), contract)
  const run = (...args: string[]) => spawnSync(process.execPath, [command, 'module', contract, ...args], {
    cwd: root,
    encoding: 'utf8',
  })
  const generated = run()
  assert.equal(generated.status, 0, generated.stderr)
  writeFileSync(output, generated.stdout)

  const matching = run('--check', output)
  assert.equal(matching.status, 0, matching.stderr)
  assert.equal(matching.stdout, '')
  assert.equal(readFileSync(output, 'utf8'), generated.stdout)

  const changed = JSON.parse(readFileSync(contract, 'utf8'))
  changed.bindings.find((entry: { event?: string }) => entry.event).returns = 'str'
  writeFileSync(contract, JSON.stringify(changed))
  const stale = run('--check', output)
  assert.equal(stale.status, 1, stale.stderr)
  assert.match(stale.stderr, /stale/)
  assert.match(stale.stderr, new RegExp(`blood-native module -- .* ${into} .*battery bindings\\.blood`))
  assert.equal(readFileSync(output, 'utf8'), generated.stdout)

  rmSync(output)
  const missing = run('--check', output)
  assert.equal(missing.status, 1, missing.stderr)
  assert.match(missing.stderr, /missing/)
  assert.match(missing.stderr, new RegExp(`blood-native module -- .* ${into} .*battery bindings\\.blood`))
  const missingParent = run('--check', join(root, 'bindings', 'battery.blood'))
  assert.equal(missingParent.status, 1, missingParent.stderr)
  assert.match(missingParent.stderr, /Create any missing parent directories first/)
  assert.throws(() => readFileSync(output, 'utf8'), { code: 'ENOENT' })

  const empty = run('--check=')
  assert.equal(empty.status, 1)
  assert.match(empty.stderr, /non-empty output path/)
  assert.doesNotMatch(empty.stderr, /Regenerate/)

  const original = readFileSync(contract, 'utf8')
  linkSync(contract, output)
  for (const alias of [contract, output]) {
    const same = run('--check', alias)
    assert.equal(same.status, 1)
    assert.match(same.stderr, /separate from the contract/)
    assert.doesNotMatch(same.stderr, /Regenerate/)
    assert.equal(readFileSync(contract, 'utf8'), original)
  }

  for (const name of ['-battery.json', '--check', '--check=battery.json']) {
    copyFileSync(contract, join(root, name))
    const dash = spawnSync(process.execPath, [command, 'module', name], {
      cwd: root,
      encoding: 'utf8',
    })
    assert.equal(dash.status, 0, dash.stderr)
    assert.equal(dash.stdout, run().stdout)
  }
  const dashCheck = spawnSync(process.execPath, [command, 'module', '--check', 'generated.blood', '--', '-battery.json'], {
    cwd: root,
    encoding: 'utf8',
  })
  assert.equal(dashCheck.status, 1, dashCheck.stderr)
  assert.match(dashCheck.stderr, new RegExp(`blood-native module -- '-battery\\.json' ${into} 'generated\\.blood'`))

  if (process.platform !== 'win32') {
    const pipe = join(root, 'pipe')
    assert.equal(spawnSync('mkfifo', [pipe]).status, 0)
    const blocked = spawnSync(process.execPath, [command, 'module', contract, '--check', pipe], {
      cwd: root,
      encoding: 'utf8',
      timeout: 3000,
    })
    assert.equal(blocked.status, 1, blocked.stderr)
    assert.match(blocked.stderr, /not a regular file/)
  }
})
