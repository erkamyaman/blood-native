import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, join, resolve } from 'node:path'
import { paint } from './color.mjs'
import { bloodVersion, findBlood, findJdk, findNdk, findWasm2js, findWasmTools, jdkVersion, TESTED_BLOOD } from './toolchain.mjs'

const attempt = (run) => {
  try {
    return { value: run() }
  } catch (error) {
    return { error }
  }
}

const firstLine = (command, args) => {
  const { status, stdout } = spawnSync(command, args, { encoding: 'utf8' })
  return status === 0 ? stdout.split('\n')[0].trim() : null
}

const nativePackages = ['expo-camera', 'expo-video', 'react-native-webview']

const hasPackageManifest = (fromDependency, name, manifest) => {
  const expected = new Set()
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    const spec = manifest[field]?.[name]
    const alias = typeof spec === 'string' && /^npm:((?:@[^/]+\/)?[^@/]+)(?:@.*)?$/.exec(spec)
    if (typeof spec === 'string') expected.add(alias ? alias[1] : name)
  }
  if (!expected.size) expected.add(name)
  const direct = attempt(() => fromDependency.resolve(`${name}/package.json`)).value
  const paths = (fromDependency.resolve.paths(name) ?? [])
    .filter(path => basename(path) === 'node_modules')
    .map(path => join(path, name, 'package.json'))
  return [direct, ...paths].some(path => path && basename(path) === 'package.json' &&
    expected.has(attempt(() => JSON.parse(readFileSync(path, 'utf8'))).value?.name))
}

export function examine(say, app = process.cwd()) {
  let ready = true
  const good = (name, detail) => say(`${paint('green', 'ok')}       ${name.padEnd(22)} ${detail}`)
  const bad = (name, detail) => {
    ready = false
    say(`${paint('red', 'missing')}  ${name.padEnd(22)} ${detail}`)
  }
  const note = (name, detail) => say(`${paint('yellow', 'note')}     ${name.padEnd(22)} ${detail}`)
  const later = (name, detail) => say(`${paint('yellow', 'later')}    ${name.padEnd(22)} ${detail}`)

  say('To run and hot reload')
  const blood = attempt(findBlood)
  if (blood.error) bad('Blood', blood.error.message)
  else {
    const version = bloodVersion(blood.value)
    good('Blood', `${version}, ${blood.value}`)
    if (!version.startsWith(`blood ${TESTED_BLOOD} `)) {
      note('Blood version', `tested with ${TESTED_BLOOD}, an app switches to it and downloads it if needed`)
    }
  }
  const wasm = attempt(findWasmTools)
  if (wasm.error) bad('WebAssembly clang', wasm.error.message)
  else good('WebAssembly clang', wasm.value.clang)
  if (findWasm2js().length === 1) good('wasm2js', findWasm2js()[0])
  else good('wasm2js', 'the npm copy, `brew install binaryen` makes each save faster')

  const manifestPath = join(resolve(app), 'package.json')
  const manifest = attempt(() => JSON.parse(readFileSync(manifestPath, 'utf8')))
  if (manifest.error && manifest.error.code !== 'ENOENT') note('App packages', 'could not read package.json')
  const declared = nativePackages.filter(name =>
    ['dependencies', 'devDependencies', 'optionalDependencies'].some(field =>
      Object.hasOwn(manifest.value?.[field] ?? {}, name)))
  if (declared.length) {
    say('\nNative packages declared by the app')
    const fromApp = createRequire(manifestPath)
    for (const name of declared) {
      const fromDependency = manifest.value.name === name
        ? createRequire(join(resolve(app), 'node_modules', '.blood-native-doctor.cjs'))
        : fromApp
      if (!attempt(() => fromDependency.resolve(name)).error) good(name, 'JavaScript package found; check the native build on a phone')
      else if (hasPackageManifest(fromDependency, name, manifest.value)) {
        note(name, `package manifest found, Node entry not resolved; if incomplete, run \`npx expo install ${name}\`; check the native build on a phone`)
      } else bad(name, `declared but not installed; run \`npx expo install ${name}\``)
    }
  }

  say('\nTo build your own app')
  if (process.platform === 'darwin') {
    const xcode = firstLine('xcodebuild', ['-version'])
    if (xcode) good('Xcode', xcode)
    else later('Xcode', 'needed for `npx expo run:ios`')
  } else {
    later('Xcode', 'iOS builds need a Mac')
  }
  const jdk = findJdk()
  const jdkVersionResult = jdk ? attempt(() => jdkVersion(jdk)) : null
  if (jdkVersionResult && !jdkVersionResult.error) good('JDK', `${jdkVersionResult.value}, ${jdk}`)
  else later('JDK', 'needed for `npx expo run:android`, install a JDK from https://adoptium.net')
  const ndk = findNdk()
  if (ndk) good('Android NDK', basename(ndk))
  else later('Android NDK', 'needed for `npx expo run:android`, install it from Android Studio')
  return ready
}
