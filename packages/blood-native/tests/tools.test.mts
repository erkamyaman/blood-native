import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import fs, { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { promisify } from 'node:util'
import { createApp } from '../tools/create.mjs'
import { TESTED_BLOOD } from '../tools/toolchain.mjs'
import { assetFiles, openProject, repository, syncProject, webAssetFiles } from '../tools/project.mjs'
import { describeTests } from '../tools/test.mjs'
import { exportWeb } from '../tools/web.mjs'

const folder = () => mkdtempSync(join(tmpdir(), 'blood-native-'))

const command = join(repository, 'packages/blood-native/bin/blood-native.mjs')
const cli = (args: string[], cwd = folder(), env = process.env) =>
  spawnSync(process.execPath, [command, ...args], { cwd, env, encoding: 'utf8', timeout: 10000 })

for (const flag of ['--version', '-v']) {
  test(`${flag} prints the library version from any folder`, () => {
    const { version } = JSON.parse(readFileSync(join(repository, 'packages/blood-native/package.json'), 'utf8'))
    for (const args of [[flag], ['new', flag], ['web', flag], ['doctor', flag]]) {
      const { status, stdout, stderr } = cli(args)
      assert.equal(status, 0, stderr)
      assert.equal(stdout, `${version}\n`)
      assert.equal(stderr, '')
    }
  })
}

for (const args of [[], ['--help'], ['-h'], ...['new', 'web', 'export', 'doctor', 'sync'].flatMap((name) =>
  ['--help', '-h'].map((flag) => [name, flag])), ['new', '--no-install', '--help']]) {
  test(`help with ${args.join(' ') || 'no arguments'} does not need an app or run a command`, () => {
    const help = cli(['help'])
    assert.equal(help.status, 0, help.stderr)
    assert.match(help.stdout, /blood-native new <folder>/)
    const { status, stdout, stderr } = cli(args)
    assert.equal(status, 0, stderr)
    assert.equal(stdout, help.stdout)
    assert.equal(stderr, '')
  })
}

test('help does not consume options following the option terminator', () => {
  const { status, stdout, stderr } = cli(['sync', '--', '--help'])
  assert.equal(status, 1)
  assert.equal(stdout, '')
  assert.match(stderr, /package.json/)
})

test('test still forwards help and version flags to Blood', () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || path.startsWith(join(repository, 'template/src')) })
  writeFileSync(join(root, 'test'), 'console.log(JSON.stringify(process.argv.slice(2)))')
  for (const flag of ['--help', '-h', '--version', '-v']) {
    for (const name of ['test', '-test', '--test']) {
      const { status, stdout, stderr } = cli([name, '--project', root, flag], root, { ...process.env, BLOOD: process.execPath })
      assert.equal(status, 0, stderr)
      assert.deepEqual(JSON.parse(stdout), [flag])
      assert.equal(stderr, '')
    }
  }
})

test('an app is tested and built with the Blood it names, unless the shell names another', () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || path.startsWith(join(repository, 'template/src')) })
  writeFileSync(join(root, 'test'), `
    const { BLOOD_TOOLCHAIN, BLOOD_TOOLCHAIN_AUTO } = process.env
    const name = BLOOD_TOOLCHAIN + ' ' + BLOOD_TOOLCHAIN_AUTO
    const choices = [{ name: 'app.' + name, refusal: '', observation: { stop: 'Complete' } }]
    console.log(process.argv[2] === '--json' ? JSON.stringify({ choices, passed: 1, failed: 0, exit_code: 0 }) : name)
  `)
  writeFileSync(join(root, 'build'), `
    const { BLOOD_TOOLCHAIN, BLOOD_TOOLCHAIN_AUTO } = process.env
    require('node:fs').writeFileSync(process.argv.at(-1), BLOOD_TOOLCHAIN + ' ' + BLOOD_TOOLCHAIN_AUTO)
  `)
  const { BLOOD_TOOLCHAIN, BLOOD_TOOLCHAIN_AUTO, ...shell } = process.env
  const expect = (words: string, own = {}) => {
    const env = { ...shell, BLOOD: process.execPath, BLOOD_CC: 'clang', BLOOD_WASM_LD: 'wasm-ld', ...own }
    assert.ok(cli(['test', '--project', root], root, env).stdout.includes(` ${words}\n`))
    assert.equal(cli(['test', '--project', root, '-k', 'one'], root, env).stdout, `${words}\n`)
    const { status, stderr } = cli(['export', 'dist', '--project', root], root, env)
    assert.equal(status, 0, stderr)
    assert.equal(readFileSync(join(root, 'dist/app.wasm'), 'utf8'), words)
  }
  const auto = process.platform === 'win32' ? '0' : '1'
  expect(`${TESTED_BLOOD} ${auto}`)
  expect('local 0', { BLOOD_TOOLCHAIN: 'local', BLOOD_TOOLCHAIN_AUTO: '0' })
  const path = join(root, 'package.json')
  writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, 'utf8')), 'blood-native': { blood: '1.2.3' } }))
  expect(`1.2.3 ${auto}`)
})

