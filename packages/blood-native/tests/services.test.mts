import './hooks.mts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expoModules } from './expo.mts'
import { fake, goTo, openLink } from './react-native.mts'

const { Foreign } = await import('../src/foreign.ts')
const { Services } = await import('../src/services.ts')
const rebuild = 'If it comes from a package, add the package and build the app again: a reload is not enough.'

type Run = (data?: unknown) => void

function emitter() {
  const heard: [string, unknown[]][] = []
  const runs = new Set<Run>()
  return {
    heard,
    send: (data?: unknown) => {
      for (const run of [...runs]) run(data)
    },
    module: {
      addListener(name: string, run: Run, ...args: unknown[]) {
        heard.push([name, args])
        runs.add(run)
        return { remove: () => void runs.delete(run) }
      },
    },
  }
}

function listen(services: InstanceType<typeof Services>, module: string, event: string, args = '[]') {
  const answers: unknown[][] = []
  const stop = services.listen(module, event, args, (...answer) => void answers.push(answer))
  return { answers, stop }
}

test('a module of the app sends events until it is stopped', () => {
  const services = new Services()
  const heart = emitter()
  services.add('heart', heart.module)
  const { answers, stop } = listen(services, 'heart', 'beat', '[2,"slow"]')
  assert.deepEqual(heart.heard, [['beat', [2, 'slow']]])
  heart.send({ rate: 61 })
  heart.send('strong')
  heart.send()
  assert.deepEqual(answers, [[true, 200, '{"rate":61}'], [true, 200, 'strong'], [true, 200, 'null']])
  stop!()
  heart.send({ rate: 64 })
  assert.equal(answers.length, 3)
})

test('an Expo module sends events the same way', (t) => {
  const battery = emitter()
  expoModules.ExpoBattery = battery.module
  t.after(() => delete expoModules.ExpoBattery)
  const { answers, stop } = listen(new Services(), 'ExpoBattery', 'Expo.batteryLevelDidChange')
  battery.send({ batteryLevel: 0.5 })
  assert.deepEqual(answers, [[true, 200, '{"batteryLevel":0.5}']])
  stop!()
  battery.send({ batteryLevel: 0.4 })
  assert.equal(answers.length, 1)
})

test('a missing module, or one without events, answers once', () => {
  const services = new Services()
  services.add('dice', { roll: () => 4 })
  for (const [name, advice] of [['ghost', `. ${rebuild}`], ['dice', ''], ['haptics', '']]) {
    const { answers, stop } = listen(services, name, 'beat')
    assert.deepEqual(answers, [[false, 404, `${name}.addListener is not in this app${advice}`]])
    assert.equal(stop, undefined)
  }
})

test('a call to a missing module says to build again, a missing method of a module does not', () => {
  const services = new Services()
  services.add('dice', { roll: () => 4 })
  const answers: unknown[][] = []
  for (const [module, method] of [['ExpoCamera', 'getCameraPermissionsAsync'], ['dice', 'throw'], ['haptics', 'throw']]) {
    services.call(module, method, '[]', (...answer) => void answers.push(answer))
  }
  assert.deepEqual(answers, [
    [false, 404, `ExpoCamera.getCameraPermissionsAsync is not in this app. ${rebuild}`],
    [false, 404, 'dice.throw is not in this app'],
    [false, 404, 'haptics.throw is not in this app'],
  ])
})

test('a module that fails while it starts says why', () => {
  const services = new Services()
  services.add('heart', { addListener: () => { throw new Error('No sensor') } })
  assert.deepEqual(listen(services, 'heart', 'beat').answers, [[false, 0, 'No sensor']])
})

test('a module that gives nothing to remove is told so at once', () => {
  const services = new Services()
  services.add('heart', { addListener: () => () => {} })
  assert.deepEqual(listen(services, 'heart', 'beat').answers, [[false, 0, 'heart.addListener has to return an object with remove()']])
})

test('the state of the app is an event', (t) => {
  t.after(() => goTo('active'))
  const { answers, stop } = listen(new Services(), 'app', 'state')
  goTo('inactive')
  goTo('background')
  goTo('active')
  assert.deepEqual(answers.map((answer) => answer[2]), ['inactive', 'background', 'active'])
  stop!()
  goTo('background')
  assert.equal(answers.length, 3)
})

