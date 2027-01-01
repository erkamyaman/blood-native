import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, realpathSync, statSync, watch, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, isAbsolute, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BloodError, buildWasm } from './compile.mjs'
import { inRepository, syncProject, webAssetFiles } from './project.mjs'
import { watchFolder } from './watch.mjs'

const own = fileURLToPath(new URL('..', import.meta.url))
const packed = join(own, 'web/runtime.js')

export function bundleRuntime() {
  const { buildSync } = createRequire(import.meta.url)('esbuild')
  const { outputFiles } = buildSync({ entryPoints: [join(own, 'web/index.ts')], bundle: true, write: false, format: 'esm', target: 'es2022' })
  return outputFiles[0].text
}

const runtime = () => (inRepository ? bundleRuntime() : readFileSync(packed, 'utf8'))

function describe(project) {
  const manifest = join(project.root, 'package.json')
  if (existsSync(manifest)) return JSON.parse(readFileSync(manifest, 'utf8'))
  return { name: readFileSync(join(project.root, 'plasma.name'), 'utf8').trim() }
}

function inside(root, target) {
  if (typeof target !== 'string' || isAbsolute(target)) return null
  try {
    const base = realpathSync(root)
    const file = realpathSync(join(base, target))
    const path = relative(base, file)
    if (path === '..' || path.startsWith('..' + sep) || isAbsolute(path) || !statSync(file).isFile()) return null
    return file
  } catch {
    return null
  }
}

export function entryFile(root, name) {
  if (name === 'blood-native/entry' || typeof name !== 'string' || !name || isAbsolute(name)) return null
  const entry = inside(root, name)
  if (entry || extname(name)) return entry
  return inside(root, name + '.js') ?? inside(root, join(name, 'index.js'))
}

