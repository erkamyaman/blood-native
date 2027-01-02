import './hooks.mts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test, type TestContext } from 'node:test'

const { DomFabric } = await import('../web/dom.ts')

class FakeElement {
  attributes = new Map<string, string>()
  children: FakeElement[] = []
  firstElementChild = null
  style = {
    values: new Map<string, string>(),
    setProperty(name: string, value: string) {
      if (value) this.values.set(name, value)
      else this.values.delete(name)
    },
  }
  listeners = new Map<string, (event?: any) => void>()
  text = ''
  selectionStart = 0
  selectionEnd = 0
  selectionDirection = 'none'
  set maxLength(value: number) {
    if (value < 0) throw new RangeError('maxLength is negative')
    this.setAttribute('maxlength', String(value))
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value)
  }
  removeAttribute(name: string) {
    this.attributes.delete(name)
  }
  insertBefore(child: FakeElement) {
    if (!this.children.includes(child)) this.children.push(child)
  }
  addEventListener(type: string, run: (event?: any) => void) {
    this.listeners.set(type, run)
  }
  get value() {
    return this.text
  }
  set value(text: string) {
    this.text = text
    this.setSelectionRange(text.length, text.length)
  }
  setSelectionRange(start: number, end: number, direction = 'none') {
    this.selectionEnd = Math.min(end, this.text.length)
    this.selectionStart = Math.min(start, this.selectionEnd)
    this.selectionDirection = direction
  }
  get selection() {
    return [this.text, this.selectionStart, this.selectionEnd]
  }
  enter(text: string, at: number) {
    this.value = text
    this.setSelectionRange(at, at)
    this.listeners.get('input')!()
  }
  compose(...texts: string[]) {
    this.listeners.get('compositionstart')?.()
    for (const text of texts) this.enter(text, text.length)
  }
  hear(type: string) {
    this.listeners.get(type)?.()
    return this.selection
  }
}

const preview = (t: TestContext) => {
  const page = { document: { createElement: () => new FakeElement(), activeElement: null as FakeElement | null }, addEventListener: () => {} }
  const before = Object.fromEntries(Object.keys(page).map((name) => [name, (globalThis as any)[name]]))
  Object.assign(globalThis, page)
  t.after(() => Object.assign(globalThis, before))
  const root = new FakeElement()
  const dom = new DomFabric(root as any, { top: 0, bottom: 0 })
  return { page, root, dom, field: dom.createNode(1, 'TextInput', 1, {}, {}) }
}

const shown = (t: TestContext, name: string, given: Record<string, unknown>[]) => {
  const { root, dom, field: first } = preview(t)
  let field = first
  return given.map((props) => {
    field = dom.cloneNodeWithNewProps(field, props)
    dom.completeRoot(1, [field])
    return root.children[0].attributes.get(name)
  })
}

const limits = (t: TestContext, given: (number | null)[]) => shown(t, 'maxlength', given.map((maxLength) => ({ maxLength })))

test('a field points to its message until the error is cleared', (t) => {
  const { dom, root, field } = preview(t)
  const message = dom.createNode(2, 'Paragraph', 1, { nativeID: 'message' }, {})
  const error = dom.cloneNodeWithNewProps(field, { 'aria-describedby': 'message', 'aria-invalid': true })
  dom.completeRoot(1, [error, message])
  const [input, help] = root.children
  assert.equal(help.attributes.get('id'), 'message')
  assert.equal(input.attributes.get('aria-describedby'), help.attributes.get('id'))
  assert.equal(input.attributes.get('aria-invalid'), 'true')
  const hint = dom.cloneNodeWithNewProps(error, { 'aria-invalid': null })
  dom.completeRoot(1, [hint, message])
  assert.equal(input.attributes.has('aria-invalid'), false)
  assert.equal(input.attributes.get('aria-describedby'), 'message')
  dom.completeRoot(1, [dom.cloneNodeWithNewProps(hint, { 'aria-describedby': null }), message])
  assert.equal(input.attributes.has('aria-describedby'), false)
})

test('a field without a limit has none', (t) => {
  assert.deepEqual(limits(t, [null]), [undefined])
})

test('the limit of a field changes, goes away and comes back', (t) => {
  assert.deepEqual(limits(t, [3, 5, null, 4]), ['3', '5', undefined, '4'])
})

test('the browser knows what a field is for, until it is for nothing', (t) => {
  const purposes = ['username', 'password', 'newPassword', 'emailAddress', 'oneTimeCode', null]
  assert.deepEqual(shown(t, 'autocomplete', purposes.map((textContentType) => ({ textContentType }))), [
    'username', 'current-password', 'new-password', 'email', 'one-time-code', undefined,
  ])
})

