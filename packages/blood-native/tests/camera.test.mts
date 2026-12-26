import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fake, openExample, wait } from './open.mts'
import { goTo } from './react-native.mts'

const { services } = await import('../src/index.ts')

type Permission = { granted: boolean; canAskAgain?: boolean }

const waiting: { method: string; answer: (permission: Permission) => void }[] = []
const ask = (method: string) => () => new Promise<Permission>((answer) => void waiting.push({ method, answer }))

services.add('ExpoCamera', {
  requestCameraPermissionsAsync: ask('request'),
  getCameraPermissionsAsync: ask('get'),
})

fake.views = ['ExpoCamera']
const blocked = { granted: false, canAskAgain: false }
const app = await openExample('examples/tour')
await app.until(() => app.says('Explore demos') || app.says('SPRINGS'))
if (app.says('Explore demos')) await app.tap('Explore demos')
await app.until(() => app.says('SPRINGS'))

const next = async (method: string) => {
  await app.until(() => waiting.length > 0)
  const request = waiting.shift()!
  assert.equal(request.method, method)
  return async (permission: Permission) => {
    request.answer(permission)
    await wait(20)
  }
}

const leaveAndReturn = async () => {
  goTo('background')
  await wait(5)
  goTo('active')
  await wait(5)
}

const back = async () => {
  fake.listeners.back.at(-1)!()
  await wait(20)
}

test('only the latest permission check updates the camera page', async () => {
  await app.tap('CAMERA')
  await (await next('request'))(blocked)
  assert.ok(app.says('Open Settings'))

  await leaveAndReturn()
  const stale = await next('get')
  await leaveAndReturn()
  const current = await next('get')
  await stale({ granted: true, canAskAgain: true })
  assert.ok(!app.says('Flip camera'))
  await current(blocked)
  assert.ok(app.says('Open Settings'))

  await leaveAndReturn()
  const early = await next('get')
  await leaveAndReturn()
  const latest = await next('get')
  await latest({ granted: true, canAskAgain: true })
  assert.ok(app.says('Flip camera'))
  await early(blocked)
  assert.ok(app.says('Flip camera'))
  assert.ok(!app.says('Open Settings'))
  assert.equal(waiting.length, 0)

  await back()
  assert.ok(!app.says('Flip camera'))
})

test('a reply that arrives after leaving the camera page is dropped', async () => {
  await app.tap('CAMERA')
  const early = await next('request')
  await back()
  const { steps } = app.stats()!
  await early({ granted: true, canAskAgain: true })
  assert.equal(app.stats()!.steps, steps)
  assert.ok(!app.says('Flip camera'))

  await app.tap('CAMERA')
  const abandoned = await next('request')
  await back()
  await app.tap('CAMERA')
  const latest = await next('request')
  await abandoned({ granted: true, canAskAgain: true })
  assert.ok(!app.says('Flip camera'))
  await latest(blocked)
  assert.ok(app.says('Open Settings'))
  assert.equal(waiting.length, 0)
})