function ownModules(project) {
  const file = entryFile(project.root, describe(project).main ?? 'index.js')
  return file ? readFileSync(file, 'utf8').replace(/(['"])blood-native(\/entry)?\1/g, "'./runtime.js'") : null
}

export function readConfig(project) {
  try {
    const config = JSON.parse(readFileSync(join(project.root, 'app.json'), 'utf8'))
    return config.expo ?? config
  } catch {
    return {}
  }
}

export function tabIcon(project) {
  try {
    const { icon } = readConfig(project)
    if (typeof icon !== 'string' || !/\.(png|jpe?g)$/i.test(icon)) return null
    const file = inside(project.root, icon)
    if (!file || !/\.(png|jpe?g)$/i.test(file)) return null
    return { file: `icon${extname(icon)}`, bytes: readFileSync(file) }
  } catch {
    return null
  }
}

const pictureType = (name) => `image/${extname(name).slice(1).toLowerCase().replace('jpg', 'jpeg')}`

const asHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;')

function page(project, mode, pictures = webAssetFiles(project)) {
  const { name } = readConfig(project)
  const title = typeof name === 'string' ? name : (describe(project).name ?? 'app')
  const icon = tabIcon(project)
  return readFileSync(join(own, 'web/page.html'), 'utf8')
    .replace('%MODE%', ` ${mode}${project.options.tabletPreview ? ' data-tablet' : ''}`)
    .replace('%ICON%', icon ? `\n<link rel="icon" href="${icon.file}">` : '')
    .replace('%MODULES%', ownModules(project) ? '<script type="module" src="index.js"></script>\n' : '')
    .replace('%PICTURES%', () => JSON.stringify(pictures).replace(/</g, '\\u003c'))
    .replace('%TITLE%', () => asHtml(title))
}

export async function exportWeb(project, out) {
  const { hash } = syncProject(project)
  mkdirSync(out, { recursive: true })
  copyFileSync(await buildWasm(project), join(out, 'app.wasm'))
  writeFileSync(join(out, 'runtime.js'), runtime())
  writeFileSync(join(out, 'index.html'), page(project, `data-version="${hash}"`))
  const modules = ownModules(project)
  if (modules) writeFileSync(join(out, 'index.js'), modules)
  const icon = tabIcon(project)
  if (icon) writeFileSync(join(out, icon.file), icon.bytes)
  for (const name of webAssetFiles(project)) cpSync(join(project.root, 'assets', name), join(out, 'assets', name))
}

export async function serveWeb(project, port, say) {
  const listeners = new Set()
  let problem = null
  let building = null
  let snapshot = { files: [], marks: [], version: Date.now() }
  const report = (error) => say(String(error?.stack ?? error))
  const scan = () => {
    try {
      const files = webAssetFiles(project)
      const marks = files.map((name) => {
        const stat = statSync(join(project.root, 'assets', name), { bigint: true, throwIfNoEntry: false })
        if (!stat) return name
        return `${name}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`
      })
      if (marks.length === snapshot.marks.length && marks.every((mark, at) => mark === snapshot.marks[at])) return
      snapshot = { files, marks, version: Math.max(snapshot.version + 1, Date.now()) }
      for (const listener of listeners) listener.write(pictureEvent(snapshot))
    } catch (error) {
      report(error)
    }
  }

  const build = async () => {
    const from = Date.now()
    try {
      syncProject(project)
      await buildWasm(project)
      problem = null
      say(`built in ${((Date.now() - from) / 1000).toFixed(1)} s`)
    } catch (error) {
      problem = error instanceof BloodError ? error.message : String(error?.stack ?? error)
      say(problem)
    }
    for (const listener of listeners) listener.write('data: changed\n\n')
  }

  const server = createServer(async (request, response) => {
    const send = (type, body, status = 200) => {
      response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' })
      response.end(body)
    }
    let path
    try {
      path = new URL(request.url ?? '/', 'http://localhost').pathname
    } catch {
      return send('text/plain', 'Bad request', 400)
    }
    if (path === '/') return send('text/html; charset=utf-8', page(project, `data-live data-picture-version="${snapshot.version}"`, snapshot.files))
    if (path === '/runtime.js') return send('text/javascript', runtime())
    if (path === '/index.js') return send('text/javascript', ownModules(project) ?? '')
    if (path === '/app.wasm') {
      await building
      return problem ? send('text/plain; charset=utf-8', problem, 500) : send('application/wasm', readFileSync(join(project.work, 'app.wasm')))
    }
    const icon = path.startsWith('/icon.') ? tabIcon(project) : null
    if (icon && path === `/${icon.file}`) return send(pictureType(path), icon.bytes)
    if (path.startsWith('/assets/')) {
      let name
      try {
        name = decodeURIComponent(path.slice(8))
      } catch {
        return send('text/plain', 'Bad request', 400)
      }
      try {
        if (webAssetFiles(project).includes(name)) {
          return send(pictureType(name), readFileSync(join(project.root, 'assets', name)))
        }
      } catch (error) {
        report(error)
        return send('text/plain', 'Picture is temporarily unavailable', 503)
      }
    }
    if (path === '/events') {
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
      response.write(': open\n\n')
      response.write(pictureEvent(snapshot))
      listeners.add(response)
      request.on('close', () => listeners.delete(response))
      return
    }
    send('text/plain', 'Not found', 404)
  })
  await listen(server, port)
  building = build()

  let timer
  const stopSources = watchFolder(project.app, (name) => {
    if (!name?.endsWith('.blood')) return
    clearTimeout(timer)
    timer = setTimeout(() => (building = building.then(build)), 40)
  }, report)
  const stopPictures = watchPictures(project, scan, report)
  scan()
  server.once('close', () => {
    stopSources()
    clearTimeout(timer)
    stopPictures()
  })
  return server
}

function pictureEvent({ files, version }) {
  return `event: pictures\ndata: ${JSON.stringify({ files, version })}\n\n`
}

function watchPictures(project, changed, report) {
  const assets = join(project.root, 'assets')
  let stop
  let timer
  let retry
  let closed = false
  const later = () => {
    if (closed) return
    clearTimeout(timer)
    timer = setTimeout(changed, 40)
  }
  const again = () => {
    clearTimeout(retry)
    if (!closed) retry = setTimeout(() => {
      follow()
      later()
    }, 500)
  }
  const follow = () => {
    clearTimeout(retry)
    stop?.()
    stop = undefined
    if (!existsSync(assets)) return
    try {
      const next = watchFolder(assets, later, (error) => {
        if (closed || stop !== next) return
        if (!['ENOENT', 'ENOTDIR'].includes(error.code)) report(error)
        stop()
        stop = undefined
        again()
        later()
      })
      stop = next
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR'].includes(error.code)) {
        report(error)
        again()
      }
    }
  }
  const root = watch(project.root, (_, name) => {
    if (name && name !== 'assets' && !/^app\.(json|config\.(js|cjs|mjs|ts))$/.test(name)) return
    if (!name || name === 'assets') follow()
    later()
  })
  root.on('error', report)
  follow()
  return () => {
    closed = true
    root.close()
    stop?.()
    clearTimeout(timer)
    clearTimeout(retry)
  }
}

function listen(server, port) {
  return new Promise((done, fail) => {
    server.once('error', (error) => {
      fail(error.code === 'EADDRINUSE' ? new Error(`Port ${port} is in use. Try --port ${port + 1}.`) : error)
    })
    server.listen(port, '127.0.0.1', done)
  })
}
