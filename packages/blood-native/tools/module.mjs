import { closeSync, constants, fstatSync, openSync, readFileSync, statSync } from 'node:fs'
import { parseArgs } from 'node:util'

const scalar = new Set(['bool', 'i32', 'u32', 'f64', 'str'])
const reserved = new Set('fn let mut move enum struct const pub priv test namespace error if else while for in break continue match return catch fails provide impl type true false as is'.split(' '))

function fields(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a module or method object')
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new Error(`Unknown field: ${key}`)
  }
}

function identifier(value, kind) {
  if (typeof value !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(value) || ['constructor', 'prototype'].includes(value)) {
    throw new Error(`Invalid ${kind} name`)
  }
}

function checkType(type) {
  if (typeof type !== 'string' || !(scalar.has(type) || /^[A-Z][A-Za-z0-9_]*$/.test(type))) {
    throw new Error('Use bool, i32, u32, f64, str or a named Blood record')
  }
}

function method(module, entry, names) {
  fields(entry, ['as', 'method', 'event', 'args', 'returns'])
  const { as: name, args = [], returns: type } = entry
  if (typeof name !== 'string' || !/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/.test(name) || reserved.has(name)) {
    throw new Error('Give each binding a snake_case name in "as"')
  }
  if (('event' in entry) === ('method' in entry)) throw new Error('Choose exactly one method or event')
  const listen = 'event' in entry
  const target = listen ? entry.event : entry.method
  if (listen && typeof target === 'string') {
    for (const part of target.split('.')) identifier(part, 'event')
  } else identifier(target, 'native')
  if (!Array.isArray(args)) throw new Error('"args" must be an array of Blood types')
  args.forEach(checkType)
  const action = type === 'void' && !listen
  if (!action) checkType(type)
  const result = name.split('_').map((part) => part[0].toUpperCase() + part.slice(1)).join('') + 'Result'
  if (names.has(result)) throw new Error(`Duplicate binding type: ${result}`)
  names.add(result)
  const types = new Set([...args, type])
  let generic = 'Msg'
  for (let i = 1; types.has(generic); i++) generic = 'Msg' + i
  const params = args.map((arg, i) => `, arg${i}: ${arg}`).join('')
  const encoded = args.map((_, i) => '${std.json.encode(arg' + i + ')}').join(',')
  const value = type === 'str' ? 'reply.body.clone()' : `std.json.decode<${type}>(reply.body) catch { _ => return send(.Invalid) }`
  const success = action ? 'send(.Ok)' : `let value = ${value}
        send(.Ok(move value))`
  return `@derive(Eq)
pub enum ${result} { ${action ? 'Ok' : `Ok(${type})`}, Missing, Failed(str), Invalid }

pub fn ${name}<${generic}>(mut v: native.View<${generic}>, key: str${params}, send: |move ${result}| -> ${generic}) {
    v.${listen ? 'listen' : 'call'}(key, "${module}", "${target}", "[${encoded}]") { move reply =>
        if !reply.ok {
            if reply.status == 404 { return send(.Missing) }
            return send(.Failed(reply.body.clone()))
        }
        ${success}
    }
}`
}

export function generateModule(spec) {
  fields(spec, ['module', 'bindings', 'namespace'])
  identifier(spec.module, 'module')
  const namespace = spec.namespace ?? 'app'
  identifier(namespace, 'namespace')
  if (reserved.has(namespace)) throw new Error('Invalid namespace name')
  if (!Array.isArray(spec.bindings) || !spec.bindings.length) throw new Error('Provide at least one binding')
  const names = new Set()
  const body = spec.bindings.map((entry) => method(spec.module, entry, names))
  return `namespace ${namespace}\n\n${body.join('\n\n')}\n`
}

export function sameSource(written, generated) {
  return written.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n') === generated
}

export function printModule(args) {
  const { values, positionals } = parseArgs({
    args: args.length === 1 ? ['--', ...args] : args,
    allowPositionals: true,
    options: { check: { type: 'string' } },
  })
  if (positionals.length !== 1) throw new Error('Usage: blood-native module <contract.json> [--check <file.blood>]')
  if (values.check === '') throw new Error('--check requires a non-empty output path')
  const [contract] = positionals
  const generated = generateModule(JSON.parse(readFileSync(contract, 'utf8')))
  if (values.check === undefined) {
    process.stdout.write(generated)
    return
  }

  const output = values.check
  const source = statSync(contract, { bigint: true })
  let current
  let fd
  try {
    fd = openSync(output, constants.O_RDONLY | constants.O_NONBLOCK)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (fd !== undefined) {
    try {
      const target = fstatSync(fd, { bigint: true })
      if (!target.isFile()) throw new Error(`${output} is not a regular file`)
      if (source.dev === target.dev && source.ino === target.ino) {
        throw new Error('--check requires an output file separate from the contract')
      }
      current = readFileSync(fd)
    } finally {
      closeSync(fd)
    }
  }
  if (current && sameSource(current.toString(), generated)) return

  const windows = process.platform === 'win32'
  const quote = (path) => "'" + path.replaceAll("'", windows ? "''" : "'\\''") + "'"
  const into = windows ? '| Out-File -Encoding ascii -LiteralPath' : '>'
  const status = current ? 'stale.' : 'missing. Create any missing parent directories first.'
  throw new Error(`${output} is ${status} Regenerate with:\n  blood-native module -- ${quote(contract)} ${into} ${quote(output)}`)
}
