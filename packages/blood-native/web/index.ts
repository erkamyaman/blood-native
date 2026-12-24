import { CompiledEngine, type CompiledApp } from '../src/engine'
import { Host } from '../src/host'
import { Browser } from './browser'
import { DomFabric } from './dom'

const root = document.getElementById('app')!
const read = (name: string): number => Number(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0
const version = document.documentElement.dataset.version
const shape = { top: read('--inset-top'), bottom: read('--inset-bottom') }

;(globalThis as any).nativeFabricUIManager = new DomFabric(root, shape)

let host: Host | null = null
let engine: CompiledEngine | null = null

function fail(error: Error): void {
  console.error(error)
  problem('Your app stopped', error.message)
}

function problem(title: string, message: string): void {
  const box = document.getElementById('problem')!
  box.hidden = false
  box.querySelector('b')!.textContent = title
  box.querySelector('pre')!.textContent = message
}

async function start(): Promise<void> {
  const response = await fetch(`app.wasm?${version ?? Date.now()}`)
  if (!response.ok) return problem('Your Blood code does not compile', await response.text())
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), { env: {} })
  let state: string | null = null
  try {
    state = engine?.save() ?? null
  } catch {}
  host?.stop()
  document.getElementById('problem')!.hidden = true
  engine = new CompiledEngine(instance.exports as unknown as CompiledApp, 'wasm')
  if (state !== null) engine.load(state)
  host = new Host(1, engine, new Browser(root, shape.top, shape.bottom), fail)
  host.start()
}

Object.assign(globalThis, {
  bloodNative: {
    get stats() {
      return host?.stats
    },
    theme(name: string) {
      document.documentElement.dataset.theme = name
      dispatchEvent(new Event('blood-native:theme'))
    },
  },
})

start().catch(fail)

if (document.documentElement.dataset.live !== undefined) {
  const events = new EventSource('events')
  events.onmessage = () => void start().catch(fail)
}