test('a Blood that is downloaded or missing says so once', () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || path.startsWith(join(repository, 'template/src')) })
  const env = { ...process.env, BLOOD: process.execPath, BLOOD_CC: 'clang', BLOOD_WASM_LD: 'wasm-ld' }
  const download = 'blood: downloading toolchain 1.2.3 (macos-arm64) from anomalyco/blood...\n'
  const say = (text: string) => `process.stderr.write(${JSON.stringify(text)})`
  writeFileSync(join(root, 'test'), `${say(download)}\nconsole.log('{"choices":[{"name":"app.a","observation":{"stop":"Complete"}}],"passed":1,"failed":0,"exit_code":0}')`)
  writeFileSync(join(root, 'build'), `${say(`query-v2\n${download}`)}\nrequire('node:fs').writeFileSync(process.argv.at(-1), '')`)
  assert.equal(cli(['test', '--project', root], root, env).stderr, download)
  assert.equal(cli(['export', 'dist', '--project', root], root, env).stderr, download)
  const missing = 'blood: toolchain 1.2.3 is not installed\n'
  writeFileSync(join(root, 'test'), `${say(missing)}\nprocess.exitCode = 2`)
  const { status, stderr } = cli(['test', '--project', root], root, env)
  assert.equal(status, 2)
  assert.equal(stderr, missing)
})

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

test('new packs into the app when npm is set to pack elsewhere', (t) => {
  const elsewhere = folder()
  const saved = process.env.NPM_CONFIG_PACK_DESTINATION
  process.env.NPM_CONFIG_PACK_DESTINATION = elsewhere
  t.after(() => {
    if (saved === undefined) delete process.env.NPM_CONFIG_PACK_DESTINATION
    else process.env.NPM_CONFIG_PACK_DESTINATION = saved
  })
  const root = join(folder(), 'todo')
  createApp(root, { install: false, say() {} })
  const { dependencies } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  assert.ok(existsSync(join(root, dependencies['blood-native'].replace('file:', ''))))
  assert.deepEqual(readdirSync(elsewhere), [])
})

test('new on Windows starts the npm it found through a relative folder on PATH', (t) => {
  const start = folder()
  mkdirSync(join(start, 'tools/node_modules/npm/bin'), { recursive: true })
  writeFileSync(join(start, 'tools/node_modules/npm/bin/npm-cli.js'), "console.log('packed.tgz')\n")
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
  const { PATH } = process.env
  const cwd = process.cwd()
  const besideNode = join(dirname(process.execPath), 'node_modules')
  const exists = fs.existsSync
  t.mock.method(fs, 'existsSync', (path: string) => !path.startsWith(besideNode) && exists(path))
  syncBuiltinESMExports()
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
    Object.defineProperty(process, 'platform', platform)
    process.env.PATH = PATH
    process.chdir(cwd)
  })
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' })
  process.env.PATH = 'tools'
  process.chdir(start)
  const root = join(folder(), 'todo')
  createApp(root, { install: false, say() {} })
  const { dependencies } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  assert.equal(dependencies['blood-native'], 'file:vendor/packed.tgz')
})

test('new writes ids that both systems allow', () => {
  for (const [name, id] of [['2048', 'app2048'], ['switch', 'appswitch']]) {
    const root = join(folder(), name)
    createApp(root, { install: false, say() {} })
    const { expo } = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'))
    assert.equal(expo.name, name)
    assert.equal(expo.slug, name)
    assert.equal(expo.scheme, id)
    assert.equal(expo.ios.bundleIdentifier, `com.example.${id}`)
    assert.equal(expo.android.package, `com.example.${id}`)
  }
})

test('the hash follows the sources, not the tests', () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || path.startsWith(join(repository, 'template/src')) })
  const project = openProject(root)
  const first = syncProject(project)
  assert.equal(first.keeps, true)
  assert.equal(syncProject(project).hash, first.hash)
  writeFileSync(join(root, 'src/more.blood'), 'namespace app\n\npub fn more() -> u32 { 1 }\n')
  assert.notEqual(syncProject(project).hash, first.hash)
})