test('autofill follows field colors and clears overrides on the same input', (t) => {
  const { dom, root, field } = preview(t)
  const light = dom.cloneNodeWithNewProps(field, { textContentType: 'username', color: 0xff221100 })
  dom.completeRoot(1, [light])
  const input = root.children[0]
  const styles = input.style.values
  assert.equal(styles.get('--autofill-ink'), 'rgba(34,17,0,1)')
  assert.equal(styles.has('--autofill-background'), false)
  const dark = dom.cloneNodeWithNewProps(light, { color: 0xffffffff, backgroundColor: 0xff112233 })
  dom.completeRoot(1, [dark])
  assert.equal(styles.get('--autofill-ink'), 'rgba(255,255,255,1)')
  assert.equal(styles.get('--autofill-background'), 'rgba(17,34,51,1)')
  dom.completeRoot(1, [dom.cloneNodeWithNewProps(dark, { color: null, backgroundColor: null })])
  assert.equal(root.children[0], input)
  assert.equal(input.attributes.get('autocomplete'), 'username')
  assert.equal(styles.has('--autofill-ink'), false)
  assert.equal(styles.has('--autofill-background'), false)
})

test('a field shadow leaves room for the autofill background and can be removed', (t) => {
  const page = readFileSync(new URL('../web/page.html', import.meta.url), 'utf8')
  assert.match(page, /\.bn-input \{[^}]*box-shadow: var\(--field-shadow, none\)/)
  assert.match(page, /:autofill[^}]*box-shadow: inset [^;]*--autofill-background[^;]*--field-shadow/)
  const { dom, root, field } = preview(t)
  const shadow = { offsetX: 0, offsetY: 2, blurRadius: 4, spreadDistance: 0, color: 0xff000000 }
  const raised = dom.cloneNodeWithNewProps(field, { backgroundColor: 0xff112233, boxShadow: [shadow] })
  dom.completeRoot(1, [raised])
  const { style } = root.children[0]
  assert.equal('boxShadow' in style, false)
  assert.equal(style.values.get('--field-shadow'), '0px 2px 4px 0px rgba(0,0,0,1)')
  assert.equal(style.values.get('--autofill-background'), 'rgba(17,34,51,1)')
  dom.completeRoot(1, [dom.cloneNodeWithNewProps(raised, { boxShadow: null })])
  assert.equal(style.values.has('--field-shadow'), false)
  assert.equal(style.values.get('--autofill-background'), 'rgba(17,34,51,1)')
})

const typing = (t: TestContext) => {
  const { page, root, dom, field } = preview(t)
  const edits: string[] = []
  dom.registerEventHandler((_, type, { text }) => void (type === 'topChange' && edits.push(text)))
  dom.completeRoot(1, [field])
  const input = root.children[0]
  page.document.activeElement = input
  const answer = (...args: unknown[]) => {
    dom.dispatchCommand(field, 'setTextAndSelection', args)
    return input.selection
  }
  const move = () => {
    page.document.activeElement = null
    dom.completeRoot(1, [field])
  }
  return { page, input, edits, answer, move }
}

test('the cursor stays in the middle of a word that the app changes', (t) => {
  const { input, edits, answer } = typing(t)
  input.enter('bloxod', 4)
  assert.deepEqual(answer(1, 'BLOXOD', -1, -1), ['BLOXOD', 4, 4])
  input.enter('BLOXyOD', 5)
  assert.deepEqual(answer(2, 'BLOX-YOD', -1, -1), ['BLOX-YOD', 6, 6])
  input.enter('BLOX-YO!D', 8)
  assert.deepEqual(answer(3, 'BLOX-YOD', -1, -1), ['BLOX-YOD', 7, 7])
  assert.deepEqual(edits, ['bloxod', 'BLOXyOD', 'BLOX-YO!D'])
})

test('an answer to older typing changes neither the text nor the cursor', (t) => {
  const { input, answer } = typing(t)
  input.enter('bload', 3)
  input.enter('blooad', 4)
  assert.deepEqual(answer(1, 'BLOAD', -1, -1), ['blooad', 4, 4])
  assert.deepEqual(answer(1, null, 0, 6), ['blooad', 4, 4])
  assert.deepEqual(answer(2, 'BLOOAD', -1, -1), ['BLOOAD', 4, 4])
})

