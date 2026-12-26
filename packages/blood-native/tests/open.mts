import './hooks.mts'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildScript, errorModule } from '../tools/compile.mjs'
import { openProject, repository, syncProject } from '../tools/project.mjs'
import { FakeFabric, type FakeNode, type Match } from './fake-native.mts'
import { fake } from './react-native.mts'

export { fake }
export const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

type Fault = ((path: string, change: string) => boolean) | null

export const files = new Map<string, string>()
export const fileFaults: { read: ((path: string) => boolean) | null; write: Fault; move: Fault } = { read: null, write: null, move: null }

const packages: Record<string, unknown> = {
  'expo-file-system': {
    Paths: { document: 'documents' },
    File: class File {
      path: string
      constructor(...parts: string[]) {
        this.path = parts.join('/')
      }
      get exists() {
        return files.has(this.path)
      }
      textSync() {
        if (fileFaults.read?.(this.path)) throw new Error('Temporary read failure')
        return files.get(this.path)
      }
      async write(text: string) {
        await null
        this.writeSync(text)
      }
      writeSync(text: string) {
        if (fileFaults.write?.(this.path, text)) {
          files.set(this.path, text.slice(0, 5))
          throw new Error('Interrupted write')
        }
        files.set(this.path, text)
      }
      moveSync(destination: File, { overwrite = false } = {}) {
        if (!this.exists) throw new Error('Missing file')
        if (destination.exists && !overwrite) throw new Error('Destination exists')
        if (overwrite) files.delete(destination.path)
        if (fileFaults.move?.(this.path, destination.path)) throw new Error('Interrupted move')
        files.set(destination.path, files.get(this.path)!)
        files.delete(this.path)
        this.path = destination.path
      }
    },
  },
  'react-native-safe-area-context': { initialWindowMetrics: { insets: { top: 59, right: 0, bottom: 34, left: 0 } } },
}

const fabric = new FakeFabric()
const { run, stats } = await prepare()

async function prepare() {
  Object.assign(globalThis, {
    __DEV__: true,
    require: (name: string) => packages[name],
    nativeFabricUIManager: fabric,
    requestAnimationFrame: (frame: () => void) => setTimeout(frame, 4),
  })
  return import('../src/index.ts')
}

function load(source: string) {
  const module = { exports: {} }
  new Function('require', 'module', 'exports', source)(() => ({ run }), module, module.exports)
}

export async function openExample(name: string, { os = 'ios' } = {}) {
  fake.os = os
  const project = openProject(resolve(repository, name))
  const { hash } = syncProject(project)
  await buildScript(project, { hash })
  const source = readFileSync(join(project.work, 'app.js'), 'utf8')
  load(source)
  fake.runnables.main({ rootTag: 1 })

  const holds = (node: FakeNode, text: string) => {
    const own = node.children.filter((child) => child.view === 'Paragraph')
    return own.some((child) => said(child) === text) || node.props.accessibilityLabel === text
  }
  const app = {
    fabric,
    source,
    stats,
    reload: (next = source) => load(next),
    breakWith: (message: string) => load(errorModule(message)),
    texts: () => fabric.text(),
    says: (text: string) => fabric.text().includes(text),
    node: (match: Match) => fabric.find(match),
    async tap(text: string) {
      const node = fabric.find((each) => holds(each, text))
      if (!node) throw new Error(`Nothing to tap says ${JSON.stringify(text)}. On screen: ${fabric.text().join(' | ')}`)
      fabric.touch(node, 'topTouchStart')
      fabric.touch(node, 'topTouchEnd')
      await wait(20)
    },
    async type(text: string) {
      const field = fabric.find((each) => /TextInput$/.test(each.view))!
      fabric.send(field, 'topChange', { text, eventCount: 1 })
      await wait(5)
    },
    async until(check: () => unknown, ms = 3000) {
      const end = Date.now() + ms
      while (!check()) {
        if (Date.now() > end) throw new Error(`Waited ${ms} ms. On screen: ${fabric.text().join(' | ')}`)
        await wait(10)
      }
    },
  }
  return app
}

function said(node: FakeNode): string {
  if (node.view === 'RawText') return node.props.text
  return node.children.map(said).join('')
}

export const here = fileURLToPath(new URL('.', import.meta.url))
