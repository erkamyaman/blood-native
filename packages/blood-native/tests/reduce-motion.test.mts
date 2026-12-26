import './hooks.mts'
import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { fake } from './react-native.mts'

const { Phone } = await import('../src/phone.ts')
const { Services } = await import('../src/services.ts')
const { Writer } = await import('../src/wire.ts')

function reduceMotion(phone: InstanceType<typeof Phone>) {
  const input = new Writer()
  phone.write(input)
  return input.words[input.length - 2] === 1
}

function open(t: TestContext) {
  const reads: { resolve: (on: boolean) => void; reject: (error: Error) => void }[] = []
  const before = fake.reduceMotion
  fake.reduceMotion = () => new Promise((resolve, reject) => void reads.push({ resolve, reject }))
  const phone = new Phone(new Services())
  t.after(() => {
    phone.unwatch()
    fake.reduceMotion = before
  })
  const told: boolean[] = []
  const watch = () => phone.watch(() => void told.push(reduceMotion(phone)))
  return { phone, reads, told, watch }
}

const change = (on: boolean) => {
  for (const listener of [...fake.listeners.accessibility.reduceMotionChanged]) listener(on)
}
const settle = () => new Promise((done) => setImmediate(done))

for (const on of [true, false]) {
  test(`a change of Reduce Motion to ${on} stays when the first read ends after it`, async (t) => {
    const { phone, reads, told, watch } = open(t)
    watch()
    change(on)
    reads[0].resolve(!on)
    await settle()
    assert.deepEqual(told, [on])
    assert.equal(reduceMotion(phone), on)
  })
}

test('a read of Reduce Motion that ends after unwatch tells the app nothing', async (t) => {
  const { phone, reads, told, watch } = open(t)
  watch()
  phone.unwatch()
  reads[0].resolve(true)
  await settle()
  assert.deepEqual(told, [])
})

test('a new watch hears its own read of Reduce Motion, not the one before', async (t) => {
  const { phone, reads, told, watch } = open(t)
  watch()
  phone.unwatch()
  watch()
  reads[0].resolve(true)
  await settle()
  assert.deepEqual(told, [])
  reads[1].resolve(true)
  await settle()
  assert.deepEqual(told, [true])
})

test('a second watch takes the place of the first', async (t) => {
  const { phone, reads, told, watch } = open(t)
  const first: boolean[] = []
  phone.watch(() => void first.push(reduceMotion(phone)))
  watch()
  reads[0].resolve(true)
  await settle()
  change(true)
  assert.deepEqual(first, [])
  assert.deepEqual(told, [true])
})

test('changes of Reduce Motion still arrive when the first read fails', async (t) => {
  const { reads, told, watch } = open(t)
  watch()
  reads[0].reject(new Error('The setting is not available'))
  await settle()
  change(true)
  assert.deepEqual(told, [true])
})
