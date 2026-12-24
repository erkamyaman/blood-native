import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApp } from '../tools/create.mjs'
import { assetFiles, openProject, repository, syncProject } from '../tools/project.mjs'
import { describeTests } from '../tools/test.mjs'

const folder = () => mkdtempSync(join(tmpdir(), 'blood-native-'))

test('new writes an app with its own names', () => {
  const root = join(folder(), 'My First App')
  createApp(root, { install: false, say() {} })
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const { expo } = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'))
  assert.equal(manifest.name, 'my-first-app')
  assert.equal(expo.name, 'My First App')
  assert.equal(expo.ios.bundleIdentifier, 'com.example.myfirstapp')
  assert.equal(expo.android.package, 'com.example.myfirstapp')
  assert.ok(existsSync(join(root, '.gitignore')))
  assert.ok(existsSync(join(root, 'src/main.blood')))
  assert.ok(!existsSync(join(root, 'LICENSE')))
  assert.throws(() => createApp(root, { install: false, say() {} }), /is not empty/)
})

test('the hash follows the sources, not the tests', () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || /src\/.*\.blood$/.test(path) })
  const project = openProject(root)
  const first = syncProject(project)
  assert.equal(first.keeps, true)
  assert.equal(syncProject(project).hash, first.hash)
  writeFileSync(join(root, 'src/more.blood'), 'namespace app\n\npub fn more() -> u32 { 1 }\n')
  assert.notEqual(syncProject(project).hash, first.hash)
})

test('a wrong engine name is refused', () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || /src\/.*\.blood$/.test(path) })
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  writeFileSync(join(root, 'package.json'), JSON.stringify({ ...manifest, 'blood-native': { engine: 'wasm' } }))
  assert.throws(() => openProject(root), /auto, native or javascript/)
})

test('pictures go into the app, its icons do not', () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || /src\/.*\.blood$/.test(path) })
  writeFileSync(join(root, 'assets/cat.png'), '')
  writeFileSync(join(root, 'assets/cat@2x.png'), '')
  assert.deepEqual(assetFiles(openProject(root)), ['cat.png'])
})

test('test results name the test, the line and what was compared', () => {
  const seen = { stop: 'Complete', detail: '', stdout: '', stderr: '' }
  const detail = 'blood failure: assert failed in app:app.a tap counts#ee26 (src/main_tests.blood:6)\n"1" != "2"\n'
  const report = {
    choices: [
      { name: 'app.zero at first', refusal: '', observation: seen },
      { name: 'app.a tap counts', refusal: '', observation: { ...seen, stop: 'Failed', detail } },
    ],
    passed: 1,
    failed: 1,
  }
  const text = describeTests(report).replace(/\x1b\[\d+m/g, '')
  assert.equal(text, '✓ zero at first\n✗ a tap counts\n    src/main_tests.blood:6\n    "1" != "2"\n\n1 passed, 1 failed')
})

const web = (port) => {
  const command = join(repository, 'packages/blood-native/bin/blood-native.mjs')
  return spawnSync(process.execPath, [command, 'web', '--project', join(repository, 'template'), '--port', port], { encoding: 'utf8', timeout: 10000 })
}

test('web ends when its port is in use', async () => {
  const other = createServer().listen(0, '127.0.0.1')
  await once(other, 'listening')
  const { port } = other.address()
  const { status, stdout, stderr } = web(String(port))
  other.close()
  assert.equal(status, 1)
  assert.equal(stdout, '')
  assert.equal(stderr, `Port ${port} is in use. Try --port ${port + 1}.\n`)
})

test('web refuses a port that is not a port', () => {
  for (const port of ['abc', '0', '65536', '48.5']) {
    const { status, stderr } = web(port)
    assert.equal(status, 1)
    assert.equal(stderr, `--port must be a number from 1 to 65535, and is "${port}".\n`)
  }
})
