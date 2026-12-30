import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { openProject, repository } from '../tools/project.mjs'
import { watchFolder } from '../tools/watch.mjs'
import { serveWeb } from '../tools/web.mjs'

function temporary(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'blood-watch-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}

function replace(path: string, text: string) {
  writeFileSync(path + '.next', text)
  renameSync(path + '.next', path)
}

async function until(done: () => boolean, message: string) {
  for (let turn = 0; turn < 100; turn++) {
    if (done()) return
    await wait(50)
  }
  assert.fail(message)
}

function follow(t: TestContext, root: string) {
  const heard = new Set<string | null>()
  const stop = watchFolder(root, (name: string | null) => heard.add(name), (error: Error) => assert.fail(error))
  t.after(stop)
  return {
    stop,
    heard,
    async hears(name: string, change: () => void) {
      await wait(100)
      heard.clear()
      change()
      await until(() => heard.has(name), `Did not hear ${name}`)
    },
  }
}

test('every save is heard when an editor replaces the file', async (t) => {
  const root = temporary(t)
  mkdirSync(join(root, 'screens'))
  const names = ['main.blood', join('screens', 'home.blood')]
  for (const name of names) writeFileSync(join(root, name), 'first')
  const { hears } = follow(t, root)
  for (const name of names) {
    for (const text of ['second', 'third', 'fourth']) await hears(name, () => replace(join(root, name), text))
    await hears(name, () => writeFileSync(join(root, name), 'fifth'))
  }
})

test('files in new, moved and replaced folders are heard until the watch stops', async (t) => {
  const root = temporary(t)
  const { hears, heard, stop } = follow(t, root)
  const home = join('screens', 'deep', 'home.blood')
  await hears(home, () => {
    mkdirSync(join(root, 'screens/deep'), { recursive: true })
    writeFileSync(join(root, home), 'first')
  })
  await hears(home, () => replace(join(root, home), 'second'))
  const moved = join('views', 'deep', 'home.blood')
  await hears(moved, () => renameSync(join(root, 'screens'), join(root, 'views')))
  await hears(moved, () => replace(join(root, moved), 'third'))
  await hears(home, () => cpSync(join(root, 'views'), join(root, 'screens'), { recursive: true }))
  rmSync(join(root, 'screens'), { recursive: true })
  await hears(home, () => cpSync(join(root, 'views'), join(root, 'screens'), { recursive: true }))
  await hears(home, () => replace(join(root, home), 'fourth'))
  stop()
  await wait(100)
  heard.clear()
  replace(join(root, home), 'fifth')
  await wait(200)
  assert.deepEqual([...heard], [])
})

test('linked source and image targets are watched through replacement', { skip: process.platform === 'win32' }, async (t) => {
  const root = temporary(t)
  const shared = temporary(t)
  const names = ['main.blood', 'photo.png']
  for (const name of names) {
    writeFileSync(join(shared, name), 'first')
    symlinkSync(join(shared, name), join(root, name))
  }
  const { hears } = follow(t, root)
  for (const name of names) {
    await hears(name, () => writeFileSync(join(shared, name), 'second'))
    await hears(name, () => replace(join(shared, name), 'third'))
  }
})

test('stopping a folder with a trailing slash also stops nested watches', async (t) => {
  const root = temporary(t)
  mkdirSync(join(root, 'screens'))
  const { heard, stop } = follow(t, root + '/')
  stop()
  writeFileSync(join(root, 'screens/home.blood'), 'first')
  await wait(200)
  assert.deepEqual([...heard], [])
})

test('a nested failure on startup throws before calling the error handler', { skip: process.platform === 'win32' }, (t) => {
  const root = temporary(t)
  mkdirSync(join(root, 'screens'))
  symlinkSync('loop', join(root, 'screens/loop'))
  const errors: unknown[] = []
  assert.throws(() => watchFolder(root, () => {}, (error: unknown) => errors.push(error)), { code: 'ELOOP' })
  assert.deepEqual(errors, [])
})

test('stopping during discovery does not leave a new watcher behind', async (t) => {
  const root = temporary(t)
  const added = join(root, 'screens')
  const heard: string[] = []
  const stop = watchFolder(root, (name: string) => {
    if (!heard.length && name !== 'screens') return
    heard.push(name)
    stop()
  }, (error: Error) => assert.fail(error))
  t.after(stop)
  await wait(100)
  mkdirSync(added)
  await until(() => heard.length > 0, 'Did not hear screens')
  writeFileSync(join(added, 'home.blood'), 'first')
  await wait(200)
  assert.deepEqual(heard, ['screens'])
})

function counter(t: TestContext) {
  const root = temporary(t)
  cpSync(join(repository, 'examples/counter/src'), join(root, 'src'), { recursive: true })
  writeFileSync(join(root, 'package.json'), '{"name":"watched"}')
  writeFileSync(join(root, 'build'), "require('node:fs').writeFileSync(process.argv.at(-1), Buffer.from([0,97,115,109,1,0,0,0]))")
  for (const name of ['BLOOD', 'BLOOD_CC', 'BLOOD_WASM_LD']) {
    const before = process.env[name]
    process.env[name] = process.execPath
    t.after(() => {
      if (before === undefined) delete process.env[name]
      else process.env[name] = before
    })
  }
  return root
}

test('the web server builds after every replaced file', { timeout: 30000 }, async (t) => {
  const root = counter(t)
  const logs: string[] = []
  const server = await serveWeb(openProject(root), 0, (line: string) => logs.push(line))
  t.after(async () => {
    server.closeAllConnections()
    server.close()
    await once(server, 'close')
  })
  await until(() => logs.length === 1, 'Did not build at the start')
  for (const builds of [2, 3, 4]) {
    await wait(200)
    replace(join(root, 'src/main.blood'), `// ${builds}\n`)
    await until(() => logs.length === builds, `Did not start build ${builds}`)
  }
})

test('Metro builds after every replaced file', { timeout: 30000 }, async (t) => {
  const root = counter(t)
  const metro = JSON.stringify(join(repository, 'packages/blood-native/metro.js'))
  const { CI: _, ...env } = process.env
  const child = spawn(process.execPath, ['-e', `require(${metro}).withBloodNative({ projectRoot: ${JSON.stringify(root)} })`], { env })
  t.after(async () => {
    child.kill()
    await once(child, 'close')
  })
  let output = ''
  child.stdout.on('data', (text) => (output += text))
  const builds = () => output.match(/built in/g)?.length ?? 0
  await until(() => output.includes('watching'), 'Metro did not start watching')
  for (const count of [2, 3, 4]) {
    await wait(200)
    replace(join(root, 'src/main.blood'), `// ${count}\n`)
    await until(() => builds() === count, `Did not start build ${count}: ${output}`)
  }
})

test('linked folders report new pictures and edits without following cycles', { skip: process.platform === 'win32' }, async t => {
  const root = temporary(t)
  const shared = temporary(t)
  symlinkSync(shared, join(root, 'linked'))
  symlinkSync(root, join(shared, 'back'))
  const { hears } = follow(t, root)
  const photo = join(shared, 'cover.png')
  await hears(join('linked', 'cover.png'), () => writeFileSync(photo, 'first'))
  await hears(join('linked', 'cover.png'), () => replace(photo, 'second'))
})
