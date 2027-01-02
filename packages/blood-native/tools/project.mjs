import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TESTED_BLOOD } from './toolchain.mjs'

const own = fileURLToPath(new URL('..', import.meta.url))

export const repository = join(own, '../..')
export const inRepository = existsSync(join(repository, 'packages/blood-native/package.json'))

export function libraryRoot() {
  return join(inRepository ? repository : own, 'blood/native')
}

function write(path, text) {
  if (existsSync(path) && readFileSync(path, 'utf8') === text) return false
  writeFileSync(path, text)
  return true
}

export function bloodFiles(root, onLink = () => {}) {
  const out = []
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
    const path = join(root, entry.name)
    if (entry.isSymbolicLink()) onLink()
    if (entry.isDirectory()) out.push(...bloodFiles(path, onLink))
    else if (entry.name.endsWith('.blood')) out.push(path)
  }
  return out.sort()
}

const PICTURES = /\.(png|jpe?g|webp|gif)$/i
const SHARPER = /@\dx(?=\.)/
const CONFIGS = ['app.json', 'app.config.js', 'app.config.cjs', 'app.config.mjs', 'app.config.ts']

function pictures(project) {
  const root = join(project.root, 'assets')
  if (!statSync(root, { throwIfNoEntry: false })) return []
  const configs = CONFIGS.map((name) => join(project.root, name)).filter((path) => existsSync(path))
  const icons = configs.map((path) => readFileSync(path, 'utf8')).join('\n')
  const names = readdirSync(root, { recursive: true })
  const base = realpathSync(root)
  return names
    .filter((name) => sep === '\\' || !name.includes('\\'))
    .map((name) => name.split('\\').join('/'))
    .filter((name) => PICTURES.test(name) && !icons.includes(`assets/${name}`))
    .filter((name) => {
      try {
        const file = realpathSync(join(base, name))
        const path = relative(base, file)
        return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path) && statSync(file).isFile()
      } catch {
        return false
      }
    })
    .sort()
}

export function assetFiles(project) {
  return pictures(project).filter((name) => !SHARPER.test(name))
}

export function webAssetFiles(project) {
  const all = pictures(project)
  return all.filter((name) => all.includes(name.replace(SHARPER, '')))
}

export function openProject(root) {
  const file = join(root, 'package.json')
  const manifest = !existsSync(file) && existsSync(join(root, 'plasma.name')) ? {} : JSON.parse(readFileSync(file, 'utf8'))
  const options = { app: 'src', engine: 'auto', blood: TESTED_BLOOD, ...manifest['blood-native'] }
  if (process.env.BLOOD_ENGINE) options.engine = process.env.BLOOD_ENGINE
  if (!['auto', 'native', 'javascript', 'hidden-browser'].includes(options.engine)) {
    throw new Error(`"engine" must be auto, native, javascript or hidden-browser, and is ${JSON.stringify(options.engine)}.`)
  }
  if (!/^\d+\.\d+\.\d+$/.test(options.blood)) {
    throw new Error(`"blood" must be a version such as ${TESTED_BLOOD}, and is ${JSON.stringify(options.blood)}.`)
  }
  if (options.tabletPreview !== undefined && typeof options.tabletPreview !== 'boolean') {
    throw new Error(`"tabletPreview" must be true or false, and is ${JSON.stringify(options.tabletPreview)}.`)
  }
  const app = join(root, options.app)
  if (!existsSync(join(app, 'package.blood'))) throw new Error(`No package.blood in ${relative(process.cwd(), app) || '.'}.`)
  return { root, app, options, work: join(root, '.blood-native') }
}

// Keep declarations outside literals. An interpolation can itself contain
// quoted strings, comments and nested blocks, so track its closing brace.
function declarationSource(text) {
  const stack = []
  let result = '', start = 0
  for (let i = 0; i < text.length; i++) {
    const end = stack.at(-1)
    if (end && end !== '}') {
      if (text[i] === '\\') i++
      else if (end !== "'" && text.startsWith('${', i)) {
        stack.push('}')
        i++
      } else if (text.startsWith(end, i)) {
        i += end.length - 1
        stack.pop()
        if (!stack.length) start = i + 1
      }
      continue
    }
    if (text.startsWith('//', i)) {
      if (!end) result += text.slice(start, i)
      const newline = text.indexOf('\n', i)
      if (newline < 0) return result
      i = newline
      if (!end) start = i
    } else if (text[i] === '"' || text[i] === "'") {
      if (!end) result += text.slice(start, i) + ' '
      const quote = text.startsWith('"""', i) ? '"""' : text[i]
      stack.push(quote)
      i += quote.length - 1
    } else if (end && text[i] === '{') stack.push('}')
    else if (end && text[i] === '}') stack.pop()
  }
  return stack.length ? result : result + text.slice(start)
}

