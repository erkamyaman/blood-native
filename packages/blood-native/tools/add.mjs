import { execFileSync } from 'node:child_process'
import { constants, copyFileSync, linkSync, lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join, relative, sep } from 'node:path'
import { generateModule, sameSource } from './module.mjs'
import { openProject } from './project.mjs'

const recipes = new Map([
  ['battery', ['expo-battery', 'BatteryReading { pub batteryLevel: f64 }']],
  ['network', ['expo-network', 'NetworkReading { pub isConnected: bool }']],
  ['accelerometer', ['expo-sensors', 'Acceleration { pub x: f64, pub y: f64, pub z: f64 }']],
  ['clipboard', ['expo-clipboard']],
  ['brightness', ['expo-brightness']],
  ['device', ['expo-device']],
  ['screen-orientation', ['expo-screen-orientation']],
  ['keep-awake', ['expo-keep-awake']],
  ['local-authentication', ['expo-local-authentication']],
  ['location', ['expo-location']],
  ['mail-composer', ['expo-mail-composer']],
  ['sms', ['expo-sms']],
  ['store-review', ['expo-store-review']],
  ['speech', ['expo-speech']],
  ['secure-store', ['expo-secure-store']],
  ['gyroscope', ['expo-sensors', 'AngularVelocity { pub x: f64, pub y: f64, pub z: f64 }']],
  ['magnetometer', ['expo-sensors', 'MagneticField { pub x: f64, pub y: f64, pub z: f64 }']],
  ['barometer', ['expo-sensors', 'AirPressure { pub pressure: f64 }']],
  ['camera', ['expo-camera', 'CameraAccess { pub status: str, pub granted: bool, pub canAskAgain: bool }']],
  ['calendar', ['expo-calendar', 'CalendarAccess { pub status: str, pub granted: bool, pub canAskAgain: bool }']],
  ['contacts', ['expo-contacts', 'ContactsAccess { pub status: str, pub granted: bool, pub canAskAgain: bool }']],
  ['image-picker', ['expo-image-picker', 'ImagePickerAccess { pub status: str, pub granted: bool, pub canAskAgain: bool }']],
  ['location-permissions', ['expo-location', 'LocationPermissionsAccess { pub status: str, pub granted: bool, pub canAskAgain: bool }']],
  ['notification-permissions', ['expo-notifications', 'NotificationPermissionsAccess { pub status: str, pub granted: bool, pub canAskAgain: bool }']],
  ['badge', ['expo-notifications']],
  ['splash-screen', ['expo-splash-screen']],
  ['review-prompt', ['expo-store-review']],
  ['display-brightness', ['expo-brightness']],
  ['orientation-lock', ['expo-screen-orientation']],
])

export function listBindings() {
  return Array.from(recipes, ([name, [dependency]]) => ({ name, dependency }))
}

export function addBinding(key, folder, dryRun, say) {
  if (!recipes.has(key)) throw new Error('Usage: blood-native add <name>. Run blood-native add --list to see available bindings.')
  const [dependency, record] = recipes.get(key)
  const root = realpathSync(folder)
  const { app } = openProject(root)
  const dir = realpathSync(app)
  const path = relative(root, dir)
  if (path === '..' || path.startsWith('..' + sep) || isAbsolute(path)) throw new Error('The source folder must be inside the app.')
  const name = /name:\s*"([^"]+)"/.exec(readFileSync(join(dir, 'package.blood'), 'utf8'))?.[1] ?? 'app'
  const contract = JSON.parse(readFileSync(new URL('./recipes/' + key + '.json', import.meta.url), 'utf8'))
  const source = generateModule({ ...contract, namespace: name }) + (record ? '\n@derive(Eq, std.Json)\npub struct ' + record + '\n' : '')
  const file = join(dir, key + '.blood')
  const label = relative(root, file)
  const check = () => {
    const existing = lstatSync(file, { throwIfNoEntry: false })
    if (existing && (!existing.isFile() || !sameSource(readFileSync(file, 'utf8'), source))) {
      throw new Error('Keeping ' + label + '. Move it aside before adding ' + key + '.')
    }
    return existing
  }
  const existing = check()

  const manifest = join(root, 'package.json')
  const local = createRequire(manifest)
  const installed = (fresh = false) => {
    if (!JSON.parse(readFileSync(manifest, 'utf8')).dependencies?.[dependency]) return false
    try {
      if (fresh) {
        // Node caches missing manifests. Resolve again outside the installer process.
        execFileSync(process.execPath, ['-e', "require.resolve(process.argv[1])", dependency], { cwd: root, stdio: 'ignore' })
      } else local.resolve(dependency)
      return true
    } catch {
      return false
    }
  }
  const install = !installed()
  say(install ? 'Run expo install ' + dependency : 'Keep ' + dependency)
  say((existing ? 'Keep ' : 'Create ') + label)
  if (dryRun) return
  const publish = () => {
    if (realpathSync(app) !== dir) throw new Error('The source folder changed during installation.')
    if (check()) return
    const temporary = mkdtempSync(join(dir, '.' + key + '-'))
    try {
      const ready = join(temporary, 'binding')
      writeFileSync(ready, source, { flag: 'wx' })
      try {
        linkSync(ready, file)
      } catch (error) {
        // Some removable drives allow file creation but do not support hard links.
        if (!['ENOTSUP', 'EOPNOTSUPP', 'EPERM', 'ENOSYS', 'EXDEV'].includes(error.code)) throw error
        copyFileSync(ready, file, constants.COPYFILE_EXCL)
      }
    } finally {
      rmSync(temporary, { recursive: true, force: true })
    }
  }
  if (install) {
    const expo = dirname(local.resolve('expo/package.json'))
    try {
      execFileSync(process.execPath, [join(expo, 'bin/cli'), 'install', dependency], { cwd: root, stdio: 'inherit' })
      if (!installed(true)) throw new Error('Expo did not install ' + dependency + '. Check the installation and try again.')
    } catch (error) {
      if (existing) publish()
      throw error
    }
  }
  publish()
  say('Ready to use ' + contract.bindings.map(binding => binding.as).join(' and ') + ' in ' + name + '.')
}
