import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { after, before, test } from 'node:test'
import { promisify } from 'node:util'
import { findNpm } from '../packages/blood-native/tools/create.mjs'
import { repository } from '../packages/blood-native/tools/project.mjs'

const run = promisify(execFile)
const SYSTEMS = [{ name: 'iOS', expo: 'apple', reactNative: 'ios' }, { name: 'Android', expo: 'android', reactNative: 'android' }]

interface Linked {
  names: string[]
  roots: Map<string, string>
  duplicates: string[]
}

const [npm, ...first] = findNpm()
const work = realpathSync(mkdtempSync(join(tmpdir(), 'blood-native-packages-')))
const alone = { starter: join(work, 'alone/starter'), camera: join(work, 'alone/camera') }
const workspace = join(work, 'workspace')
const shared = { starter: join(workspace, 'apps/starter'), camera: join(workspace, 'apps/camera') }
const places = [{ name: 'on its own', apps: alone }, { name: 'in a workspace', apps: shared }]
const linked = new Map<string, Linked>()

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
const writeJson = (path: string, value: object) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
const dependenciesOf = (folder: string) => readJson(join(repository, folder, 'package.json')).dependencies as Record<string, string>
const tour = dependenciesOf('examples/tour')
const examples = readdirSync(join(repository, 'examples'))
  .filter((name) => existsSync(join(repository, 'examples', name, 'package.json')))
  .flatMap((name) => Object.keys(dependenciesOf(join('examples', name))))
const extras = [...new Set(examples)].filter((name) => !(name in dependenciesOf('template')))
const autolinking = (args: string[], cwd: string) => {
  const expo = createRequire(join(cwd, 'package.json')).resolve('expo/package.json')
  const command = createRequire(expo).resolve('expo-modules-autolinking/bin/expo-modules-autolinking.js')
  return run(process.execPath, [command, ...args, '--json'], { cwd, maxBuffer: 1 << 26 }).then(({ stdout }) => JSON.parse(stdout))
}

function makeStarter(): string {
  const packed = execFileSync(npm, [...first, 'pack', '--silent', '--pack-destination', work], {
    cwd: join(repository, 'packages/blood-native'), encoding: 'utf8',
  }).trim().split('\n').pop()!
  execFileSync('tar', ['-xf', packed], { cwd: work })
  const starter = join(work, 'starter')
  execFileSync(process.execPath, [join(work, 'package/bin/blood-native.mjs'), 'new', starter, '--no-install'], { cwd: work })
  return copyApp(starter, starter, { 'blood-native': `file:${join(work, packed)}` })
}

function copyApp(from: string, to: string, added: Record<string, string>): string {
  if (from !== to) cpSync(from, to, { recursive: true })
  const path = join(to, 'package.json')
  const manifest = readJson(path)
  writeJson(path, { ...manifest, name: to.split(sep).pop(), dependencies: { ...manifest.dependencies, ...added } })
  return to
}

function installed(folder: string, name: string): string[] {
  const modules = join(folder, 'node_modules')
  if (!existsSync(modules)) return []
  return readdirSync(modules, { withFileTypes: true }).flatMap((entry) => {
    const path = join(modules, entry.name)
    if (entry.isSymbolicLink() || !entry.isDirectory()) return []
    const packages = entry.name.startsWith('@') ? readdirSync(path).map((inner) => join(path, inner)) : [path]
    return packages.flatMap((inner) => [...(inner === join(modules, name) ? [inner] : []), ...installed(inner, name)])
  })
}

function coreFrom(folder: string): string | undefined {
  const paths = createRequire(join(folder, 'package.json')).resolve.paths('expo-modules-core')!
  const path = paths.map((modules) => join(modules, 'expo-modules-core')).find((core) => existsSync(core))
  return path && realpathSync(path)
}

function brought(app: string, name: string, seen = new Set<string>()): Set<string> {
  const path = createRequire(join(app, 'package.json')).resolve.paths(name)!.map((folder) => join(folder, name)).find((folder) => existsSync(folder))
  if (!path || seen.has(name)) return seen
  seen.add(name)
  for (const inner of Object.keys(readJson(join(path, 'package.json')).dependencies ?? {})) brought(realpathSync(path), inner, seen)
  return seen
}

