import './hooks.mts'
import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'

const { DomFabric } = await import('../web/dom.ts')

class FakeText {
  nodeType = 3
  data: string
  constructor(data: string) {
    this.data = data
  }
  get textContent() {
    return this.data
  }
}

class FakeElement {
  nodeType = 1
  tagName: string
  style: Record<string, string> = {}
  attrs = new Map<string, string>()
  children: FakeElement[] = []
  childNodes: (FakeElement | FakeText)[] = []
  parentElement: FakeElement | null = null
  isConnected = false
  offsetWidth = 393
  offsetHeight = 852
  className = ''
  inert = false
  tabIndex = -1
  dataset: Record<string, string> = {}
  texts: string[] = []
  constructor(tagName: string) {
    this.tagName = tagName
  }
  get firstChild() {
    return this.childNodes[0] ?? null
  }
  get firstElementChild(): FakeElement | null {
    return this.children[0] ?? null
  }
  get nextElementSibling(): FakeElement | null {
    if (!this.parentElement) return null
    const at = this.parentElement.children.indexOf(this)
    return this.parentElement.children[at + 1] ?? null
  }
  set textContent(value: string) {
    this.childNodes = value ? [new FakeText(value)] : []
    this.children = []
  }
  get textContent(): string {
    return this.childNodes.map((child) => child instanceof FakeText ? child.data : child.textContent).join('')
  }
  setAttribute(name: string, value: string) {
    this.attrs.set(name, value)
  }
  removeAttribute(name: string) {
    this.attrs.delete(name)
  }
  addEventListener() {}
  remove() {
    if (!this.parentElement) return
    const at = this.parentElement.children.indexOf(this)
    if (at >= 0) this.parentElement.children.splice(at, 1)
    this.parentElement = null
    this.isConnected = false
  }
  appendChild(child: FakeElement) {
    return this.insertBefore(child, null)
  }
  insertBefore(child: FakeElement, before: FakeElement | null) {
    child.remove()
    child.parentElement = this
    child.isConnected = true
    this.childNodes.push(child)
    if (!before) this.children.push(child)
    else this.children.splice(this.children.indexOf(before), 0, child)
    return child
  }
  querySelectorAll(): FakeElement[] {
    return this.children.flatMap((child) => [child, ...child.querySelectorAll()])
  }
  getBoundingClientRect() {
    const width = this.offsetWidth * currentZoom
    const height = this.offsetHeight * currentZoom
    return { x: 0, y: 0, top: 0, left: 0, right: width, bottom: height, width, height }
  }
}

let currentZoom = 1

function page(t: TestContext) {
  const scope = globalThis as unknown as Record<string, unknown>
  const names = ['document', 'addEventListener', 'dispatchEvent'] as const
  const before = names.map((name) => scope[name])
  const events = new EventTarget()
  const root = new FakeElement('div')
  let scale = 1
  let boxWidth = 100
  currentZoom = 1
  const attached = (node: FakeText | null) => {
    for (let at = root.children[0]; at; ) {
      const stack: FakeElement[] = [at]
      while (stack.length) {
        const cur = stack.pop()!
        if (node && cur.childNodes.includes(node)) return cur.isConnected
        stack.push(...cur.children)
      }
      break
    }
    return false
  }
  Object.assign(scope, {
    document: {
      createElement: (tag: string) => new FakeElement(tag),
      createRange: () => {
        let start: FakeText | null = null
        let offset = 0
        return {
          setStart(node: FakeText, at: number) {
            start = node
            offset = at
          },
          setEnd() {},
          getBoundingClientRect() {
            if (!attached(start)) return { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 }
            const perLine = Math.max(1, Math.floor(boxWidth / (10 * scale)))
            const line = Math.floor(offset / perLine)
            const column = offset % perLine
            const width = 10 * scale * currentZoom
            const height = 18 * scale * currentZoom
            return { left: column * width, right: column * width + width, top: line * height, bottom: line * height + height, width, height, x: column * width, y: line * height }
          },
          get start() {
            return start
          },
        }
      },
    },
    addEventListener: (type: string, run: () => void) => events.addEventListener(type, run),
    dispatchEvent: (event: Event) => events.dispatchEvent(event),
  })
  t.after(() => {
    currentZoom = 1
    names.forEach((name, at) => { scope[name] = before[at] })
  })
  const dom = new DomFabric(root as unknown as HTMLElement, { top: 0, bottom: 0 })
  const sent: unknown[][] = []
  dom.registerEventHandler((handle, type, event) => { if (type === 'topTextLayout') sent.push([handle, type, event]) })
  return {
    dom,
    root,
    sent,
    setScale: (next: number) => { scale = next },
    setWidth: (next: number) => { boxWidth = next },
    setZoom: (next: number) => { currentZoom = next },
  }
}