test('the link that started the app comes first, if it is asked for', async (t) => {
  t.after(() => { fake.link = null })
  fake.link = 'tour://people/3'
  const first = listen(new Services(), 'linking', 'url', '[true]')
  const later = listen(new Services(), 'linking', 'url', '[false]')
  await null
  openLink('tour://people/4')
  assert.deepEqual(first.answers.map((answer) => answer[2]), ['tour://people/3', 'tour://people/4'])
  assert.deepEqual(later.answers.map((answer) => answer[2]), ['tour://people/4'])
  first.stop!()
  later.stop!()
  assert.equal(fake.listeners.url.length, 0)
})

test('an app that was not started by a link hears of none', async () => {
  const { answers, stop } = listen(new Services(), 'linking', 'url', '[true]')
  await null
  assert.deepEqual(answers, [])
  stop!()
})

test('a module of the app named like one of ours does not silence it', (t) => {
  t.after(() => goTo('active'))
  const services = new Services()
  services.add('app', { version: () => '1.0' })
  const { answers, stop } = listen(services, 'app', 'state')
  goTo('background')
  assert.deepEqual(answers, [[true, 200, 'background']])
  stop!()
})

test('a screen reader is told every text, also the same one again', (t) => {
  t.after(() => { fake.announced = [] })
  const services = new Services()
  services.add('accessibility', { announce: () => 'app reply' })
  const words = 'Ada "the Countess" was removed'
  const answer = () => assert.fail('nobody waits for an answer')
  services.call('blood-native:screen-reader', 'announce', JSON.stringify([words]), answer)
  services.call('blood-native:screen-reader', 'announce', JSON.stringify([words]), answer)
  assert.deepEqual(fake.announced, [words, words])
})

test('an app accessibility module can still answer an ordinary call', async () => {
  const services = new Services()
  services.add('accessibility', { announce: () => 'app reply' })
  const replies: unknown[][] = []
  services.call('accessibility', 'announce', '[]', (...args) => void replies.push(args))
  await Promise.resolve()
  assert.deepEqual(replies, [[true, 200, 'app reply']])
})

test('inherited object properties are not resolved as native modules or view functions', async (t) => {
  const services = new Services()
  const answers: unknown[][] = []
  services.call('constructor', 'keys', '[{}]', (...answer) => void answers.push(answer))
  assert.deepEqual(answers, [[false, 404, `constructor.keys is not in this app. ${rebuild}`]])
  const warnings: string[] = []
  const warn = console.warn
  console.warn = (...args: unknown[]) => void warnings.push(args.map(String).join(' '))
  t.after(() => { console.warn = warn })
  const foreign = new Foreign('DemoView', 1, {
    android: false,
    measured() {},
    write() {},
    watch() {},
    unwatch() {},
    asset: () => null,
    view: () => ({ view: 'DemoView', functions: {} }),
    object: () => null,
    onBack: () => ({ remove() {} }),
    call() {},
    listen() {},
  })
  await foreign.call('toString', '[]', () => assert.fail('unexpected dispatch'))
  assert.deepEqual(warnings, ['Blood Native: toString of DemoView failed: there is no such function'])
})