test('two programs can build one app at the same time', { skip: process.platform === 'win32' && 'its programs are shell scripts' }, async () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || path.startsWith(join(repository, 'template/src')) })
  const tool = (name: string, body: string) => {
    const path = join(root, name)
    writeFileSync(path, `#!/bin/sh\nfor out; do :; done\n${body}\n`, { mode: 0o755 })
    return path
  }
  const env = {
    ...process.env,
    BLOOD: tool('blood', 'echo $PPID > "$out"'),
    BLOOD_CC: tool('clang', 'echo wasm32'),
    BLOOD_WASM_LD: tool('wasm-ld', 'exit 0'),
    BLOOD_WASM2JS: tool('wasm2js', 'printf \'export var makers = "%s\' $(cat "$1") > "$out"\nsleep 0.6\necho " $(cat "$1") $PPID\\";" >> "$out"'),
  }
  const program = `
    const { openProject, syncProject } = await import(${JSON.stringify(new URL('../tools/project.mjs', import.meta.url).href)})
    const { buildScript, scriptFile } = await import(${JSON.stringify(new URL('../tools/compile.mjs', import.meta.url).href)})
    const { readFileSync } = await import('node:fs')
    const project = openProject(${JSON.stringify(root)})
    await buildScript(project, syncProject(project))
    const run = ({ code }) => console.log(new Function(code)().makers)
    new Function('require', 'module', readFileSync(scriptFile(project), 'utf8'))(() => ({ run }), {})
  `
  const build = async (delay: number) => {
    await wait(delay)
    const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', program], { env })
    return new Set(stdout.trim().split(' ')).size
  }
  assert.deepEqual(await Promise.all([build(0), build(300)]), [1, 1])
})

test('a test that does not compile shows what the compiler says', () => {
  const refusal = '[check] rejected dot_call: tapp (app.a tap counts) at src/main.blood:32:5 (expr 12)\n   |\n32 |     t.tapp("more")'
  const report = { choices: [{ name: 'app.a tap counts', refusal, observation: null }], passed: 0, failed: 0, refused: 1 }
  const text = describeTests(report).replace(/\x1b\[\d+m/g, '')
  assert.equal(text, `✗ a tap counts\n    ${refusal.replaceAll('\n', '\n    ')}\n\n0 passed, 1 failed`)
})

test('a wrong engine name is refused', () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || path.startsWith(join(repository, 'template/src')) })
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  writeFileSync(join(root, 'package.json'), JSON.stringify({ ...manifest, 'blood-native': { engine: 'wasm' } }))
  assert.throws(() => openProject(root), /auto, native, javascript or hidden-browser/)
})

test('an app says which Blood it needs', () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || path.startsWith(join(repository, 'template/src')) })
  const toolchain = () => {
    syncProject(openProject(root))
    return /toolchain: "([^"]+)"/.exec(readFileSync(join(root, 'workspace.blood'), 'utf8'))?.[1]
  }
  const choose = (blood: string) => {
    const path = join(root, 'package.json')
    writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, 'utf8')), 'blood-native': { blood } }))
  }
  assert.equal(toolchain(), TESTED_BLOOD)
  choose('1.2.3')
  assert.equal(toolchain(), '1.2.3')
  choose('latest')
  assert.throws(toolchain, /"blood" must be a version such as/)
})

test('pictures go into the app, its icons do not', () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || path.startsWith(join(repository, 'template/src')) })
  writeFileSync(join(root, 'assets/cat.png'), '')
  writeFileSync(join(root, 'assets/cat@2x.png'), '')
  assert.deepEqual(assetFiles(openProject(root)), ['cat.png'])
})

test('sharper pictures go into the browser preview, next to the picture they belong to', async () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || path.startsWith(join(repository, 'template/src')) })
  mkdirSync(join(root, 'assets/pets'))
  for (const name of ['cat.png', 'cat@2x.png', 'pets/dog.jpg', 'pets/dog@3x.jpg', 'icon@2x.png', 'lost@2x.png']) writeFileSync(join(root, 'assets', name), name)
  const wanted = ['cat.png', 'cat@2x.png', 'pets/dog.jpg', 'pets/dog@3x.jpg']
  const project = openProject(root)
  assert.deepEqual(webAssetFiles(project), wanted)
  const out = folder()
  await exportWeb(project, out)
  assert.deepEqual(readdirSync(join(out, 'assets'), { recursive: true }).map((name) => String(name).replaceAll('\\', '/')).sort(), [...wanted, 'pets'].sort())
  assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes(`id="pictures">${JSON.stringify(wanted)}</script>`))
})

test('an exported page names the sources it was made from', async () => {
  const project = openProject(join(repository, 'template'))
  const out = folder()
  await exportWeb(project, out)
  const { hash } = syncProject(project)
  assert.ok(existsSync(join(out, 'app.wasm')))
  assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes(`<html lang="en" data-version="${hash}">`))
  assert.ok(!readFileSync(join(out, 'index.html'), 'utf8').includes('index.js'))
  assert.ok(!readFileSync(join(out, 'index.html'), 'utf8').includes('data-live'))
})

