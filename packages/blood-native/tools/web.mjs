import { copyFileSync, cpSync, mkdirSync, readFileSync, watch, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BloodError, buildWasm } from './compile.mjs'
import { appIdentity, assetFiles, inRepository, syncProject } from './project.mjs'

const own = fileURLToPath(new URL('..', import.meta.url))
const packed = join(own, 'web/runtime.js')

export function bundleRuntime() {
  const { buildSync } = createRequire(import.meta.url)('esbuild')
  const { outputFiles } = buildSync({ entryPoints: [join(own, 'web/index.ts')], bundle: true, write: false, format: 'iife', target: 'es2022' })
  return outputFiles[0].text
}

const runtime = () => (inRepository ? bundleRuntime() : readFileSync(packed, 'utf8'))

function page(project, mode) {
  const { name, icon } = appIdentity(project)
  const link = icon ? `<link rel="icon" href="${encodeURI(icon).replace(/"/g, '%22')}">` : ''
  return readFileSync(join(own, 'web/page.html'), 'utf8')
    .replace('%MODE%', ` ${mode}`)
    .replace('%TITLE%', name.replace(/[<>&]/g, ''))
    .replace('%ICON%', link)
}

export async function exportWeb(project, out) {
  const { hash } = syncProject(project)
  mkdirSync(out, { recursive: true })
  copyFileSync(await buildWasm(project), join(out, 'app.wasm'))
  writeFileSync(join(out, 'runtime.js'), runtime())
  writeFileSync(join(out, 'index.html'), page(project, `data-version="${hash}"`))
  for (const name of assetFiles(project)) cpSync(join(project.root, 'assets', name), join(out, 'assets', name))
  const { icon } = appIdentity(project)
  if (icon) {
    mkdirSync(join(out, dirname(icon)), { recursive: true })
    copyFileSync(join(project.root, icon), join(out, icon))
  }
}

export async function serveWeb(project, port, say) {
  const listeners = new Set()
  let problem = null
  let building = null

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
    const path = new URL(request.url, 'http://localhost').pathname
    const send = (type, body, status = 200) => {
      response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' })
      response.end(body)
    }
    if (path === '/') return send('text/html; charset=utf-8', page(project, 'data-live'))
    if (path === '/runtime.js') return send('text/javascript', runtime())
    if (path === '/app.wasm') {
      await building
      return problem ? send('text/plain; charset=utf-8', problem, 500) : send('application/wasm', readFileSync(join(project.work, 'app.wasm')))
    }
    const { icon } = appIdentity(project)
    if (icon && decodeURIComponent(path) === `/${icon}`) {
      const kind = icon.split('.').pop().toLowerCase().replace('jpg', 'jpeg')
      return send(`image/${kind}`, readFileSync(join(project.root, icon)))
    }
    if (path.startsWith('/assets/')) {
      const name = decodeURIComponent(path.slice(8))
      if (assetFiles(project).includes(name)) {
        const kind = name.split('.').pop().toLowerCase().replace('jpg', 'jpeg')
        return send(`image/${kind}`, readFileSync(join(project.root, 'assets', name)))
      }
    }
    if (path === '/events') {
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
      response.write(': open\n\n')
      listeners.add(response)
      request.on('close', () => listeners.delete(response))
      return
    }
    send('text/plain', 'Not found', 404)
  })
  await listen(server, port)
  building = build()

  let timer
  watch(project.app, { recursive: true }, (_, name) => {
    if (!name?.endsWith('.blood')) return
    clearTimeout(timer)
    timer = setTimeout(() => (building = building.then(build)), 40)
  })
  return server
}

function listen(server, port) {
  return new Promise((done, fail) => {
    server.once('error', (error) => {
      fail(error.code === 'EADDRINUSE' ? new Error(`Port ${port} is in use. Try --port ${port + 1}.`) : error)
    })
    server.listen(port, '127.0.0.1', done)
  })
}