test('inherited object properties and non-array args are rejected on modules and shared objects', async (t) => {
  const services = new Services()
  services.add('dice', { roll: () => 4 })
  const call = (method: string, args = '[]') => new Promise<unknown[]>((resolve) =>
    services.call('dice', method, args, (...reply) => resolve(reply)))
  for (const method of ['constructor', 'toString', 'hasOwnProperty']) {
    assert.deepEqual(await call(method), [false, 404, `dice.${method} is not in this app`])
  }
  assert.deepEqual(await call('roll'), [true, 200, '4'])

  class Player {
    loop = false
    plays = 0
    play() { this.plays++ }
  }
  const player = new Player()
  const warnings: string[] = []
  const warn = console.warn
  console.warn = (...args: unknown[]) => void warnings.push(args.map(String).join(' '))
  t.after(() => { console.warn = warn })
  const foreign = new Foreign('DemoView', 1, {
    android: false,
    measured() {},
    write() {},
    watch() {},
    unwatch() {},
    asset: () => null,
    view: () => ({ view: 'DemoView', functions: {} }),
    object: () => player,
    onBack: () => ({ remove() {} }),
    call() {},
    listen() {},
  })
  foreign.prop('player', 1, '["ExpoVideo","VideoPlayer",[]]', true)
  await foreign.call('player.toString', '[]', () => assert.fail('unexpected dispatch'))
  await foreign.call('player.constructor', '[]', () => assert.fail('unexpected dispatch'))
  await foreign.call('player.__proto__', '[{"polluted":true}]', () => assert.fail('unexpected dispatch'))
  await foreign.call('player.loop', '{"0":true}', () => assert.fail('unexpected dispatch'))
  assert.equal(Object.getPrototypeOf(player), Player.prototype)
  assert.equal('polluted' in player, false)
  assert.equal(player.loop, false)
  assert.deepEqual(warnings, [
    'Blood Native: player.toString of DemoView failed: there is no such function',
    'Blood Native: player.constructor of DemoView failed: there is no such function',
    'Blood Native: player.__proto__ of DemoView failed: there is no such function',
    'Blood Native: player.loop of DemoView failed: arguments must be an array',
  ])
  await foreign.call('player.play', '[]', () => assert.fail('unexpected dispatch'))
  await foreign.call('player.loop', '[true]', () => assert.fail('unexpected dispatch'))
  assert.equal(player.plays, 1)
  assert.equal(player.loop, true)

  const hostObject = new Proxy({ roll: () => 4, toString: Object.prototype.toString }, {
    getOwnPropertyDescriptor(target, prop) {
      const value = Reflect.get(target, prop)
      return value === undefined ? undefined : { value, configurable: true, enumerable: true, writable: false }
    },
  })
  services.add('hostDice', hostObject)
  const callHost = (method: string) => new Promise<unknown[]>((resolve) =>
    services.call('hostDice', method, '[]', (...reply) => resolve(reply)))
  assert.deepEqual(await callHost('toString'), [false, 404, 'hostDice.toString is not in this app'])
  assert.deepEqual(await callHost('roll'), [true, 200, '4'])
  services.add('customToString', { toString: () => 'custom' })
  const callCustom = () => new Promise<unknown[]>((resolve) =>
    services.call('customToString', 'toString', '[]', (...reply) => resolve(reply)))
  assert.deepEqual(await callCustom(), [true, 200, 'custom'])
})

test('clipboard probes leave text alone and paste only reads on request', async (t) => {
  const services = new Services()
  const call = (method: string, args: unknown[] = []) => new Promise((resolve) =>
    services.call('clipboard', method, JSON.stringify(args), (...reply) => resolve(reply)))
  let value: string | undefined
  let reads = 0
  assert.deepEqual(await call('read'), [false, 404, 'Install expo-clipboard and rebuild the app'])
  expoModules.ExpoClipboard = {
    async hasStringAsync() { return value !== undefined },
    async getStringAsync() { reads++; return value },
    async setStringAsync(next: string) { value = next; return true },
  }
  t.after(() => delete expoModules.ExpoClipboard)
  assert.deepEqual(await call('hasText'), [true, 200, 'false'])
  assert.deepEqual(await call('read'), [false, 404, ''])
  assert.deepEqual(await call('copy', [42]), [false, 400, ''])
  assert.deepEqual(await call('copy', ['茶 🍵']), [true, 200, ''])
  assert.deepEqual(await call('hasText'), [true, 200, 'true'])
  assert.deepEqual(await call('read', ['unexpected']), [false, 400, ''])
  assert.equal(reads, 0)
  assert.deepEqual(await call('read'), [true, 200, '茶 🍵'])
  assert.equal(reads, 1)
  expoModules.ExpoClipboard = {
    async hasStringAsync() { return true },
    async getStringAsync() { throw new Error('denied') },
    async setStringAsync() { return false },
  }
  assert.deepEqual(await call('read'), [false, 0, 'denied'])
  assert.deepEqual(await call('copy', ['text']), [false, 0, ''])
})

test('link checks report availability without opening anything and settings require an explicit call', async (t) => {
  const { Linking } = await import('./react-native.mts')
  const probe = t.mock.method(Linking, 'canOpenURL', async (url: string) => {
    if (url === 'unknown:probe') throw new Error('query unavailable')
    return url.startsWith('https:')
  })
  const settings = t.mock.method(Linking, 'openSettings', async () => {})
  const launch = t.mock.method(Linking, 'openURL')
  const services = new Services()
  const call = (method: string, args: unknown) => new Promise((resolve) =>
    services.call('linking', method, JSON.stringify(args), (...reply) => resolve(reply)))
  for (const invalid of [[], ['relative'], [123], ['https://example.com', false], { length: 1 }]) {
    assert.deepEqual(await call('canOpenURL', invalid), [false, 400, ''])
  }
  assert.equal(probe.mock.callCount(), 0)
  assert.deepEqual(await call('canOpenURL', ['https://example.com']), [true, 200, 'true'])
  assert.deepEqual(await call('canOpenURL', ['unregistered:probe']), [true, 200, 'false'])
  assert.deepEqual(await call('canOpenURL', ['unknown:probe']), [false, 0, 'query unavailable'])
  assert.deepEqual(await call('openSettings', ['extra']), [false, 400, ''])
  assert.equal(settings.mock.callCount(), 0)
  assert.deepEqual(await call('openSettings', []), [true, 200, ''])
  assert.equal(settings.mock.callCount(), 1)
  assert.equal(launch.mock.callCount(), 0)
})

