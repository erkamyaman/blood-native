import './hooks.mts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { DomFabric } = await import('../web/dom.ts')

test('only the main mouse button presses a view in the browser', (t) => {
  const listeners = new Map<string, (event: unknown) => void>()
  const addEventListener = (type: string, run: (event: unknown) => void) => void listeners.set(type, run)
  const element = () => ({ style: {}, children: [], removeAttribute() {} })
  const root = {
    addEventListener,
    children: [] as ReturnType<typeof element>[],
    get firstElementChild() { return this.children[0] },
    insertBefore(child: ReturnType<typeof element>) { this.children = [child] },
    getBoundingClientRect: () => ({ x: 0, y: 0, width: 400 }),
    offsetWidth: 400,
  }
  const previous = { document: globalThis.document, addEventListener: globalThis.addEventListener }
  t.after(() => { Object.assign(globalThis, previous) })
  Object.assign(globalThis, { document: { createElement: element }, addEventListener })
  const dom = new DomFabric(root as unknown as HTMLElement, { top: 0, bottom: 0 })
  dom.completeRoot(1, [dom.createNode(2, 'View', 1, {}, {})])
  const sent: string[] = []
  dom.registerEventHandler((_, type) => void sent.push(type))
  const click = (button: number) => {
    sent.length = 0
    for (const type of ['pointerdown', 'pointermove', 'pointerup']) {
      listeners.get(type)!({ target: root.children[0], pointerId: 1, button: type === 'pointermove' ? -1 : button, clientX: 10, clientY: 10 })
    }
    return [...sent]
  }
  assert.deepEqual(click(2), [])
  assert.deepEqual(click(1), [])
  assert.deepEqual(click(0), ['topTouchStart', 'topTouchMove', 'topTouchEnd'])
})