test('the browser reports paragraph lines when attached, once per layout, and stops when detached', (t) => {
  const { dom, root, sent, setScale } = page(t)
  const handle = {}
  const raw = dom.createNode(4, 'RawText', 1, { text: 'one two three four' }, {})
  let paragraph = dom.createNode(2, 'Paragraph', 1, { onTextLayout: true, numberOfLines: 2 }, handle)
  dom.appendChild(paragraph, raw)
  dom.completeRoot(1, [paragraph])
  const first = sent.at(-1) as [unknown, string, { lines: { text: string; width: number }[] }]
  assert.equal(first[0], handle)
  assert.equal(first[1], 'topTextLayout')
  assert.equal(first[2].lines.length, 2)
  assert.equal(first[2].lines[0].text, 'one two th')
  assert.equal(first[2].lines[0].width, 100)
  assert.equal(sent.length, 1)
  dom.completeRoot(1, [paragraph])
  assert.equal(sent.length, 1)
  setScale(2)
  globalThis.dispatchEvent(new Event('blood-native:text'))
  const doubled = sent.at(-1) as [unknown, string, { lines: { text: string; width: number }[] }]
  assert.equal(sent.length, 2)
  assert.equal(doubled[2].lines.length, 2)
  assert.equal(doubled[2].lines[0].text, 'one t')
  assert.equal(doubled[2].lines[0].width, 100)
  paragraph = dom.cloneNodeWithNewProps(paragraph, { onTextLayout: null })
  dom.completeRoot(1, [paragraph])
  setScale(1)
  globalThis.dispatchEvent(new Event('blood-native:text'))
  assert.equal(sent.length, 2)
  void root
})

test('the browser reports again after a listener comes back', (t) => {
  const { dom, sent } = page(t)
  const raw = dom.createNode(4, 'RawText', 1, { text: 'one two' }, {})
  let paragraph = dom.createNode(2, 'Paragraph', 1, { onTextLayout: true }, {})
  dom.appendChild(paragraph, raw)
  dom.completeRoot(1, [paragraph])
  assert.equal(sent.length, 1)
  paragraph = dom.cloneNodeWithNewProps(paragraph, { onTextLayout: null })
  dom.completeRoot(1, [paragraph])
  paragraph = dom.cloneNodeWithNewProps(paragraph, { onTextLayout: true })
  dom.completeRoot(1, [paragraph])
  assert.equal(sent.length, 2)
})

test('the browser remeasures reused paragraphs after width changes and normalizes preview zoom', (t) => {
  const { dom, sent, setWidth, setZoom } = page(t)
  const raw = dom.createNode(4, 'RawText', 1, { text: 'one two three four' }, {})
  const paragraph = dom.createNode(2, 'Paragraph', 1, { onTextLayout: true, numberOfLines: 2 }, {})
  const box = dom.createNode(1, 'View', 1, {}, {})
  dom.appendChild(paragraph, raw)
  dom.appendChild(box, paragraph)
  setZoom(0.5)
  dom.completeRoot(1, [box])
  const initial = sent.at(-1) as [unknown, string, { lines: { text: string; width: number; height: number }[] }]
  assert.equal(sent.length, 1)
  assert.equal(initial[2].lines[0].text, 'one two th')
  assert.equal(initial[2].lines[0].width, 100)
  assert.equal(initial[2].lines[0].height, 18)
  dom.completeRoot(1, [box])
  assert.equal(sent.length, 1)
  setWidth(50)
  dom.completeRoot(1, [box])
  const narrowed = sent.at(-1) as [unknown, string, { lines: { text: string; width: number }[] }]
  assert.equal(sent.length, 2)
  assert.equal(narrowed[2].lines[0].text, 'one t')
  assert.equal(narrowed[2].lines[0].width, 50)
  setWidth(80)
  globalThis.dispatchEvent(new Event('resize'))
  const resized = sent.at(-1) as [unknown, string, { lines: { text: string; width: number }[] }]
  assert.equal(sent.length, 3)
  assert.equal(resized[2].lines[0].text, 'one two ')
  assert.equal(resized[2].lines[0].width, 80)
})
