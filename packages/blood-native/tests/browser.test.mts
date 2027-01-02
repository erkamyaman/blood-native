import './hooks.mts'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { openProject, repository } from '../tools/project.mjs'
import { exportWeb } from '../tools/web.mjs'

const { Browser, services } = await import('../web/browser.ts')
const { Writer } = await import('../src/wire.ts')

function open(t: TestContext, hash = '') {
  const names = ['document', 'window', 'location', 'matchMedia'] as const
  const scope = globalThis as unknown as Record<string, unknown>
  const before = names.map((name) => scope[name])
  t.after(() => names.forEach((name, index) => { scope[name] = before[index] }))
  const page = Object.assign(new EventTarget(), { hidden: false })
  const view = new EventTarget()
  const address = { hash }
  Object.assign(scope, { document: page, window: view, location: address, matchMedia: () => ({}) })
  const browser = new Browser({} as HTMLElement, 0, 0, [])
  const listen = (module: string, event: string, args = '[]') => {
    const answers: unknown[][] = []
    const stop = browser.listen(module, event, args, (...answer) => void answers.push(answer))
    return { answers, stop }
  }
  return {
    browser,
    listen,
    show(shown: boolean) {
      page.hidden = !shown
      page.dispatchEvent(new Event('visibilitychange'))
    },
    go(to: string) {
      address.hash = to
      view.dispatchEvent(new Event('hashchange'))
    },
  }
}

test('hiding the tab is leaving, showing it is coming back', (t) => {
  const { listen, show } = open(t)
  const { answers, stop } = listen('app', 'state')
  show(false)
  show(true)
  assert.deepEqual(answers, [[true, 200, 'background'], [true, 200, 'active']])
  stop!()
  show(false)
  assert.equal(answers.length, 2)
})

test('the address holds a link after #/', (t) => {
  const { listen, go } = open(t, '#/people/3')
  const first = listen('linking', 'url', '[true]')
  const later = listen('linking', 'url', '[false]')
  go('#/people/4?from=mail')
  go('#top')
  go('')
  assert.deepEqual(first.answers.map((answer) => answer[2]), ['web://people/3', 'web://people/4?from=mail'])
  assert.deepEqual(later.answers.map((answer) => answer[2]), ['web://people/4?from=mail'])
  first.stop!()
  go('#/people/5')
  assert.equal(first.answers.length, 2)
  later.stop!()
})

test('a module of the app is called and heard here too', async (t) => {
  const { browser, listen } = open(t)
  let send: (data: unknown) => void = () => {}
  services.add('heart', {
    rate: () => 61,
    addListener(_: string, run: (data: unknown) => void) {
      send = run
      return { remove: () => { send = () => {} } }
    },
  })
  const { answers, stop } = listen('heart', 'beat')
  send({ rate: 61 })
  stop!()
  send({ rate: 64 })
  assert.deepEqual(answers, [[true, 200, '{"rate":61}']])
  const rate = await new Promise((done) => browser.call('heart', 'rate', '[]', (...answer) => done(answer)))
  assert.deepEqual(rate, [true, 200, '61'])
})

test('a module that is not here answers once', (t) => {
  const { browser, listen } = open(t)
  assert.deepEqual(listen('ExpoBattery', 'change').answers, [[false, 404, 'ExpoBattery.addListener is not in the browser preview']])
  const answers: unknown[][] = []
  browser.call('ExpoBattery', 'level', '[]', (...answer) => void answers.push(answer))
  assert.deepEqual(answers, [[false, 404, 'ExpoBattery.level is not in the browser preview']])
})

test('inherited object properties are not resolved as browser modules', (t) => {
  const { browser, listen } = open(t)
  const answers: unknown[][] = []
  browser.call('constructor', 'keys', '[{}]', (...answer) => void answers.push(answer))
  assert.deepEqual(answers, [[false, 404, 'constructor.keys is not in the browser preview']])
  assert.deepEqual(listen('constructor', 'change').answers, [[false, 404, 'constructor.addListener is not in the browser preview']])
})