export function syncProject(project) {
  const { root, app, work, options } = project
  mkdirSync(join(work, 'host'), { recursive: true })
  const from = libraryRoot()
  const to = join(work, 'native')
  mkdirSync(to, { recursive: true })
  const wanted = readdirSync(from).filter((name) => name.endsWith('.blood') && !name.endsWith('_tests.blood'))
  for (const name of readdirSync(to)) if (!wanted.includes(name)) rmSync(join(to, name), { recursive: true })
  for (const name of wanted) write(join(to, name), readFileSync(join(from, name), 'utf8'))
  write(
    join(root, 'workspace.blood'),
    `Workspace { members: ["${options.app}", ".blood-native/native", ".blood-native/host"], toolchain: "${options.blood}" }\n`,
  )
  const manifest = readFileSync(join(app, 'package.blood'), 'utf8')
  const name = /name:\s*"([^"]+)"/.exec(manifest)?.[1] ?? 'app'
  const starter = `Package {
    name: "${name}"
    deps: [Dep { name: "native", source: .Path { path: "../.blood-native/native" } }]
}`
  let cacheable = realpathSync(app) === join(realpathSync(root), options.app)
    && resolve(app, '../.blood-native/native') === to
    && manifest.trim().replaceAll('\r\n', '\n') === starter
  const sources = bloodFiles(app, () => { cacheable = false })
    .filter((path) => !path.endsWith('_tests.blood'))
    .map((path) => readFileSync(path, 'utf8'))
  const source = sources.map(declarationSource).filter(text => {
    const namespace = /^[ \t]*namespace\s+([\w.]+)/m.exec(text)?.[1]
    return !namespace || namespace === name
  }).join('\n')
  const state = /((?:@[^\n]*\n\s*)*)pub struct State\b/.exec(source)?.[1] ?? ''
  const keeps = /\bJson\b/.test(state) || new RegExp(`impl\\s+std\\.Json\\s+for\\s+(${name}\\.)?State\\b`).test(source)
  const starts = /^[ \t]*(?:@\w+(?:\([^\r\n)]*\))?[ \t]+)*pub\s+fn\s+init\s*\(\s*\)/m.test(source)
  const steps = new RegExp(String.raw`^[ \t]*(?:@\w+(?:\([^\r\n)]*\))?[ \t]+)*pub\s+fn\s+step\s*\(\s*mut\s+\w+\s*:\s*native\.Runtime\s*<\s*(?:${name}\.)?State\s*,\s*(?:${name}\.)?Msg\s*,?\s*>`, 'm').test(source)
  write(join(work, 'host/package.blood'), hostPackage(name, relative(join(work, 'host'), app).replaceAll(sep, '/')))
  const hash = sourceHash(project, hostSource(name, keeps, starts, steps, ''))
  write(join(work, 'host/host.blood'), hostSource(name, keeps, starts, steps, hash))
  write(join(work, '.gitignore'), '*\n')
  return { name, keeps, starts, steps, hash, cacheable }
}

function hostPackage(name, path) {
  return `Package {
    name: "bn_host"
    deps: [
        Dep { name: "native", source: .Path { path: "../native" } }
        Dep { name: "${name}", source: .Path { path: "${path}" } }
    ]
    ffi: Ffi { symbols: ["bn_hash", "bn_open", "bn_step", "bn_rest", "bn_save", "bn_load", "bn_close"] }
}
`
}