async function link(app: string, system: (typeof SYSTEMS)[number]): Promise<void> {
  const [search, expo, reactNative] = await Promise.all([
    autolinking(['search', '-p', system.expo], app),
    autolinking(['resolve', '-p', system.expo], app),
    autolinking(['react-native-config', '-p', system.reactNative], app),
  ])
  const found = Object.values<{ name: string; path: string; duplicates: unknown[] }>(search)
  const roots = new Map<string, string>()
  for (const { name, path } of found) roots.set(name, path)
  for (const { name, root } of Object.values<{ name: string; root: string }>(reactNative.dependencies)) roots.set(name, root)
  const names = new Set<string>([...expo.modules.map((module: { packageName: string }) => module.packageName), ...Object.keys(reactNative.dependencies)])
  const duplicates = found.filter((module) => module.duplicates.length).map((module) => module.name)
  linked.set(`${app} ${system.name}`, { names: [...names].sort(), roots, duplicates })
}

before(async () => {
  const starter = makeStarter()
  const camera = { 'expo-camera': tour['expo-camera'] }
  for (const { apps } of places) {
    copyApp(starter, apps.starter, {})
    copyApp(starter, apps.camera, camera)
  }
  copyApp(starter, join(workspace, 'apps/video'), { 'expo-video': tour['expo-video'] })
  writeJson(join(workspace, 'package.json'), {
    name: 'workspace', private: true, workspaces: ['apps/*'], devDependencies: { 'react-native-webview': tour['react-native-webview'] },
  })
  await Promise.all([alone.starter, alone.camera, workspace].map((cwd) =>
    run(npm, [...first, 'install', '--no-audit', '--no-fund', '--prefer-offline'], { cwd, maxBuffer: 1 << 26 })))
  await Promise.all(places.flatMap(({ apps }) => Object.values(apps).flatMap((app) => SYSTEMS.map((system) => link(app, system)))))
})

after(() => rmSync(work, { recursive: true, force: true }))

test('the packed library runs the current Tour outside the workspace', () => {
  const project = join(work, 'tour')
  for (const name of ['package.json', 'app.json', 'src']) {
    cpSync(join(repository, 'examples/tour', name), join(project, name), { recursive: true })
  }
  const cli = join(alone.starter, 'node_modules/blood-native/bin/blood-native.mjs')
  execFileSync(process.execPath, [cli, 'test'], { cwd: project, stdio: 'inherit' })
})

for (const { name: place, apps } of places) {
  for (const system of SYSTEMS) {
    const of = (app: string) => linked.get(`${app} ${system.name}`)!

    test(`${system.name}, ${place}: only the app that asks for the camera gets it`, () => {
      assert.ok(!of(apps.starter).names.includes('expo-camera'))
      assert.deepEqual(of(apps.camera).names.filter((name) => !of(apps.starter).names.includes(name)), ['expo-camera'])
      assert.deepEqual(of(apps.starter).names.filter((name) => !of(apps.camera).names.includes(name)), [])
    })

    test(`${system.name}, ${place}: the starter links what it declares and what Expo brings`, (t) => {
      const { names } = of(apps.starter)
      const declared = Object.keys(readJson(join(apps.starter, 'package.json')).dependencies)
      const expected = new Set([...declared, ...brought(apps.starter, 'expo')])
      t.diagnostic(names.join(' '))
      assert.ok(names.includes('blood-native') && names.includes('react-native-screens'))
      assert.deepEqual(names.filter((name) => !expected.has(name)), [])
    })

    test(`${system.name}, ${place}: packages of tests and examples stay out of the starter`, () => {
      const expo = brought(apps.starter, 'expo')
      const others = extras.filter((name) => !expo.has(name))
      assert.ok(others.includes('expo-camera') && others.includes('expo-video') && others.includes('react-native-webview'))
      assert.deepEqual(of(apps.starter).names.filter((name) => others.includes(name)), [])
    })

    test(`${system.name}, ${place}: every native package sees the same Expo modules core`, () => {
      for (const app of Object.values(apps)) {
        const { roots, duplicates } = of(app)
        const core = roots.get('expo-modules-core')!
        assert.deepEqual(duplicates, [])
        for (const [name, root] of roots) assert.equal(coreFrom(root) ?? core, core, `${name} sees another core`)
      }
    })
  }
}

test('one copy of the Expo modules core is installed', () => {
  for (const root of [alone.starter, alone.camera]) assert.equal(installed(root, 'expo-modules-core').length, 1, root)
  assert.equal([workspace, ...Object.values(shared), join(workspace, 'apps/video')].flatMap((root) => installed(root, 'expo-modules-core')).length, 1)
})

test('the workspace has the packages within reach that its starter does not link', () => {
  for (const name of ['expo-camera', 'expo-video', 'react-native-webview']) {
    assert.equal(installed(workspace, name).length, 1, name)
    assert.equal(installed(alone.starter, name).length, 0, name)
  }
})
