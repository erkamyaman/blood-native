import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { createApp } from '../tools/create.mjs'
import { openProject, repository } from '../tools/project.mjs'
import { pagesAddress, share, withoutPassword, writeShare } from '../tools/share.mjs'
import { fetchSource, packSource } from '../tools/source.mjs'

const address = 'https://ada.github.io/hop/'

function scratch(t: TestContext) {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'bn-share-')))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  return folder
}

function app(t: TestContext) {
  const root = join(scratch(t), 'hop')
  mkdirSync(root)
  for (const name of ['src', 'assets', 'package.json']) cpSync(join(repository, 'examples/counter', name), join(root, name), { recursive: true })
  writeFileSync(join(root, 'app.json'), JSON.stringify({ expo: { name: 'Hop "& run"', slug: 'hop', icon: './assets/icon.png' } }))
  return root
}

async function serve(t: TestContext, answer: string, status = 200) {
  const server = createServer((_, response) => response.writeHead(status).end(answer))
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  t.after(() => server.close())
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/hop`
}

const git = (folder: string, ...args: string[]) => execFileSync('git', args, { cwd: folder, encoding: 'utf8', stdio: 'pipe' }).trim()

function published(t: TestContext) {
  const root = app(t)
  const remote = join(scratch(t), 'hop.git')
  git(root, 'init', '--quiet', '--bare', remote)
  git(root, 'init', '--quiet')
  git(root, 'config', 'user.name', 'Ada')
  git(root, 'config', 'user.email', 'ada@example.com')
  git(root, 'remote', 'add', 'origin', remote)
  return { root, remote }
}

test('the link of a GitHub repository', () => {
  for (const remote of ['https://github.com/Ada/hop.git', 'git@github.com:Ada/hop.git', 'https://github.com/Ada/hop', 'ssh://git@github.com/Ada/hop.git']) {
    assert.equal(pagesAddress(remote), address)
  }
  assert.equal(pagesAddress('https://github.com/Ada/ada.github.io.git'), 'https://ada.github.io/')
  assert.equal(pagesAddress('https://gitlab.com/Ada/hop.git'), null)
})

test('a chat finds a name and a picture behind the link', async (t) => {
  const root = app(t)
  const out = join(root, 'dist')
  await writeShare(openProject(root), out, { address })
  let page = readFileSync(join(out, 'index.html'), 'utf8')
  assert.ok(page.includes('<meta property="og:title" content="Hop &quot;&amp; run&quot;">'))
  assert.ok(page.includes(`<meta property="og:image" content="${address}icon.png">`))
  assert.ok(page.includes('<meta name="twitter:card" content="summary">'))
  assert.ok(!page.includes('id="yours"'))
  assert.ok(!existsSync(join(out, 'source.json')))
  assert.equal(JSON.parse(readFileSync(join(out, 'app.webmanifest'), 'utf8')).name, 'Hop "& run"')
  await writeShare(openProject(root), out, { address, picture: join(root, 'assets/icon.png'), copy: true })
  page = readFileSync(join(out, 'index.html'), 'utf8')
  assert.ok(page.includes(`<meta property="og:image" content="${address}card.png">`))
  assert.ok(page.includes(`id="yours" data-name="hop" data-address="${address}"`))
  await assert.rejects(writeShare(openProject(root), out, { address, copy: false }), /fresh output folder/)
  await assert.rejects(writeShare(openProject(root), out, { address: address + 'not simple/', copy: true }), /simple site address/)
  await assert.rejects(writeShare(openProject(root), out, { address, picture: join(root, 'no.png'), copy: false }), /There is no picture/)
})

test('a shared app goes to its own branch, and the next one takes its place', async (t) => {
  const { root, remote } = published(t)
  const said: string[] = []
  const url = await serve(t, '', 404)
  await share(openProject(root), { url, publish: true }, (line: string) => said.push(line))
  assert.ok(said.at(-1)!.includes(url))
  const first = git(remote, 'rev-parse', 'gh-pages')
  const names = git(remote, 'ls-tree', '--name-only', 'gh-pages').split('\n')
  for (const name of ['index.html', 'app.wasm', 'runtime.js', 'icon.png', '.nojekyll']) assert.ok(names.includes(name), name)
  const clone = join(scratch(t), 'clone')
  git(root, 'clone', '-b', 'gh-pages', remote, clone)
  writeFileSync(join(clone, 'CNAME'), 'custom.example')
  git(clone, 'add', 'CNAME')
  git(clone, '-c', 'user.name=Ada', '-c', 'user.email=a@example.com', 'commit', '-m', 'Custom domain')
  git(clone, 'push', 'origin', 'gh-pages')
  await share(openProject(root), { url, copy: true, publish: true }, () => {})
  assert.notEqual(git(remote, 'rev-parse', 'gh-pages'), first)
  assert.equal(git(remote, 'rev-list', '--count', 'gh-pages'), '3')
  assert.equal(git(remote, 'show', 'gh-pages:CNAME'), 'custom.example')
  assert.ok(git(remote, 'ls-tree', '--name-only', 'gh-pages').includes('source.json'))
  assert.equal(git(root, 'status', '--porcelain', '--untracked-files=no'), '')
})

test('a site that someone else made stays', async (t) => {
  const { root, remote } = published(t)
  git(root, 'commit', '--quiet', '--allow-empty', '--message', 'My site')
  git(root, 'push', '--quiet', 'origin', 'HEAD:refs/heads/gh-pages')
  const before = git(remote, 'rev-parse', 'gh-pages')
  await assert.rejects(share(openProject(root), { url: address, publish: true }, () => {}), /didn't make/)
  assert.equal(git(remote, 'rev-parse', 'gh-pages'), before)
})

test('a copy has the code and the pictures of the original, and its own name', async (t) => {
  const root = app(t)
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  manifest.dependencies = { ...manifest.dependencies, 'expo-camera': '1.0.0' }
  writeFileSync(join(root, 'package.json'), JSON.stringify(manifest))
  const source = await fetchSource(await serve(t, packSource(openProject(root))))
  const folder = join(scratch(t), 'my-hop')
  const said: string[] = []
  createApp(folder, { install: false, say: (line: string) => said.push(line), source })
  const read = (at: string, name: string) => readFileSync(join(at, name))
  for (const name of ['src/main.blood', 'src/package.blood', 'assets/icon.png']) assert.ok(read(folder, name).equals(read(root, name)), name)
  assert.equal(JSON.parse(String(read(folder, 'app.json'))).expo.name, 'my-hop')
  assert.ok(said.some((line) => line.includes('expo-camera')))
  assert.ok(openProject(folder))
})

test('a copy never writes outside its folder', async (t) => {
  const main = Buffer.from('x').toString('base64')
  for (const name of ['../a.blood', 'src/../../a.blood', '/etc/a.blood', 'assets/../a.png', 'package.json', '.git/hooks/pre-commit', 'src\\a.blood', 'metro.config.js']) {
    const link = await serve(t, JSON.stringify({ version: 1, files: { 'src/main.blood': main, [name]: main } }))
    await assert.rejects(fetchSource(link), /Nothing was written/, name)
  }
})

test('a link without code says what its author can do', async (t) => {
  await assert.rejects(fetchSource(await serve(t, 'no', 404)), /share --copy/)
  await assert.rejects(fetchSource(await serve(t, '<html>')), /share --copy/)
  await assert.rejects(fetchSource('http://example.com/hop'), /https/)
})

test('preview shows the destination and staged files before publishing anything', async (t) => {
  const { root, remote } = published(t)
  const said: string[] = []
  const url = await serve(t, '', 404)
  await share(openProject(root), { url }, (line: string) => said.push(line))
  assert.equal(git(remote, 'branch', '--list'), '')
  const plan = said.join('\n')
  assert.ok(plan.includes(url) && plan.includes('gh-pages'))
  for (const name of ['.nojekyll', 'index.html', 'app.wasm', 'runtime.js']) assert.ok(plan.includes(name))
  assert.ok(!plan.includes('source.json'))
  assert.ok(plan.includes('--publish'))
})

test('a Plasma app can share source without a package.json', async (t) => {
  const root = scratch(t)
  cpSync(join(repository, 'examples/counter/src'), join(root, 'src'), { recursive: true })
  writeFileSync(join(root, 'plasma.name'), 'Cart')
  const source = await fetchSource(await serve(t, packSource(openProject(root))))
  assert.deepEqual(source.dependencies, [])
  assert.ok(source.files['src/package.blood'])
})

test('shared pictures keep their names and are not replaced by the launcher', async (t) => {
  const root = app(t)
  writeFileSync(join(root, 'app.json'), JSON.stringify({ expo: { icon: './assets/launcher.png' } }))
  writeFileSync(join(root, 'assets/launcher.png'), 'launcher')
  for (const name of ['icon.png', 'été (1).png']) writeFileSync(join(root, 'assets', name), name)
  const source = await fetchSource(await serve(t, packSource(openProject(root))))
  const folder = join(scratch(t), 'pictures')
  createApp(folder, { install: false, say: () => {}, source })
  for (const name of ['icon.png', 'été (1).png']) assert.equal(readFileSync(join(folder, 'assets', name), 'utf8'), name)
  const icon = JSON.parse(readFileSync(join(folder, 'app.json'), 'utf8')).expo.icon
  assert.equal(JSON.parse(readFileSync(join(folder, 'app.json'), 'utf8')).expo.ios.icon, icon)
  assert.equal(readFileSync(join(folder, icon), 'utf8'), 'launcher')
})

test('a source bundle needs the Blood package descriptor', async (t) => {
  const files = { 'src/main.blood': Buffer.from('namespace app').toString('base64') }
  await assert.rejects(fetchSource(await serve(t, JSON.stringify({ version: 1, files }))), /no code/)
})

test('a password in the address of the repository is not shown', () => {
  assert.equal(withoutPassword('https://ada:secret@github.com/Ada/hop.git'), 'https://github.com/Ada/hop.git')
  assert.equal(withoutPassword('https://ada:p@ss@github.com/Ada/hop.git'), 'https://github.com/Ada/hop.git')
  assert.equal(withoutPassword("https://ada:p's\"s?a#b<c>@github.com/Ada/hop.git"), 'https://github.com/Ada/hop.git')
  assert.equal(withoutPassword('git+https://ada:p@ss@github.com/Ada/hop.git'), 'git+https://github.com/Ada/hop.git')
  assert.equal(withoutPassword('123://ada:p@ss@host/repo'), '123://host/repo')
  assert.equal(withoutPassword("fatal: unable to access 'https://ada:p's@s@github.com/Ada/hop.git/'"), "fatal: unable to access 'https://github.com/Ada/hop.git/'")
  assert.equal(withoutPassword('https://ada:p@ss@github.com/@ada/hop'), 'https://github.com/@ada/hop')
  assert.equal(withoutPassword('https://example.com/@ada/hop'), 'https://example.com/@ada/hop')
  assert.equal(withoutPassword('https://example.com/?email=ada@example.com'), 'https://example.com/?email=ada@example.com')
  assert.equal(withoutPassword('https://example.com/#ada@example.com'), 'https://example.com/#ada@example.com')
  assert.equal(withoutPassword("fatal: unable to access 'https://secret@github.com/Ada/hop.git/'"), "fatal: unable to access 'https://github.com/Ada/hop.git/'")
  assert.equal(withoutPassword('git@github.com:Ada/hop.git'), 'git@github.com:Ada/hop.git')
})


test('only a missing site permits first publication', async (t) => {
  const { root } = published(t)
  for (const status of [200, 403, 500]) {
    const url = await serve(t, '', status)
    await assert.rejects(share(openProject(root), { url, publish: true }, () => {}), /already|Cannot confirm/)
  }
})

test('copy rejects a non-local HTTP target and incomplete JavaScript entries', async (t) => {
  const root = app(t)
  await assert.rejects(writeShare(openProject(root), scratch(t), { address: 'http://example.com/', copy: true }), /https/)
  writeFileSync(join(root, 'package.json'), '{"main":"index.js"}')
  for (const code of ["import './local.js'", "export { x } from '../part.js'", "require('./part')", "import('./part.js')"]) {
    writeFileSync(join(root, 'index.js'), code)
    assert.throws(() => packSource(openProject(root)), /single JavaScript/)
  }
})

test('a JPEG launcher follows the copy', async (t) => {
  const root = app(t)
  writeFileSync(join(root, 'app.json'), JSON.stringify({ expo: { icon: './assets/photo.JPEG' } }))
  writeFileSync(join(root, 'assets/photo.JPEG'), 'jpeg')
  const source = await fetchSource(await serve(t, packSource(openProject(root))))
  const folder = join(scratch(t), 'jpeg')
  createApp(folder, { install: false, say: () => {}, source })
  const icon = JSON.parse(readFileSync(join(folder, 'app.json'), 'utf8')).expo.icon
  assert.equal(readFileSync(join(folder, icon), 'utf8'), 'jpeg')
})

test('copy refuses to silently drop an entry outside the app', (t) => {
  const root = app(t)
  writeFileSync(join(root, '../shared.js'), 'export const theme = "blue"')
  writeFileSync(join(root, 'package.json'), JSON.stringify({ main: '../shared.js' }))
  assert.throws(() => packSource(openProject(root)), /entry inside the app/)
  const alias = join(scratch(t), 'alias')
  symlinkSync(root, alias, process.platform === 'win32' ? 'junction' : 'dir')
  assert.throws(() => packSource(openProject(alias)), /entry inside the app/)
})

test('copy resolves extensionless JavaScript and distinguishes the framework entry', (t) => {
  const root = app(t)
  const bundle = (main: string) => {
    writeFileSync(join(root, 'package.json'), JSON.stringify({ main }))
    return JSON.parse(packSource(openProject(root))).files
  }
  writeFileSync(join(root, '../shared.js'), 'outside')
  writeFileSync(join(root, 'start.js'), 'inside')
  assert.throws(() => bundle('../shared'), /entry inside/)
  assert.throws(() => bundle('./missing'), /entry inside/)
  assert.equal(Buffer.from(bundle('./start')['index.js'], 'base64').toString(), 'inside')
  assert.equal(bundle('blood-native/entry')['index.js'], undefined)
})
