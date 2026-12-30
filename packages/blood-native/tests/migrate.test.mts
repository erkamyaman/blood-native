import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { repository } from '../tools/project.mjs'

test('migrations scope compiler rewrites to the configured source directory', { skip: process.platform === 'win32' }, t => {
  const root = mkdtempSync(join(tmpdir(), 'migration app '))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const blood = join(root, 'compiler')
  writeFileSync(blood, `#!/bin/sh
if [ "$1" = "--version" ]; then echo "blood 0.0.24"; exit 0; fi
printf '%s\\n' "$BLOOD_TOOLCHAIN" "$@"
`, { mode: 0o755 })
  const run = (...args: string[]) => spawnSync(process.execPath,
    [join(repository, 'packages/blood-native/bin/blood-native.mjs'), 'migrate', '--project', root, ...args],
    { env: { ...process.env, BLOOD: blood }, encoding: 'utf8' })
  const versions = ['--from', '0.0.23', '--to', '0.0.24']
  mkdirSync(join(root, 'my screens'))
  writeFileSync(join(root, 'my screens/package.blood'), '')
  writeFileSync(join(root, 'package.json'), JSON.stringify({ 'blood-native': { app: 'my screens' } }))
  assert.match(run(...versions).stderr, /sync/)
  writeFileSync(join(root, 'workspace.blood'), '')
  const result = run(...versions)
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(result.stdout.trim().split('\n'), ['local', 'rewrite', ...versions, '--in', 'my screens'])
  assert.match(run('--pass', 'namespace-semicolon', '--apply').stdout, /my screens\n--apply\n/)
  assert.match(run('--from', '0.0.23', '--to', '0.0.27').stderr, /compiler/)
  assert.equal(run(...versions, '--pass', 'extra').status, 1)
  assert.equal(run('--apply').status, 1)
  writeFileSync(join(root, 'package.blood'), '')
  writeFileSync(join(root, 'package.json'), JSON.stringify({ 'blood-native': { app: '.' } }))
  assert.equal(run(...versions, '--apply').status, 1)
})