test('each announcement is a new line for a screen reader, and leaves later', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { browser } = open(t)
  const lines: { textContent: string; remove(): void }[] = []
  let modal = false
  const region = { append: (line: (typeof lines)[number]) => void lines.push(line) }
  Object.assign(document, {
    createElement: () => {
      const line = { textContent: '', remove: () => void lines.splice(lines.indexOf(line), 1) }
      return line
    },
    querySelectorAll: () => modal ? [region] : [],
    getElementById: (id: string) => (!modal && id === 'announced' ? region : null),
  })
  const words = 'Ada "the Countess" was removed'
  const announce = () => browser.call('blood-native:screen-reader', 'announce', JSON.stringify([words]), () => assert.fail('nobody waits for an answer'))
  announce()
  t.mock.timers.tick(500)
  modal = true
  announce()
  assert.deepEqual(lines.map((line) => line.textContent), [words, words])
  t.mock.timers.tick(9500)
  assert.equal(lines.length, 1)
  t.mock.timers.tick(500)
  assert.deepEqual(lines, [])
})

test('the browser writes the direction of the app, and tells of a new one until unwatch', (t) => {
  const { browser } = open(t)
  const scope = globalThis as unknown as Record<string, unknown>
  const before = { getComputedStyle: scope.getComputedStyle, MutationObserver: scope.MutationObserver, devicePixelRatio: scope.devicePixelRatio }
  t.after(() => { Object.assign(scope, before) })
  let direction = 'ltr'
  let turn: (() => void) | null = null
  const watched: unknown[] = []
  Object.assign(scope, {
    devicePixelRatio: 1,
    getComputedStyle: () => ({ direction }),
    MutationObserver: class {
      run: () => void
      constructor(run: () => void) {
        this.run = run
      }
      observe(target: unknown, options: unknown) {
        watched.push([target, options])
        turn = this.run
      }
      disconnect() {
        turn = null
      }
    },
  })
  const page = {}
  Object.assign(document, { documentElement: Object.assign(page, { dataset: {} }) })
  Object.assign(browser as unknown as Record<string, unknown>, { dark: Object.assign(new EventTarget(), { matches: false }), calm: Object.assign(new EventTarget(), { matches: false }) })
  const written = () => {
    const input = new Writer()
    browser.write(input)
    return input.words[input.length - 1]
  }
  assert.equal(written(), 0)
  const told: number[] = []
  browser.watch(() => void told.push(written()))
  assert.deepEqual(watched, [[page, { attributeFilter: ['dir'] }]])
  direction = 'rtl'
  turn!()
  assert.deepEqual(told, [1])
  browser.unwatch()
  assert.equal(turn, null)
})

test('the page runs index.js, so that modules of the app are there before it starts', async () => {
  const root = mkdtempSync(join(tmpdir(), 'blood-native-'))
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || path.startsWith(join(repository, 'template/src')) })
  const about = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  writeFileSync(join(root, 'package.json'), JSON.stringify({ ...about, main: 'index.js' }))
  writeFileSync(join(root, 'index.js'), `import { services } from 'blood-native'\nimport "blood-native/entry"\n\nservices.add('dice', { roll: () => 4 })\n`)
  const out = join(root, 'out')
  await exportWeb(openProject(root), out)
  assert.equal(readFileSync(join(out, 'index.js'), 'utf8'), `import { services } from './runtime.js'\nimport './runtime.js'\n\nservices.add('dice', { roll: () => 4 })\n`)
  assert.match(readFileSync(join(out, 'index.html'), 'utf8'), /src="index\.js"><\/script>\n<script type="module" src="runtime\.js">/)
  assert.match(readFileSync(join(out, 'index.html'), 'utf8'), /<div id="announced" aria-live="polite"><\/div>/)
  assert.match(readFileSync(join(out, 'runtime.js'), 'utf8'), /export \{\s*services\s*\}/)
})

