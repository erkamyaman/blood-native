import './hooks.mts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { Browser } = await import('../web/browser.ts')

test('each open question has its own name and only a nonempty message describes it', (t) => {
  class Element extends EventTarget {
    id = ''
    textContent = ''
    children: Element[] = []
    tag: string
    constructor(tag: string) {
      super()
      this.tag = tag
    }
    attrs = new Map<string, string>()
    setAttribute(name: string, value: string) { this.attrs.set(name, value) }
    append(...children: Element[]) { this.children.push(...children) }
    showModal() {}
  }
  const app = new Element('div')
  const previous = { document: globalThis.document, addEventListener: globalThis.addEventListener, matchMedia: globalThis.matchMedia }
  t.after(() => { Object.assign(globalThis, previous) })
  Object.assign(globalThis, {
    document: { createElement: (tag: string) => new Element(tag), getElementById: () => app },
    addEventListener: () => {},
    matchMedia: () => ({}),
  })
  const browser = new Browser(app as unknown as HTMLElement, 0, 0, [])
  const ask = (title: string, message: string) => browser.call('alert', 'ask', JSON.stringify([title, message, []]), (ok) => assert.ok(ok))
  ask('Remove?', 'This cannot be undone.')
  ask('Continue?', '')
  const [first, second] = app.children
  const read = (box: Element, attr: string) => app.children.flatMap((dialog) => dialog.children).find((child) => child.id === box.attrs.get(attr))?.textContent
  assert.equal(read(first, 'aria-labelledby'), 'Remove?')
  assert.equal(read(first, 'aria-describedby'), 'This cannot be undone.')
  assert.equal(read(second, 'aria-labelledby'), 'Continue?')
  assert.equal(second.attrs.has('aria-describedby'), false)
  assert.deepEqual(second.children.map((child) => child.tag), ['b', 'button', 'div'])
  for (const box of [first, second]) assert.equal(box.children.at(-1)?.attrs.get("aria-live"), "polite")
})
