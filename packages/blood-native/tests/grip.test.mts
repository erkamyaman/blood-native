import './hooks.mts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { DomFabric } = await import('../web/dom.ts')

class FakeElement extends EventTarget {
  children: FakeElement[] = []
  parentElement: FakeElement | null = null
  style = {}
  classList = { toggle() {} }
  insertBefore(child: FakeElement) {
    child.parentElement = this
    this.children.push(child)
  }
  removeAttribute() {}
}

test('a touch moves the page in the browser until a grip holds it', (t) => {
  const before = { document: globalThis.document, addEventListener: globalThis.addEventListener }
  t.after(() => Object.assign(globalThis, before))
  Object.assign(globalThis, { document: { createElement: () => new FakeElement() }, addEventListener: () => {} })
  const root = new FakeElement()
  const dom = new DomFabric(root as any, { top: 0, bottom: 0 })
  const page = dom.createNode(2, 'ScrollView', 1, {}, {})
  const moves = (props: object) => {
    dom.completeRoot(1, [dom.cloneNodeWithNewProps(page, props)])
    return root.children[0].dispatchEvent(new Event('touchmove', { cancelable: true }))
  }
  assert.equal(moves({}), true)
  assert.equal(moves({ scrollEnabled: false }), false)
  assert.equal(moves({ scrollEnabled: null }), true)
})