function hostSource(name, keeps, starts, steps, hash) {
  return `namespace bn_host

struct Box {
    app: native.Runtime<${name}.State, ${name}.Msg>
}

priv fn join(lo: u32, hi: u32) -> u64 { (hi.to_u64() << 32) | lo.to_u64() }

priv fn copy_words(words: Vec<u32>, mut out: [u8]) -> u32 {
    let size = words.len() * 4
    if size <= out.len {
        for i in 0..words.len() {
            let w = words[i]
            let at = i * 4
            out[at] = (w & 255).to_u8()
            out[at + 1] = (w >> 8 & 255).to_u8()
            out[at + 2] = (w >> 16 & 255).to_u8()
            out[at + 3] = (w >> 24).to_u8()
        }
    }
    size.to_u32()
}

@export("bn_hash")
pub fn hash(mut out: [u8]) -> u32 {
    let text = "${hash}"
    if text.len() > out.len { return 0 }
    for i in 0..text.len() { out[i] = text.byte(i) }
    text.len().to_u32()
}

@export("bn_open")
pub fn open(mut out: [u8]) -> u32 {
    let h = std.hot.box_new<Box>(Box { app: native.Runtime.new<${name}.State, ${name}.Msg>(${starts ? `${name}.init()` : `${name}.State {}`}) })
    for i in 0..8 { out[i] = (h >> (i * 8) & 255).to_u8() }
    1
}

@export("bn_step")
pub fn step(lo: u32, hi: u32, input: [u8], mut out: [u8]) -> u32 {
    let h = join(lo, hi)
    let .Some(b) = std.hot.try_box_take<Box>(h) else { return 0 }
    defer { std.hot.box_put<Box>(h, move b) }
    ${steps ? `b.app.out.words.clear()
    ${name}.step(mut b.app, input)` : `b.app.step(input, ${name}.draw, ${name}.on)`}
    copy_words(b.app.out.words, mut out) | 1
}

@export("bn_rest")
pub fn rest(lo: u32, hi: u32, mut out: [u8]) -> u32 {
    let h = join(lo, hi)
    let .Some(b) = std.hot.try_box_take<Box>(h) else { return 0 }
    defer { std.hot.box_put<Box>(h, move b) }
    copy_words(b.app.out.words, mut out) | 1
}

@export("bn_save")
pub fn save(lo: u32, hi: u32, mut out: [u8]) -> u32 {
    let h = join(lo, hi)
    let .Some(b) = std.hot.try_box_take<Box>(h) else { return 0 }
    defer { std.hot.box_put<Box>(h, move b) }
${keeps ? `    b.app.let_go(${name}.on)
    let spots = std.json.encode(b.app.spots())
    let state = std.json.encode(b.app.state)
    let text = "$spots\\n$state"
    if text.len() <= out.len {
        for i in 0..text.len() { out[i] = text.byte(i) }
    }
    text.len().to_u32()` : `    0`}
}

@export("bn_load")
pub fn load(lo: u32, hi: u32, input: [u8]) -> u32 {
    let h = join(lo, hi)
    let .Some(b) = std.hot.try_box_take<Box>(h) else { return 0 }
    defer { std.hot.box_put<Box>(h, move b) }
${keeps ? `    let text = std.bytes.to_str(input) catch { _ => return 0 }
    let end = text.find("\\n") catch { _ => text.len() }
    let from = if end < text.len() { end + 1 } else { 0 }
    let state = std.json.decode<${name}.State>(text[from..text.len()]) catch { _ => return 0 }
    b.app.load(move state)
    b.app.return_to(std.json.decode<Vec<native.Spot>>(text[0..end]) catch { _ => [] })
    1` : `    0`}
}

@export("bn_close")
pub fn close(lo: u32, hi: u32) -> u32 { if std.hot.try_box_drop<Box>(join(lo, hi)) { 1 } else { 0 } }
`
}

function sourceHash(project, host) {
  const hash = createHash('sha256')
  hash.update(JSON.stringify([project.options.blood, host]))
  for (const root of [project.app, join(project.work, 'native')]) {
    for (const path of bloodFiles(root)) {
      const data = readFileSync(path)
      hash.update(JSON.stringify([relative(project.root, path).replaceAll('\\', '/'), data.length])).update(data)
    }
  }
  return hash.digest('hex').slice(0, 16)
}

export function newest(root) {
  return Math.max(0, ...bloodFiles(root).map((path) => statSync(path).mtimeMs))
}
