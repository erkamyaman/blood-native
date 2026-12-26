import { execFileSync } from 'node:child_process'
import { constants, copyFileSync, linkSync, lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join, relative, sep } from 'node:path'
import { generateModule } from './module.mjs'
import { openProject } from './project.mjs'

export function addBattery(folder, dryRun, say) {
  const root = realpathSync(folder)
  const { app } = openProject(root)
  const dir = realpathSync(app)
  const path = relative(root, dir)
  if (path === '..' || path.startsWith('..' + sep) || isAbsolute(path)) throw new Error('The source folder must be inside the app.')
  const name = /name:\s*"([^"]+)"/.exec(readFileSync(join(dir, 'package.blood'), 'utf8'))?.[1] ?? 'app'
  const contract = JSON.parse(readFileSync(new URL('./recipes/battery.json', import.meta.url), 'utf8'))
  const source = generateModule({ ...contract, namespace: name }) + '\n@derive(Eq, std.Json)\npub struct BatteryReading { pub batteryLevel: f64 }\n'
  const file = join(dir, 'battery.blood')
  const label = relative(root, file)
  const check = () => {
    const existing = lstatSync(file, { throwIfNoEntry: false })
    if (existing && (!existing.isFile() || readFileSync(file, 'utf8') !== source)) {
      throw new Error('Keeping ' + label + '. Move it aside before adding battery.')
    }
    return existing
  }
  const existing = check()

  const manifest = join(root, 'package.json')
  const local = createRequire(manifest)
  const installed = (fresh = false) => {
    if (!JSON.parse(readFileSync(manifest, 'utf8')).dependencies?.['expo-battery']) return false
    try {
      if (fresh) {
        // Node caches missing manifests. Resolve again outside the installer process.
        execFileSync(process.execPath, ['-e', "require.resolve('expo-battery')"], { cwd: root, stdio: 'ignore' })
      } else local.resolve('expo-battery')
      return true
    } catch {
      return false
    }
  }
  const install = !installed()
  say(install ? 'Run expo install expo-battery' : 'Keep expo-battery')
  say((existing ? 'Keep ' : 'Create ') + label)
  if (dryRun) return
  const publish = () => {
    if (realpathSync(app) !== dir) throw new Error('The source folder changed during installation.')
    if (check()) return
    const temporary = mkdtempSync(join(dir, '.battery-'))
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
      execFileSync(process.execPath, [join(expo, 'bin/cli'), 'install', 'expo-battery'], { cwd: root, stdio: 'inherit' })
      if (!installed(true)) throw new Error('Expo did not install expo-battery. Check the installation and try again.')
    } catch (error) {
      if (existing) publish()
      throw error
    }
  }
  publish()
  say('Ready to use battery_level and battery_changes in ' + name + '.')
}
