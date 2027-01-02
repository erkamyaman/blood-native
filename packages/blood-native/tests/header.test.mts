import './hooks.mts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { DomFabric } = await import('../web/dom.ts')

test('a screen keeps one level one heading when its title grows or shrinks', (t) => {
  class Element {
    children: Element[] = []
    style = {}
    textContent = ''
    attrs = new Map<string, string>()
    setAttribute(name: string, value: string) { this.attrs.set(name, value) }
    removeAttribute(name: string) { this.attrs.delete(name) }
    replaceChildren(...children: Element[]) { this.children = children }
    insertBefore(child: Element) { this.children.push(child) }
    get firstElementChild() { return this.children[0] }
    addEventListener() {}
  }
  const previous = { document: globalThis.document, addEventListener: globalThis.addEventListener }
  t.after(() => { Object.assign(globalThis, previous) })
  Object.assign(globalThis, { document: { createElement: () => new Element() }, addEventListener: () => {} })
  const root = new Element()
  const dom = new DomFabric(root as unknown as HTMLElement, { top: 0, bottom: 0 })
  let header = dom.createNode(2, 'RNSScreenStackHeaderConfig', 1, { title: 'People' }, {})
  for (const largeTitle of [true, false]) {
    header = dom.cloneNodeWithNewProps(header, { largeTitle })
    dom.completeRoot(1, [header])
    const titles = root.firstElementChild.children.filter((child) => child.textContent === 'People' && child.attrs.get('aria-hidden') !== 'true')
    assert.equal(titles.length, 1)
    assert.equal(titles[0].attrs.get('role'), 'heading')
    assert.equal(titles[0].attrs.get('aria-level'), '1')
  }
})

test('a header applies its userInterfaceStyle as colorScheme on the web', (t) => {
  class Element {
    children: Element[] = []
    style: Record<string, string> = {}
    textContent = ''
    attrs = new Map<string, string>()
    setAttribute(name: string, value: string) { this.attrs.set(name, value) }
    removeAttribute(name: string) { this.attrs.delete(name) }
    replaceChildren(...children: Element[]) { this.children = children }
    insertBefore(child: Element) { this.children.push(child) }
    get firstElementChild() { return this.children[0] }
    addEventListener() {}
  }
  const previous = { document: globalThis.document, addEventListener: globalThis.addEventListener }
  t.after(() => { Object.assign(globalThis, previous) })
  Object.assign(globalThis, { document: { createElement: () => new Element() }, addEventListener: () => {} })
  const root = new Element()
  const dom = new DomFabric(root as unknown as HTMLElement, { top: 0, bottom: 0 })
  let header = dom.createNode(2, 'RNSScreenStackHeaderConfig', 1, { title: 'Explore', largeTitle: true, backgroundColor: 0, userInterfaceStyle: 'dark' }, {})
  dom.completeRoot(1, [header])
  assert.equal(root.firstElementChild.style.colorScheme, 'dark')
  assert.match(root.firstElementChild.style.cssText, /^height:calc\(var\(--inset-top\) \* 1px \+ 44px\);padding-top:calc\(var\(--inset-top\) /)
  assert.equal(root.firstElementChild.style.background, undefined)
  header = dom.cloneNodeWithNewProps(header, { userInterfaceStyle: 'light' })
  dom.completeRoot(1, [header])
  assert.equal(root.firstElementChild.style.colorScheme, 'light')
  header = dom.cloneNodeWithNewProps(header, { userInterfaceStyle: 'unspecified' })
  dom.completeRoot(1, [header])
  assert.equal(root.firstElementChild.style.colorScheme, '')
})
