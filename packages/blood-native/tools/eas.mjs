import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { openProject } from './project.mjs'
import { bloodVersion, findBlood, TESTED_BLOOD } from './toolchain.mjs'

const hook = 'blood-native eas --worker'
const installer = 'https://raw.githubusercontent.com/anomalyco/blood/aca318dd3399d2e5fd63f1c4ac201eb34419c615/tools/install/install.sh'
const digest = '2e2c0e901fda87443130bc45e69678974c581a466e645b441b3dc0d0dfe44ab8'
const profiles = {
  build: {
    preview: {
      distribution: 'internal',
      env: { BLOOD_ENGINE: 'native' },
      ios: { simulator: true },
      android: { buildType: 'apk' },
    },
    production: { distribution: 'store', env: { BLOOD_ENGINE: 'native' }, android: { buildType: 'app-bundle' } },
  },
}

export function configureEas(root, apply, say) {
  const file = join(root, 'package.json')
  const config = join(root, 'eas.json')
  const manifest = lstatSync(file)
  if (!manifest.isFile()) throw new Error('Expected a regular package.json')
  const source = readFileSync(file, 'utf8')
  const pkg = JSON.parse(source)
  if (!pkg.dependencies?.expo || !pkg.dependencies['blood-native']) throw new Error('Expected Expo and blood-native dependencies')
  if (openProject(root).options.blood !== TESTED_BLOOD) throw new Error('These profiles require Blood ' + TESTED_BLOOD)
  if (pkg.scripts !== undefined && (!pkg.scripts || typeof pkg.scripts !== 'object' || Array.isArray(pkg.scripts))) {
    throw new Error('Expected package.json scripts to be an object')
  }
  const existing = pkg.scripts?.['eas-build-post-install']
  if (existing !== undefined && existing !== hook) throw new Error('Keeping existing eas-build-post-install. Chain the Blood hook manually.')
  const previous = lstatSync(config, { throwIfNoEntry: false })
  const json = JSON.stringify(profiles, null, 2) + '\n'
  if (previous && (!previous.isFile() || readFileSync(config, 'utf8') !== json)) throw new Error('Keeping existing eas.json. Merge the profiles manually.')
  if (previous && existing) return say('EAS profiles and hook already installed.')
  say((previous ? 'Keep' : 'Create') + ' eas.json with preview and production profiles')
  say((existing ? 'Keep' : 'Add') + ' eas-build-post-install = ' + hook)
  if (!apply) return say('Preview only. Run blood-native eas --apply to write the files.')
  const tmp = mkdtempSync(join(root, '.eas-'))
  const next = join(tmp, 'package.json')
  try {
    if (!existing) {
      pkg.scripts = { ...pkg.scripts, 'eas-build-post-install': hook }
      writeFileSync(next, JSON.stringify(pkg, null, 2) + '\n', { mode: manifest.mode })
    }
    if (!previous) writeFileSync(config, json, { flag: 'wx' })
    try {
      if (!existing) renameSync(next, file)
    } catch (error) {
      if (!previous) rmSync(config)
      throw error
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

export function setupWorker() {
  if (process.env.EAS_BUILD !== 'true' || !['android', 'ios'].includes(process.env.EAS_BUILD_PLATFORM)) {
    throw new Error('The worker hook runs only inside an EAS mobile build.')
  }
  let binary
  try {
    binary = findBlood()
  } catch {
    const script = execFileSync('curl', ['-fsSL', '--retry', '3', '--max-time', '60', installer])
    if (createHash('sha256').update(script).digest('hex') !== digest) throw new Error('Unexpected Blood installer checksum')
    execFileSync('sh', ['-s', '--', '--version', TESTED_BLOOD], { input: script, stdio: ['pipe', 'inherit', 'inherit'] })
    binary = findBlood()
  }
  const version = bloodVersion(binary)
  if (!version.startsWith('blood ' + TESTED_BLOOD + ' ')) throw new Error('Expected Blood ' + TESTED_BLOOD + ', got ' + version)
  console.log(version)
}