test('Expo Updates needs a matching explicit activation after each successful fetch', async t => {
  const services = new Services()
  const call = (method: string, args: unknown[] = []) => new Promise<unknown[]>((resolve) =>
    services.call('ExpoUpdates', method, JSON.stringify(args), (...reply) => resolve(reply)))
  assert.equal((await call('getUpdateStatus'))[1], 404)
  const reloads: unknown[] = []
  let result = { isNew: true, isRollBackToEmbedded: false }
  const native = {
    isEnabled: false, runtimeVersion: 'release-1', isEmbeddedLaunch: true,
    checkForUpdateAsync: async () => ({ isAvailable: true, isRollBackToEmbedded: false }),
    fetchUpdateAsync: async () => result,
    reload: async (options: unknown) => { reloads.push(options) },
  }
  expoModules.ExpoUpdates = native
  t.after(() => delete expoModules.ExpoUpdates)
  const status = async () => JSON.parse((await call('getUpdateStatus'))[2] as string)
  assert.equal((await status()).enabled, false)
  assert.equal((await call('fetchUpdateAsync'))[0], false)
  native.isEnabled = true
  assert.deepEqual(await status(), { enabled: true, runtimeVersion: 'release-1', embedded: true, pending: false, rollback: false })
  await call('checkForUpdateAsync')
  assert.equal((await call('activateUpdate', [false]))[0], false)
  assert.deepEqual(await call('fetchUpdateAsync'), [true, 200, JSON.stringify(result)])
  assert.equal((await status()).pending, true)
  assert.equal((await call('activateUpdate', [true]))[0], false)
  assert.equal((await call('activateUpdate', ['false']))[1], 400)
  assert.deepEqual(reloads, [])
  assert.equal((await call('activateUpdate', [false]))[0], true)
  assert.equal((await call('activateUpdate', [false]))[0], false)
  assert.deepEqual(reloads, [null])
  result = { isNew: false, isRollBackToEmbedded: true }
  await call('fetchUpdateAsync')
  assert.equal((await status()).rollback, true)
  assert.equal((await call('activateUpdate', [false]))[0], false)
  assert.equal((await call('activateUpdate', [true]))[0], true)
  assert.deepEqual(reloads, [null, null])
  await call('fetchUpdateAsync')
  result = { isNew: false, isRollBackToEmbedded: false }
  await call('fetchUpdateAsync')
  assert.equal((await status()).pending, false)
  assert.equal((await call('activateUpdate', [true]))[0], false)
  native.fetchUpdateAsync = async () => { throw new Error('offline') }
  assert.deepEqual(await call('fetchUpdateAsync'), [false, 0, 'offline'])
  assert.deepEqual(reloads, [null, null])
})

test('cancelled and overlapping Expo fetches cannot activate, and a failed reload consumes the request', async t => {
  const services = new Services()
  const call = (method: string, args: unknown[] = []) => new Promise<unknown[]>((resolve) =>
    services.call('ExpoUpdates', method, JSON.stringify(args), (...reply) => resolve(reply)))
  let finish!: () => void
  const download = new Promise(resolve => { finish = () => resolve({ isNew: true, isRollBackToEmbedded: false }) })
  let attempts = 0
  expoModules.ExpoUpdates = {
    isEnabled: true,
    fetchUpdateAsync: () => download,
    reload() { attempts++; throw new Error('restart failed') },
  }
  t.after(() => delete expoModules.ExpoUpdates)
  const answers: unknown[] = []
  const stop = services.call('ExpoUpdates', 'fetchUpdateAsync', '[]', (...reply) => answers.push(reply))
  assert.equal((await call('fetchUpdateAsync'))[1], 409)
  finish()
  await Promise.resolve()
  stop!()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(answers, [])
  assert.equal((await call('activateUpdate', [false]))[1], 409)
  await call('fetchUpdateAsync')
  assert.deepEqual(await call('activateUpdate', [false]), [false, 0, 'restart failed'])
  assert.equal((await call('activateUpdate', [false]))[1], 409)
  assert.equal(attempts, 1)
})
