import { spawnSync } from 'node:child_process'
import { basename } from 'node:path'
import { paint } from './color.mjs'
import { bloodVersion, findBlood, findNdk, findWasm2js, findWasmTools, TESTED_BLOOD } from './toolchain.mjs'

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

export function examine(say) {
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

  say('\nTo build your own app')
  if (process.platform === 'darwin') {
    const xcode = firstLine('xcodebuild', ['-version'])
    if (xcode) good('Xcode', xcode)
    else later('Xcode', 'needed for `npx expo run:ios`')
  } else {
    later('Xcode', 'iOS builds need a Mac')
  }
  const ndk = findNdk()
  if (ndk) good('Android NDK', basename(ndk))
  else later('Android NDK', 'needed for `npx expo run:android`, install it from Android Studio')
  return ready
}