test('forgetting a saved name in the browser leaves adjacent keys alone', async (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const values = new Map([['my"list', 'other app']])
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const { browser } = open(t)
  const args = JSON.stringify(['my"list'])
  const read = () => new Promise((done) => browser.call('storage', 'load', args, (...reply) => done(reply)))
  const afterSave = read()
  browser.call('storage', 'set', JSON.stringify(['my"list', '']), (_ok, _status, why) => assert.fail(why))
  browser.call('storage', 'set', JSON.stringify(['keep', 'still saved']), (_ok, _status, why) => assert.fail(why))
  assert.deepEqual(await afterSave, [true, 200, ''])
  const afterForget = read()
  browser.call('storage', 'remove', args, (_ok, _status, why) => assert.fail(why))
  assert.deepEqual(await afterForget, [false, 404, ''])
  assert.deepEqual([...values], [['my"list', 'other app'], ['blood-native:keep', 'still saved']])
  storage.getItem = () => { throw new Error('Storage unavailable') }
  assert.deepEqual(await read(), [false, 0, 'Storage unavailable'])
})

test('Escape goes back, unless it leaves a word that is not confirmed', (t) => {
  const { browser } = open(t)
  const keys = new EventTarget()
  const { addEventListener, removeEventListener } = globalThis
  t.after(() => void Object.assign(globalThis, { addEventListener, removeEventListener }))
  Object.assign(globalThis, {
    addEventListener: keys.addEventListener.bind(keys),
    removeEventListener: keys.removeEventListener.bind(keys),
  })
  let backs = 0
  const escape = (event: object) => keys.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Escape', keyCode: 27, isComposing: false, ...event }))
  const back = browser.onBack(() => void backs++)
  escape({ isComposing: true })
  escape({ keyCode: 229 })
  assert.equal(backs, 0)
  escape({})
  assert.equal(backs, 1)
  back.remove()
  escape({})
  assert.equal(backs, 1)
})

test('browser paste only reads on request and reports denied access', async (t) => {
  const before = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  t.after(() => {
    if (before) Object.defineProperty(navigator, 'clipboard', before)
    else Reflect.deleteProperty(navigator, 'clipboard')
  })
  let reads = 0
  const clipboard = {
    async readText() { if (reads++) throw new Error('denied'); return 'ready' },
    async writeText() { throw new Error('blocked') },
  }
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard })
  const call = (method: string, args = '[]') => new Promise((resolve) =>
    services.call('clipboard', method, args, (...reply) => resolve(reply)))
  assert.equal((await call('hasText') as unknown[])[1], 404)
  assert.deepEqual(await call('read', '{"length":0}'), [false, 400, ''])
  assert.deepEqual(await call('copy', '{"length":1,"0":"text"}'), [false, 400, ''])
  assert.equal(reads, 0)
  assert.deepEqual(await call('read'), [true, 200, 'ready'])
  assert.deepEqual(await call('read'), [false, 0, 'denied'])
  assert.deepEqual(await call('copy', '["note"]'), [false, 0, 'blocked'])
})

test('browser linking.openURL validates arguments and blocks unsafe schemes', async (t) => {
  const scope = globalThis as unknown as Record<string, unknown>
  const previousOpen = scope.open
  const opened: unknown[][] = []
  scope.open = (...args: unknown[]) => {
    opened.push(args)
    return null
  }
  t.after(() => { scope.open = previousOpen })
  const call = (args: unknown) => new Promise((resolve) =>
    services.call('linking', 'openURL', JSON.stringify(args), (...reply) => resolve(reply)))
  for (const invalid of [
    [],
    [123],
    ['https://example.com', '_self'],
    { length: 1, 0: 'https://example.com' },
    ['javascript:alert(1)'],
    [' java\tscript:alert(1)'],
    ['JAVASCRIPT:alert(1)'],
    ['vbscript:msgbox(1)'],
    ['data:text/html,<script>alert(1)</script>'],
    ['file:///etc/passwd'],
    ['/relative/path'],
    ['//evil.example/x'],
  ]) {
    assert.deepEqual(await call(invalid), [false, 400, ''])
  }
  assert.equal(opened.length, 0)
  for (const allowed of ['https://example.com/a', 'http://example.com', 'mailto:hi@example.com', 'tel:+15551234567']) {
    assert.deepEqual(await call([allowed]), [true, 200, ''])
  }
  assert.deepEqual(opened.map((entry) => entry[0]), ['https://example.com/a', 'http://example.com', 'mailto:hi@example.com', 'tel:+15551234567'])
})
