import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { buildScript } from '../tools/compile.mjs'
import { openProject, repository, syncProject } from '../tools/project.mjs'
import type { FakeNode } from './fake-native.mts'
import { fake, openExample, wait } from './open.mts'

const APP = `namespace app

@derive(Eq, std.Json)
pub struct State {
    listen: bool = true
    big: bool = false
    count: u32 = 0
    first: str = ""
    width: f32 = 0.0
}

@derive(Eq)
pub enum Msg { Toggle, Font, Lines(native.TextLayout) }

pub fn on(mut s: State, move msg: Msg, mut _: native.Cmds<Msg>) {
    match move msg {
        .Toggle => { s.listen = !s.listen }
        .Font => { s.big = !s.big }
        .Lines(layout) => {
            s.count = layout.lines.len().to_u32()
            let first = layout.lines[0]
            s.first = first.text.clone()
            s.width = first.width
        }
    }
}

pub fn draw(s: State, mut v: native.View<Msg>) {
    v.col("page", native.Style { flex: 1.0 }) { v =>
        if s.listen {
            let size = if s.big { 30.0 } else { 15.0 }
            v.lines("paragraph", "one two three four", 2, native.Style { font_size: size })
            v.on_text_layout { move l => .Lines(l) }
        } else {
            v.text("paragraph", "one two three four", native.Style { font_size: 15.0 })
        }
        v.button("toggle", "Toggle", .Toggle, native.Style {})
        v.button("font", "Font", .Font, native.Style {})
        v.text("result", "\${s.count}:\${s.first}:\${s.width}", native.Style {})
    }
}
`

const LINES = [
  { text: 'one two', x: 0, y: 0, width: 100, height: 18, descender: 4, capHeight: 10, ascender: 14, xHeight: 7 },
  { text: 'three four', x: 0, y: 18, width: 120, height: 18, descender: 4, capHeight: 10, ascender: 14, xHeight: 7 },
]
const BIGGER = LINES.map((line) => ({ ...line, width: line.width * 2, height: 36, y: line.y * 2 }))

const app = await openExample('template')
let source = ''

before(async () => {
  const root = mkdtempSync(join(tmpdir(), 'blood-native-text-layout-'))
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || path.startsWith(join(repository, 'template/src')) })
  writeFileSync(join(root, 'src/main.blood'), APP)
  const project = openProject(root)
  const { hash } = syncProject(project)
  await buildScript(project, { hash })
  source = readFileSync(join(project.work, 'app.js'), 'utf8')
  app.reload(source)
  fake.runnables.main({ rootTag: 1 })
  await wait(20)
})

after(() => setTimeout(() => process.exit(), 300))

test('a paragraph asks Fabric for its lines only while a screen listens', async () => {
  fake.os = 'ios'
  app.reload(source)
  fake.runnables.main({ rootTag: 1 })
  await wait(20)
  const paragraph = () => app.node((node: FakeNode) => node.view === 'Paragraph' && node.children.some((child) => child.view === 'RawText' && child.props.text === 'one two three four'))!
  assert.equal(paragraph().props.onTextLayout, true)
  assert.equal(paragraph().props.numberOfLines, 2)
  assert.equal(paragraph().props.fontSize, 15)
  await app.tap('Toggle')
  assert.equal(paragraph().props.onTextLayout, undefined)
})

test('line events update the app at normal and doubled size, and unchanged lines do not redraw it', async () => {
  fake.os = 'ios'
  app.reload(source)
  fake.runnables.main({ rootTag: 1 })
  await wait(20)
  const paragraph = () => app.node((node: FakeNode) => node.view === 'Paragraph' && node.children.some((child) => child.view === 'RawText' && child.props.text === 'one two three four'))!
  const result = () => app.texts().join('|')
  app.fabric.send(paragraph(), 'topTextLayout', { lines: LINES })
  await wait(10)
  assert.ok(app.says('2:one two:100.0'), app.texts().join('|'))
  const commits = app.stats()!.commits
  app.fabric.send(paragraph(), 'topTextLayout', { lines: LINES })
  await wait(10)
  assert.equal(app.stats()!.commits, commits)
  await app.tap('Font')
  assert.equal(paragraph().props.fontSize, 30)
  app.fabric.send(paragraph(), 'topTextLayout', { lines: BIGGER })
  await wait(10)
  assert.ok(app.says('2:one two:200.0'), app.texts().join('|'))
  await app.tap('Toggle')
  assert.equal(paragraph().props.onTextLayout, undefined)
  const before = result()
  app.fabric.send(paragraph(), 'topTextLayout', { lines: BIGGER })
  await wait(10)
  assert.equal(result(), before)
})
