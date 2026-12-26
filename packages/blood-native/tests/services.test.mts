import './hooks.mts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expoModules } from './expo.mts'
import { fake, goTo, openLink } from './react-native.mts'

const { Services } = await import('../src/services.ts')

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
  for (const name of ['ghost', 'dice']) {
    const { answers, stop } = listen(services, name, 'beat')
    assert.deepEqual(answers, [[false, 404, `${name}.addListener is not in this app`]])
    assert.equal(stop, undefined)
  }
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
