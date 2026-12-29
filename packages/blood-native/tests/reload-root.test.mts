import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { buildScript } from '../tools/compile.mjs'
import { openProject, repository, syncProject } from '../tools/project.mjs'
import { fake, openExample } from './open.mts'

const folder = mkdtempSync(join(tmpdir(), 'blood-native-reload-root-'))

const write = (settings: string) => writeFileSync(join(folder, 'src/main.blood'), `namespace app

@derive(Eq, std.Json)
pub struct State { more: bool = false }

@derive(Eq)
pub enum Msg { More }

pub fn on(mut s: State, move msg: Msg, mut _: native.Cmds<Msg>) {
    match move msg {
        .More => { s.more = true }
    }
}

pub fn draw(s: State, mut v: native.View<Msg>) {
    ${settings}
    v.button("more", "More", .More, native.Style {})
    v.text("said", if s.more { "More" } else { "Less" }, native.Style {})
}
`)

cpSync(join(repository, 'template/src/package.blood'), join(folder, 'src/package.blood'))
writeFileSync(join(folder, 'package.json'), '{ "name": "reload-root" }')
write('v.on_press(.More)\n    v.action("more", "Show more", .More)\n    if s.more { v.hint("Shows more") }')
const app = await openExample(folder)

write('')
const project = openProject(folder)
await buildScript(project, syncProject(project))
const plain = readFileSync(join(project.work, 'app.js'), 'utf8')

after(() => {
  rmSync(folder, { recursive: true, force: true })
  setTimeout(() => process.exit(), 300)
})

const root = () => app.node((node) => node.view === 'RNCSafeAreaProvider')!

for (const os of ['ios', 'android']) {
  test(`${os}: what a save takes off the whole screen is gone after the reload`, async () => {
    fake.os = os
    const open = (source: string) => {
      app.reload(source)
      fake.runnables.main({ rootTag: 1 })
      return root()
    }
    const { props } = open(plain)
    const { tag } = open(app.source)
    await app.tap('More')
    assert.equal(root().props.accessible, true)
    assert.equal(root().props.accessibilityHint, 'Shows more')
    assert.deepEqual(root().props.accessibilityActions, [{ name: 'more', label: 'Show more' }])
    app.reload(plain)
    assert.equal(app.stats()?.reload, 'restored')
    assert.equal(root().tag, tag)
    assert.deepEqual(root().props, { ...props, accessibilityActions: [] })
  })
}
