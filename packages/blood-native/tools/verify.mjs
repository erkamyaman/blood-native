import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { appTrap, regression, withTestProject } from './replay.mjs'
import { bloodEnvironment, findBlood } from './toolchain.mjs'

export function rules(input) {
  const { when, expect, depth = 4, limit = 256, waitMs = 0, taps = [], ...unknown } = input
  if (Object.keys(unknown).length) throw new Error('Unknown verify field ' + Object.keys(unknown)[0])
  if (!Array.isArray(taps) || taps.length > 64) throw new Error('Expected up to 64 tap paths')
  regression({ version: 1, steps: taps.map(path => ['tap', path]), require: when, expect })
  for (const [key, value, min, max] of [['depth', depth, 0, 64], ['limit', limit, 1, 4096], ['waitMs', waitMs, 0, 5000]]) {
    if (!Number.isInteger(value) || value < min || value > max) throw new Error('Invalid ' + key)
  }
  for (const text of [expect[1], when?.[1] ?? '']) {
    if (Buffer.byteLength(text) > 240) throw new Error('Expected at most 240 bytes of text')
  }
  return { when, expect, depth, limit, waitMs, taps }
}

function searchSource(name, starts, platform, { when, expect, depth, limit, waitMs, taps }, structureOnly, logPaths = false) {
  const [path, text, requirePath, requireText] = [...expect, ...(when ?? ['', ''])].map(x => JSON.stringify(x))
  return `namespace ${name}

priv fn bn_verify_draw(s: State, mut v: native.View<Msg>) {
    v.record_interactions()
    draw(s, mut v)
}

priv fn bn_verify_start() -> State { ${starts ? 'init()' : 'State {}'} }

test "bn verify paths" {
    let goal = native.TraceGoal { log_paths: ${logPaths}, structure_only: ${structureOnly}, path: ${path}, text: ${text}, require_path: ${requirePath}, require_text: ${requireText}, platform: .${platform} }
    let taps: Vec<str> = ${JSON.stringify(taps)}
    let _ = dbg(native.verify_paths<State, Msg>(bn_verify_start, bn_verify_draw, on, goal, ${depth}, ${limit}, ${waitMs}, taps))
}
`
}

function execute({ project, folder }, source, key) {
  writeFileSync(join(project.app, 'bn_verify_tests.blood'), source)
  const result = spawnSync(findBlood(), ['test', '--json', '--show-output', '-k', key], {
    cwd: folder, env: { ...bloodEnvironment(project.options.blood), BLOOD_NO_VERDICT_CACHE: '1' },
    timeout: 120000, encoding: 'utf8', maxBuffer: 4194304,
  })
  if (result.error) throw result.error
  const line = result.stdout.trim().split('\n').at(-1)
  if (!line.startsWith('{')) throw new Error('Blood failed to run verification. ' + result.stderr.slice(-500))
  const report = JSON.parse(line)
  const choice = report.choices?.[0]
  if (report.choices?.length !== 1 || report.executed !== 1 || choice.refusal || result.status !== report.exit_code) {
    throw new Error(choice?.refusal || 'Expected one executable verification test')
  }
  return choice.observation
}

export function verify(root, input, platform) {
  if (!['Ios', 'Android'].includes(platform)) throw new Error('Expected Ios or Android')
  const structureOnly = input === undefined
  const spec = rules(structureOnly ? { expect: ['/', ''] } : input)
  return withTestProject(root, context => {
    const { name, starts } = context
    regression({ version: 1, steps: [], expect: spec.expect }, name)
    const obs = execute(context, searchSource(name, starts, platform, spec, structureOnly), 'bn verify paths')
    if (obs.stop !== 'Complete') {
      const trap = appTrap(obs)
      if (!trap) throw new Error('Search failed. ' + obs.detail)
      const retry = execute(context, searchSource(name, starts, platform, spec, structureOnly, true), 'bn verify paths')
      const path = [...retry.stderr.matchAll(/testing\.blood:\d+: bn_path (\d+) (\d+) (.+)$/gm)].at(-1)
      if (!path || retry.stop !== obs.stop || appTrap(retry) !== trap) throw new Error('Search failed. ' + obs.detail)
      const trace = { version: 1, steps: JSON.parse(path[3]).steps, platform, structure: true }
      const test = regression(trace, name, starts)
      const rerun = execute(context, test, 'recorded mobile regression')
      if (rerun.stop !== obs.stop || appTrap(rerun) !== trap) throw new Error('Could not reproduce ' + trap)
      return { platform, checked: Number(path[1]) + 1, matched: Number(path[2]), depth: spec.depth, status: 'failed', trap, trace, test }
    }
    const lastLine = obs.stderr.trimEnd().split('\n').at(-1)
    const match = /^(?:src[\\/])?bn_verify_tests\.blood:\d+: (invalid|found|complete|limited|unreached) (\d+) (\d+)(?: (.+))?$/.exec(lastLine)
    if (!match) throw new Error('Missing verification report')
    const summary = { platform, checked: Number(match[2]), matched: Number(match[3]), depth: spec.depth }
    if (match[1] === 'unreached') return { ...summary, status: 'unreached', missingTaps: JSON.parse(match[4]) }
    if (match[1] !== 'found' && match[1] !== 'invalid') {
      const status = match[1] === 'limited' ? 'limited' : summary.matched ? 'passed' : 'unreached'
      return { ...summary, status }
    }
    const invalid = match[1] === 'invalid'
    const [raw, structureError] = invalid ? JSON.parse(match[4]) : [JSON.parse(match[4])]
    const trace = invalid ? { version: 1, steps: raw.steps, platform, structure: true } : raw
    const test = regression(trace, name, starts)
    const rerun = execute(context, test, 'recorded mobile regression')
    const point = /bn_verify_tests\.blood:(\d+)\)\n/.exec(rerun.detail)
    const last = test.split('\n').length - 2
    if (rerun.stop !== 'Failed' || !point || !(invalid ? [last] : [last - 1, last]).includes(Number(point[1]))) {
      throw new Error('The generated test did not reproduce the same expectation failure. ' + rerun.detail)
    }
    return { ...summary, status: 'failed', structureError, trace, test, detail: rerun.detail }
  })
}

export function runVerify(args) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    structure: { type: 'boolean' }, project: { type: 'string', default: '.' }, out: { type: 'string' }, platform: { type: 'string', default: 'both' },
  } })
  const platforms = { ios: ['Ios'], android: ['Android'], both: ['Ios', 'Android'] }
  if (positionals.length > 1 || (values.structure && positionals.length) || !Object.hasOwn(platforms, values.platform)) throw new Error('Usage: blood-native verify [rules.json | --structure] [--platform ios|android|both] [--out file]')
  const root = resolve(values.project)
  const input = values.structure ? undefined : JSON.parse(readFileSync(positionals[0] ?? join(root, 'verify.json'), 'utf8'))
  const results = platforms[values.platform].map(platform => verify(root, input, platform))
  const failures = results.filter(r => r.status === 'failed')
  let output
  if (failures.length) {
    output = values.out ?? join(root, 'src', 'verified_regression_tests.blood')
    const source = failures.map(({ test }, i) => i ? test.slice(test.indexOf('\n') + 1) : test).join('')
    try {
      writeFileSync(output, source, { flag: 'wx' })
    } catch (error) {
      if (error.code !== 'EEXIST' || readFileSync(output, 'utf8') !== source) throw error
    }
  }
  console.log(JSON.stringify({ results, output }, null, 2))
  process.exitCode = failures.length ? 1 : results.some(r => r.status !== 'passed') ? 2 : 0
}
