import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { findBlood, TESTED_BLOOD } from '../packages/blood-native/tools/toolchain.mjs'
import { repository } from '../packages/blood-native/tools/project.mjs'

const lint = process.argv[2] === '--lint'
const { status } = spawnSync(findBlood(), [lint ? 'lint' : 'test', ...process.argv.slice(lint ? 3 : 2)], {
  cwd: join(repository, 'blood'),
  env: { BLOOD_TOOLCHAIN: TESTED_BLOOD, ...process.env },
  stdio: 'inherit',
})
process.exitCode = status ?? 1
