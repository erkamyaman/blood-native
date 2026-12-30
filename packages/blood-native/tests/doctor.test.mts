import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import fs, { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { test } from 'node:test'
import { examine } from '../tools/doctor.mjs'
import { findJdk, jdkVersion } from '../tools/toolchain.mjs'

const folder = () => mkdtempSync(join(tmpdir(), 'blood-native-doctor-'))

const JAVA = process.platform === 'win32' ? 'java.exe' : 'java'

const scripts = new Set<string>()

const { spawnSync, execFileSync } = childProcess
const withNode = (run: Function) => (command: string, args: string[], options: object) =>
  scripts.has(command) ? run(process.execPath, [command, ...args], options) : run(command, args, options)
Object.assign(childProcess, { spawnSync: withNode(spawnSync), execFileSync: withNode(execFileSync) })
syncBuiltinESMExports()

const script = (path: string, body: string) => {
  scripts.add(path)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, body)
}

const clean = (text: string) => text.replace(/\x1b\[\d+m/g, '')

const setEnv = (values: Record<string, string | undefined>) => {
  const saved: Record<string, string | undefined> = {}
  for (const [key, value] of Object.entries(values)) {
    saved[key] = process.env[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  return () => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

const java = (root: string, folderName: string, version: string) => {
  const path = join(root, folderName, 'bin', JAVA)
  script(path, `if (process.argv[2] === '--version') console.log('${version}')\nelse process.exit(1)`)
  return path
}

const fakeTools = (root: string) => {
  const blood = join(root, 'blood')
  script(blood, 'console.log("blood 0.0.28 test")')
  const clang = join(root, 'clang')
  script(clang, 'console.log("wasm32")')
  const linker = join(root, 'wasm-ld')
  script(linker, '')
  const wasm2js = join(root, 'wasm2js')
  script(wasm2js, '')
  return { BLOOD: blood, BLOOD_CC: clang, BLOOD_WASM_LD: linker, BLOOD_WASM2JS: wasm2js }
}

test('findJdk prefers JAVA_HOME over java on PATH', () => {
  const root = folder()
  const home = java(root, 'jdk', 'openjdk 21.0.1 2025-10-21')
  const path = join(root, 'bin')
  script(join(path, JAVA), 'console.log("openjdk 17.0.1")')
  const restore = setEnv({ JAVA_HOME: join(root, 'jdk'), PATH: path })
  try {
    assert.equal(findJdk(), home)
  } finally {
    restore()
  }
})

test('findJdk falls back to java on PATH', () => {
  const root = folder()
  const path = join(root, 'bin')
  const bin = join(path, JAVA)
  script(bin, 'console.log("openjdk 17.0.1")')
  const restore = setEnv({ JAVA_HOME: undefined, PATH: path })
  try {
    assert.equal(findJdk(), bin)
  } finally {
    restore()
  }
})

test('findJdk skips a non-runnable java earlier on PATH', () => {
  const root = folder()
  const first = join(root, 'first')
  mkdirSync(first)
  writeFileSync(join(first, JAVA), 'not executable')
  const second = join(root, 'second')
  const bin = join(second, JAVA)
  script(bin, 'console.log("openjdk 17.0.1")')
  const restore = setEnv({ JAVA_HOME: undefined, PATH: `${first}${delimiter}${second}` })
  try {
    assert.equal(findJdk(), bin)
  } finally {
    restore()
  }
})

test('findJdk reads a legacy java version from stderr', () => {
  const root = folder()
  const path = join(root, 'bin')
  const bin = join(path, JAVA)
  script(bin, `if (process.argv[2] === '-version') console.error('openjdk version "1.8.0_402"')
else process.exit(1)`)
  const restore = setEnv({ JAVA_HOME: undefined, PATH: path })
  try {
    assert.equal(findJdk(), bin)
  } finally {
    restore()
  }
})

test('findJdk skips a java stub that does not run', () => {
  const root = folder()
  const path = join(root, 'bin')
  script(join(path, JAVA), 'console.error("Unable to locate a Java Runtime.")\nprocess.exitCode = 1')
  const restore = setEnv({ JAVA_HOME: join(root, 'missing'), PATH: path })
  try {
    assert.equal(findJdk(), null)
  } finally {
    restore()
  }
})

test('doctor reports a JDK and does not fail without one', () => {
  const root = folder()
  const tools = fakeTools(root)
  const empty = join(root, 'empty')
  mkdirSync(empty)
  const restoreMissing = setEnv({ ...tools, JAVA_HOME: undefined, PATH: empty })
  const missing: string[] = []
  try {
    assert.equal(examine((line: string) => void missing.push(line)), true)
  } finally {
    restoreMissing()
  }
  assert.match(clean(missing.join('\n')), /^later\s+JDK\s+needed for `npx expo run:android`/m)

  const home = java(root, 'jdk', 'openjdk 21.0.1 2025-10-21')
  const restoreFound = setEnv({ ...tools, JAVA_HOME: join(root, 'jdk'), PATH: empty })
  const found: string[] = []
  try {
    assert.equal(examine((line: string) => void found.push(line)), true)
  } finally {
    restoreFound()
  }
  assert.ok(clean(found.join('\n')).split('\n').some((line) => /^ok\s+JDK\s+/.test(line) && line.includes(`openjdk 21.0.1 2025-10-21, ${home}`)))
})

test('doctor promises a download of the tested Blood only where there is one', () => {
  const root = folder()
  const tools = fakeTools(root)
  script(tools.BLOOD, 'console.log("blood 1.2.3 test")')
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
  const restore = setEnv({ ...tools, JAVA_HOME: undefined, PATH: '' })
  const note = (value: string) => {
    Object.defineProperty(process, 'platform', { ...platform, value })
    const lines: string[] = []
    examine((line: string) => void lines.push(clean(line)))
    return lines.find((line) => /^note\s+Blood version/.test(line)) ?? ''
  }
  try {
    assert.match(note('linux'), /downloads it if needed$/)
    assert.match(note('win32'), /not downloaded on Windows$/)
  } finally {
    Object.defineProperty(process, 'platform', platform)
    restore()
  }
})

test('doctor names the packages of the system it runs on', (t) => {
  const exists = fs.existsSync
  t.mock.method(fs, 'existsSync', (path: string) => !/^\/(opt\/homebrew|usr\/local)\//.test(path) && exists(path))
  syncBuiltinESMExports()
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
  const says = (value: string, manager?: string) => {
    const root = folder()
    const tools = fakeTools(root)
    const bin = join(root, 'bin')
    mkdirSync(bin)
    if (manager) script(join(bin, manager), '')
    const restore = setEnv({ ...tools, BLOOD_CC: undefined, BLOOD_WASM_LD: undefined, BLOOD_WASM2JS: undefined, JAVA_HOME: undefined, ANDROID_NDK_HOME: undefined, ANDROID_HOME: undefined, ANDROID_SDK_ROOT: undefined, HOME: root, USERPROFILE: root, ProgramFiles: root, PATH: bin })
    Object.defineProperty(process, 'platform', { ...platform, value })
    const lines: string[] = []
    try {
      assert.equal(examine((line: string) => void lines.push(clean(line))), false)
    } finally {
      Object.defineProperty(process, 'platform', platform)
      restore()
    }
    return lines.filter((line) => /WebAssembly clang|wasm2js/.test(line)).join('\n')
  }
  for (const [manager, command] of [
    ['apt-get', 'sudo apt-get install'],
    ['dnf', 'sudo dnf install'],
    ['pacman', 'sudo pacman -S'],
    ['zypper', 'sudo zypper install'],
    ['apk', 'sudo apk add'],
  ]) {
    const lines = says('linux', manager)
    assert.ok(lines.includes(`Install one with \`${command} clang lld\`, or install the Android NDK`), lines)
    assert.ok(lines.includes(`\`${command} binaryen\` makes each save faster`), lines)
    assert.doesNotMatch(lines, /brew/)
  }
  for (const [lines, install] of [
    [says('linux'), 'Install'],
    [says('win32'), 'Install LLVM from https://github.com/llvm/llvm-project/releases, or'],
  ]) {
    assert.ok(lines.includes(`was found. ${install} the Android NDK from Android Studio.`), lines)
    assert.match(lines, /the npm copy$/)
  }
})

test('jdkVersion skips diagnostic lines before the version', () => {
  const root = folder()
  const path = join(root, 'bin')
  const bin = join(path, JAVA)
  script(bin, `if (process.argv[2] !== '--version') process.exit(1)
console.log('Picked up JAVA_TOOL_OPTIONS: -Xmx1g')
console.log('Listening for transport dt_socket at address: 1234')
console.log('openjdk 21.0.1 2025-10-21')`)
  assert.equal(jdkVersion(bin), 'openjdk 21.0.1 2025-10-21')
})

test('findJdk skips a java probe that hangs', () => {
  const root = folder()
  const path = join(root, 'bin')
  script(join(path, JAVA), 'setTimeout(() => {}, 15000)')
  const restore = setEnv({ JAVA_HOME: undefined, PATH: path })
  const started = Date.now()
  try {
    assert.equal(findJdk(), null)
  } finally {
    restore()
  }
  assert.ok(Date.now() - started < 10000)
})

test('doctor treats a java probe failure as missing', () => {
  const root = folder()
  const tools = fakeTools(root)
  const home = join(root, 'jdk')
  const path = join(home, 'bin', JAVA)
  const state = join(root, 'probed')
  script(path, `const { existsSync, writeFileSync } = require('node:fs')
if (process.argv[2] !== '--version' || existsSync(${JSON.stringify(state)})) process.exit(1)
writeFileSync(${JSON.stringify(state)}, '')
console.log('openjdk 21.0.1 2025-10-21')`)
  const empty = join(root, 'empty')
  mkdirSync(empty)
  const restore = setEnv({ ...tools, JAVA_HOME: home, PATH: empty })
  const lines: string[] = []
  try {
    assert.equal(examine((line: string) => void lines.push(line)), true)
  } finally {
    restore()
  }
  assert.ok(existsSync(state))
  assert.match(clean(lines.join('\n')), /^later\s+JDK\s+needed for `npx expo run:android`/m)
})

const appManifest = (app: string, dependencies: Record<string, string>) => {
  mkdirSync(app, { recursive: true })
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'fixture-app', dependencies }))
}

const installed = (root: string, name: string, exportsOnly = false) => {
  const path = join(root, 'node_modules', name)
  mkdirSync(path, { recursive: true })
  writeFileSync(join(path, 'package.json'), JSON.stringify({ name, main: 'index.js', ...(exportsOnly ? { exports: './index.js' } : {}) }))
  writeFileSync(join(path, 'index.js'), 'throw new Error("Doctor must not execute package code")')
}

const doctorFor = (app: string) => {
  const root = folder()
  const tools = fakeTools(root)
  const empty = join(root, 'empty')
  mkdirSync(empty)
  const restore = setEnv({ ...tools, JAVA_HOME: undefined, PATH: empty })
  const lines: string[] = []
  try {
    const ready = examine((line: string) => void lines.push(line), app)
    return { ready, text: clean(lines.join('\n')) }
  } finally {
    restore()
  }
}

test('doctor identifies installed declared native packages without claiming a phone build', () => {
  const app = folder()
  appManifest(app, { 'expo-camera': '1.0.0', 'expo-video': '1.0.0', 'react-native-webview': '1.0.0' })
  for (const name of ['expo-camera', 'expo-video', 'react-native-webview']) installed(app, name, name === 'expo-video')
  const { ready, text } = doctorFor(app)
  assert.equal(ready, true)
  for (const name of ['expo-camera', 'expo-video', 'react-native-webview']) {
    assert.match(text, new RegExp(`^ok\\s+${name}\\s+JavaScript package found`, 'm'))
  }
  assert.match(text, /native build.*phone/i)
})

test('doctor reports missing declared native packages, not undeclared ones, without installing', () => {
  const app = folder()
  appManifest(app, { 'expo-camera': '1.0.0' })
  const { ready, text } = doctorFor(app)
  assert.equal(ready, false)
  assert.match(text, /^missing\s+expo-camera\s+.*npx expo install expo-camera/m)
  assert.doesNotMatch(text, /expo-video|react-native-webview/)
  assert.equal(existsSync(join(app, 'node_modules')), false)
})

test('doctor resolves workspace-hoisted native packages from the app directory', () => {
  const workspace = folder()
  const app = join(workspace, 'apps', 'tour')
  appManifest(app, { 'react-native-webview': '1.0.0' })
  installed(workspace, 'react-native-webview', true)
  const { ready, text } = doctorFor(app)
  assert.equal(ready, true)
  assert.match(text, /^ok\s+react-native-webview\s+JavaScript package found/m)
  assert.doesNotMatch(text, /expo-camera|expo-video/)
  assert.equal(existsSync(join(app, 'node_modules')), false)
})

test('doctor skips native packages when the app did not declare any', () => {
  const app = folder()
  appManifest(app, { 'expo-camera': '1.0.0' })
  assert.equal(doctorFor(app).ready, false)
  appManifest(app, {})
  const { ready, text } = doctorFor(app)
  assert.equal(ready, true)
  assert.doesNotMatch(text, /expo-camera|expo-video|react-native-webview/)
})

test('doctor does not mistake an app self-reference for an installed dependency', () => {
  const workspace = folder()
  const app = join(workspace, 'apps', 'camera')
  mkdirSync(app, { recursive: true })
  writeFileSync(join(app, 'package.json'), JSON.stringify({
    name: 'expo-camera', exports: './index.js', dependencies: { 'expo-camera': '1.0.0' },
  }))
  writeFileSync(join(app, 'index.js'), 'throw new Error("Doctor must not execute app code")')
  const missing = doctorFor(app)
  assert.equal(missing.ready, false)
  assert.match(missing.text, /^missing\s+expo-camera\s+.*npx expo install expo-camera/m)
  installed(workspace, 'expo-camera')
  const present = doctorFor(app)
  assert.equal(present.ready, true)
  assert.match(present.text, /^ok\s+expo-camera\s+JavaScript package found/m)
  assert.equal(existsSync(join(app, 'node_modules')), false)
})

test('doctor distinguishes a manifest-only install from a resolved JavaScript entry', () => {
  const app = folder()
  appManifest(app, { 'expo-camera': '1.0.0' })
  const path = join(app, 'node_modules', 'expo-camera')
  mkdirSync(path, { recursive: true })
  writeFileSync(join(path, 'package.json'), JSON.stringify({ name: 'expo-camera', main: 'index.js' }))
  const incomplete = doctorFor(app)
  assert.equal(incomplete.ready, true)
  assert.match(incomplete.text, /^note\s+expo-camera\s+.*manifest found.*entry not resolved.*npx expo install expo-camera/m)
  assert.doesNotMatch(incomplete.text, /^ok\s+expo-camera/m)
  writeFileSync(join(path, 'index.js'), 'throw new Error("Doctor must not execute package code")')
  const present = doctorFor(app)
  assert.equal(present.ready, true)
  assert.match(present.text, /^ok\s+expo-camera\s+JavaScript package found/m)
})

test('doctor does not call manifest-resolved import-only and native-only packages missing', () => {
  const app = folder()
  appManifest(app, { 'expo-video': '1.0.0', 'react-native-webview': '1.0.0' })
  for (const [name, manifest, entry] of [
    ['expo-video', { type: 'module', exports: { '.': { import: './entry.js' }, './package.json': './package.json' } }, 'entry.js'],
    ['react-native-webview', { 'react-native': 'entry.native.js' }, 'entry.native.js'],
  ] as const) {
    const path = join(app, 'node_modules', name)
    mkdirSync(path, { recursive: true })
    writeFileSync(join(path, 'package.json'), JSON.stringify({ name, ...manifest }))
    writeFileSync(join(path, entry), 'throw new Error("Doctor must not execute package code")')
  }
  const { ready, text } = doctorFor(app)
  assert.equal(ready, true)
  for (const name of ['expo-video', 'react-native-webview']) {
    assert.match(text, new RegExp(`^note\\s+${name}\\s+.*manifest found.*entry not resolved`, 'm'))
    assert.doesNotMatch(text, new RegExp(`^missing\\s+${name}`, 'm'))
  }
})

test('doctor finds hoisted packages whose exports hide their manifest from Node', () => {
  const workspace = folder()
  const app = join(workspace, 'apps', 'tour')
  appManifest(app, { 'expo-video': '1.0.0', 'react-native-webview': '1.0.0' })
  for (const [name, condition] of [['expo-video', 'import'], ['react-native-webview', 'react-native']]) {
    const path = join(workspace, 'node_modules', name)
    mkdirSync(path, { recursive: true })
    writeFileSync(join(path, 'package.json'), JSON.stringify({
      name, type: 'module', exports: { '.': { [condition]: './entry.js' } },
    }))
    writeFileSync(join(path, 'entry.js'), 'throw new Error("Doctor must not execute package code")')
  }
  const { ready, text } = doctorFor(app)
  assert.equal(ready, true)
  for (const name of ['expo-video', 'react-native-webview']) {
    assert.match(text, new RegExp(`^note\\s+${name}\\s+.*manifest found.*entry not resolved`, 'm'))
  }
  assert.equal(existsSync(join(app, 'node_modules')), false)
})

test('doctor does not treat unrelated or unreadable manifests as installed packages', () => {
  const app = folder()
  appManifest(app, { 'expo-camera': '1.0.0', 'expo-video': '1.0.0', 'react-native-webview': '1.0.0' })
  for (const [name, manifest] of [
    ['expo-camera', JSON.stringify({ name: 'not-expo-camera', exports: { '.': { import: './entry.js' } } })],
    ['expo-video', '{ malformed json'],
  ]) {
    const path = join(app, 'node_modules', name)
    mkdirSync(path, { recursive: true })
    writeFileSync(join(path, 'package.json'), manifest)
  }
  const { ready, text } = doctorFor(app)
  assert.equal(ready, false)
  for (const name of ['expo-camera', 'expo-video', 'react-native-webview']) {
    assert.match(text, new RegExp(`^missing\\s+${name}\\s+.*npx expo install ${name}`, 'm'))
  }
})

test('doctor accepts the declared npm alias of a native-only package', () => {
  const app = folder()
  appManifest(app, { 'expo-camera': 'npm:@example/camera@1.0.0' })
  const path = join(app, 'node_modules', 'expo-camera')
  mkdirSync(path, { recursive: true })
  writeFileSync(join(path, 'package.json'), JSON.stringify({ name: '@example/camera', 'react-native': 'index.native.js' }))
  const { ready, text } = doctorFor(app)
  assert.equal(ready, true)
  assert.match(text, /^note\s+expo-camera\s+.*manifest found/m)
})