test('an older answer cannot collapse a new backward selection or replace its text', (t) => {
  const { input, edits, answer } = typing(t)
  input.enter('bload', 3)
  input.enter('blooad', 4)
  input.setSelectionRange(2, 4, 'backward')
  assert.deepEqual(answer(1, 'BLOAD', 3, 3), ['blooad', 2, 4])
  assert.deepEqual(answer(1, null, 0, 0), ['blooad', 2, 4])
  assert.equal(input.selectionDirection, 'backward')
  assert.deepEqual(answer(2, null, 3, 3), ['blooad', 3, 3])
  assert.deepEqual(edits, ['bload', 'blooad'])
})

test('a word that is still being composed is changed once it is confirmed', (t) => {
  const { input, edits, answer } = typing(t)
  input.compose('ㅎ')
  assert.deepEqual(answer(1, '#ㅎ', -1, -1), ['ㅎ', 1, 1])
  input.enter('한', 1)
  assert.deepEqual(answer(2, '#한', -1, -1), ['한', 1, 1])
  assert.deepEqual(input.hear('compositionend'), ['#한', 2, 2])
  assert.deepEqual(answer(2, '#한!', -1, -1), ['#한!', 3, 3])
  assert.deepEqual(edits, ['ㅎ', '한'])
})

test('an answer to an earlier part of a composed word is dropped', (t) => {
  const { input, answer } = typing(t)
  input.compose('ㅎ')
  assert.deepEqual(answer(1, '#ㅎ', -1, -1), ['ㅎ', 1, 1])
  input.enter('한', 1)
  assert.deepEqual(input.hear('compositionend'), ['한', 1, 1])
})

test('a composed word that the browser confirms before it sends the text is kept', (t) => {
  const { input, answer } = typing(t)
  input.compose('か')
  answer(1, '#か', -1, -1)
  input.value = '蚊'
  assert.deepEqual(input.hear('compositionend'), ['蚊', 1, 1])
  input.hear('input')
  assert.deepEqual(answer(2, '#蚊', -1, -1), ['#蚊', 2, 2])
})

test('a composed word is changed once when its field loses focus or moves', (t) => {
  const { page, input, answer, move } = typing(t)
  const ways = [() => input.hear('blur'), move]
  ways.forEach((leave, at) => {
    page.document.activeElement = input
    input.compose('ㅎ')
    assert.equal(answer(at + 1, '#ㅎ', -1, -1)[0], 'ㅎ')
    leave()
    assert.equal(input.value, '#ㅎ')
    input.value = 'ㅎ'
    input.hear('compositionend')
    input.hear('blur')
    assert.equal(input.value, 'ㅎ')
    assert.equal(answer(at + 1, 'B', -1, -1)[0], 'B')
  })
})

test('a selection stays on its words and stops at the start of a shorter text', (t) => {
  const { input, answer } = typing(t)
  input.enter('one two three', 13)
  input.setSelectionRange(4, 7, 'backward')
  assert.deepEqual(answer(1, '1 two three', -1, -1), ['1 two three', 2, 5])
  assert.equal(input.selectionDirection, 'backward')
  assert.deepEqual(answer(1, 'three', -1, -1), ['three', 0, 0])
  assert.deepEqual(answer(1, '', -1, -1), ['', 0, 0])
})

test('the app can say where the selection is, without an edit', (t) => {
  const { input, edits, answer } = typing(t)
  input.enter('blood', 5)
  assert.deepEqual(answer(1, null, 1, 3), ['blood', 1, 3])
  assert.deepEqual(answer(1, 'native', 2, -1), ['native', 2, 2])
  assert.deepEqual(edits, ['blood'])
})

test('a field without focus gets its text and is left alone', (t) => {
  const { page, input, answer } = typing(t)
  input.enter('blood', 2)
  page.document.activeElement = null
  input.setSelectionRange = () => assert.fail('Safari would focus the field')
  Object.defineProperty(input, 'value', { set(text: string) { this.text = text }, get() { return this.text } })
  assert.equal(answer(1, 'native', 0, 3)[0], 'native')
})

test('Enter that confirms a word does not send the field', (t) => {
  const { root, dom, field } = preview(t)
  const sent: string[] = []
  dom.registerEventHandler((_, type, { text }) => void (type === 'topSubmitEditing' && sent.push(text)))
  dom.completeRoot(1, [field])
  const input = root.children[0]
  let kept = 0
  const enter = (event: object) => input.listeners.get('keydown')!({ key: 'Enter', keyCode: 13, isComposing: false, preventDefault: () => kept++, ...event })
  input.enter('日本', 2)
  enter({ isComposing: true })
  enter({ keyCode: 229 })
  assert.deepEqual([sent, kept], [[], 0])
  enter({})
  assert.deepEqual([sent, kept], [['日本'], 1])
})