test('tabletPreview marks the exported page, and only true or false is taken', async () => {
  const { root } = appWithoutConfig()
  const about = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const set = (tabletPreview: unknown) => {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ ...about, 'blood-native': { ...about['blood-native'], tabletPreview } }))
    return openProject(root)
  }
  const tag = async (value: unknown) => {
    const out = folder()
    await exportWeb(set(value), out)
    return /<html[^>]*>/.exec(readFileSync(join(out, 'index.html'), 'utf8'))![0]
  }
  assert.match(await tag(true), / data-tablet>$/)
  assert.doesNotMatch(await tag(false), /data-tablet/)
  assert.doesNotMatch(await tag(undefined), /data-tablet/)
  assert.throws(() => set('yes'), /"tabletPreview" must be true or false, and is "yes"/)
})

const appWithoutConfig = () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$|app\.json$/.test(path) || /src[/\\].*\.blood$/.test(path) })
  const edit = (name: unknown, icon?: string) => {
    const { expo } = JSON.parse(readFileSync(join(repository, 'template/app.json'), 'utf8'))
    writeFileSync(join(root, 'app.json'), JSON.stringify({ expo: { ...expo, name, icon } }))
  }
  return { root, edit }
}

test('the tab of an exported app has the name and the icon from app.json', async () => {
  const { root, edit } = appWithoutConfig()
  const exported = async () => {
    const out = folder()
    await exportWeb(openProject(root), out)
    const [head] = readFileSync(join(out, 'index.html'), 'utf8').split('<style>')
    return { out, head, icons: readdirSync(out).filter((name) => name.startsWith('icon')) }
  }
  assert.ok((await exported()).head.includes('<title>@blood-native/template</title>\n'))
  edit('Cats & $& <3', './assets/icon.png')
  const full = await exported()
  assert.ok(full.head.includes('<title>Cats &amp; $&amp; &lt;3</title>\n<link rel="icon" href="icon.png">\n'))
  assert.deepEqual(readFileSync(join(full.out, 'icon.png')), readFileSync(join(repository, 'template/assets/icon.png')))
  edit(7)
  assert.ok((await exported()).head.includes('<title>@blood-native/template</title>\n'))
  edit('%ICON% %PICTURES%', './assets/icon.png')
  const marked = await exported()
  assert.ok(marked.head.includes('<title>%ICON% %PICTURES%</title>\n<link rel="icon" href="icon.png">\n'))
  assert.ok(!readFileSync(join(marked.out, 'index.html'), 'utf8').split('<style>')[1].includes('%PICTURES%'))
  const external = folder()
  writeFileSync(join(external, 'outside.png'), 'private')
  fs.symlinkSync(external, join(root, 'linked'), 'junction')
  for (const icon of ['../' + basename(external) + '/outside.png', 'linked/outside.png', undefined, './assets/gone.png', './assets', './assets/\0.png', './app.json']) {
    edit('My App', icon)
    const { head, icons } = await exported()
    assert.ok(head.includes('<title>My App</title>\n'))
    assert.ok(!head.includes('rel="icon"'))
    assert.deepEqual(icons, [])
  }
})

test('web gives the tab its name and icon too', async (t) => {
  const { root, edit } = appWithoutConfig()
  edit('My App', './assets/icon.png')
  const free = createServer().listen(0, '127.0.0.1')
  await once(free, 'listening')
  const { port } = free.address() as AddressInfo
  free.close()
  const child = execFile(process.execPath, [command, 'web', '--project', root, '--port', String(port)])
  t.after(() => child.kill())
  await once(child.stdout!, 'data')
  const page = await (await fetch(`http://127.0.0.1:${port}/`)).text()
  assert.ok(page.includes('<title>My App</title>\n<link rel="icon" href="icon.png">\n'))
  const icon = await fetch(`http://127.0.0.1:${port}/icon.png`)
  assert.equal(icon.headers.get('content-type'), 'image/png')
  assert.deepEqual(Buffer.from(await icon.arrayBuffer()), readFileSync(join(root, 'assets/icon.png')))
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

test('new prints a cd that works when the folder has a space', () => {
  for (const [path, line] of [['todo', 'cd todo'], ['My App', 'cd "My App"'], ['My Apps/todo', 'cd "My Apps/todo"']]) {
    const { status, stdout, stderr } = spawnSync(process.execPath, [command, 'new', path, '--no-install'], { cwd: folder(), encoding: 'utf8' })
    assert.equal(status, 0, stderr)
    assert.ok(stdout.includes(`\n  ${line}\n`), stdout)
  }
})

const web = (port: string) => {
  return spawnSync(process.execPath, [command, 'web', '--project', join(repository, 'template'), '--port', port], { encoding: 'utf8', timeout: 10000 })
}

test('web ends when its port is in use', async () => {
  const other = createServer().listen(0, '127.0.0.1')
  await once(other, 'listening')
  const { port } = other.address() as AddressInfo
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
