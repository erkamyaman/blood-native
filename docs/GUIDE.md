# Guide

How to write an app with Blood Native. Every example on this page is compiled by `npm run test:docs`, so it matches the library in this repository.

You need only a little Blood to start: structs, enums, `match` and closures. `blood guide` prints the language guide.

[The shape of an app](#the-shape-of-an-app) · [Layout](#layout-and-text) · [Style](#style) · [Presses](#presses) · [Fields](#fields-and-switches) · [Pictures](#pictures) · [Lists](#scrolling-and-lists) · [Screens](#screens) · [Outside world](#the-outside-world) · [Expo modules](#expo-modules) · [Motion](#motion) · [Saving](#saving) · [Tests](#tests) · [Release](#release)

<!-- blood
@derive(Eq, std.Json)
pub struct State {
    name: str = ""
    news: bool = false
    busy: bool = false
    failed: bool = false
    adding: bool = false
    open: i64 = -1
    seconds: u64 = 0
    power: str = ""
    people: Vec<str> = []
}

@derive(Eq)
pub enum Msg {
    Name(str)
    News(bool)
    Loaded(bool, str)
    Power(str)
    Found(bool, str)
    Open(u64)
    Share(u64)
    Refresh
    Tick
    Hide
    Opened
    Add
    Cancel
    Close
    Save
    Remove
    Keep
}

const BLOOD: native.Color = native.rgb(0xC4122F)
const CARD: native.Color = native.rgb(0xFFFFFF)
const BUTTON: native.Style = native.Style { padding: 16.0, radius: 14.0, background: BLOOD, color: native.WHITE }

pub fn on(mut s: State, move msg: Msg, mut cmds: native.Cmds<Msg>) {}
pub fn draw(s: State, mut v: native.View<Msg>) {}
-->

## The shape of an app

An app has four parts, all in `src/`:

| Part | What it is |
| --- | --- |
| `State` | Everything the app remembers. |
| `Msg` | Everything that can happen. |
| `on` | Changes the state when something happens. |
| `draw` | Describes the screen for a state. |

```blood
namespace app

@derive(Eq, std.Json)
pub struct State { count: i64 = 0 }

@derive(Eq)
pub enum Msg { Less, More }

pub fn on(mut s: State, move msg: Msg, mut cmds: native.Cmds<Msg>) {
    match move msg {
        .Less => { s.count -= 1 }
        .More => { s.count += 1 }
    }
}

pub fn draw(s: State, mut v: native.View<Msg>) {
    v.col("page", native.Style { flex: 1.0, justify: .Center, padding: 24.0, gap: 12.0 }) { v =>
        v.text("count", "${s.count}", native.Style { font_size: 64.0, weight: .Bold })
        v.button("more", "More", .More, native.Style { padding: 16.0 })
        v.button("less", "Less", .Less, native.Style { padding: 16.0 })
    }
}

test "more, then less" {
    let t = native.Test.open<State, Msg>(State {}, draw, on)
    t.tap("page/more")
    t.tap("page/more")
    t.tap("page/less")
    assert t.text("page/count") == "1"
}
```

`draw` runs again after every message. It never touches the screen. It makes a list of views, Blood Native compares that list with the last one, and only what changed goes to the phone.

**Keys.** The first argument of a view is its key. It must differ from the keys of its neighbours. The keys from the top down make the view's path, like `page/more`. A view that keeps its path keeps its native view, so its scroll position and keyboard focus survive the next draw. Tests and commands find views by path too.

**Names.** Blood Native looks for `State`, `Msg`, `on` and `draw` in the package `src/package.blood` names. An app that can't start from `State {}` adds `pub fn init() -> State`.

## Layout and text

Views are flexbox, as in React Native. A `col` puts its children below each other, a `row` beside each other and centred. Numbers are points.

```blood
v.row("card", native.Style { gap: 12.0, padding: 16.0, radius: 16.0, background: CARD }) { v =>
    v.space("dot", native.Style { width: 10.0, height: 10.0, radius: 5.0, background: BLOOD })
    v.col("words", native.Style { flex: 1.0, gap: 2.0 }) { v =>
        v.text("name", s.name, native.Style { font_size: 17.0, weight: .Semibold })
        v.lines("about", "This one is cut after two lines.", 2, native.Style { font_size: 15.0 })
        v.rich("mixed", native.Style { font_size: 15.0 }) { v =>
            v.raw("a", "Bold words ")
            v.span("b", "inside a line", native.Style { weight: .Bold })
        }
    }
}
```

`v.env` holds the platform, the window size, dark mode, the font scale, the keyboard's height, `reduce_motion` and the safe edges (`top`, `right`, `bottom`, `left`). Add `v.env.top` yourself on a page without a navigation bar.

## Style

A `Style` is a plain value. Keep the ones you reuse as constants. Spread the base last:

```blood
const TITLE: native.Style = native.Style { font_size: 30.0, line_height: 36.0, weight: .Bold }

priv fn heading(mut v: native.View<Msg>, text: str, note: str) {
    v.text("heading", text, TITLE)
    v.text("note", note, native.Style { color: v.ink().fade(0.6) })
}
```

- **Colors** are `native.rgb(0xC4122F)`. `color.fade(0.5)` makes one see-through and `a.mix(b, 0.3)` blends two.
- **Dark mode** works by itself until you choose colors. Text is black on a white page, or white on a dark one. `v.ink()` and `v.paper()` are those two colors. For your own, ask `v.env.dark`. The screen is drawn again when it changes.
- **Fonts** are `.System`, `.Rounded`, `.Serif`, `.Mono`, `.Condensed`, or `v.font("Georgia")` for another font the phone has.
- **Edges:** `padding`, `padding_x`, `padding_top` and so on. `margin` and `radius` work the same way.
- **Also there:** borders, shadows, a gradient (`background` and `gradient_to`), `opacity`, `move_x`, `move_y`, `scale`, `rotate`, `position: .Absolute` and `z`. [style.blood](../blood/native/style.blood) lists every field.

## Presses

```blood
v.button("save", "Save", .Save, BUTTON)

v.row("story", native.Style { padding: 16.0, press_opacity: 0.5 }) { v =>
    v.on_press(.Open(7))
    v.on_long_press(.Share(7))
    v.role(.Link)
    v.text("title", "Any view can be pressed", native.Style { font_size: 17.0 })
}
```

`press_opacity`, `press_scale` and `press_background` apply while a finger is on the view, and `v.pressed()` tells you the same thing for anything else. `v.role` and `v.label` are what a screen reader says. A view that can be pressed is a button to it, unless you give it another role.

## Fields and switches

```blood
v.field("name", s.name, native.Field { placeholder: "Your name", capitalize: .Words, return_key: .Done, autofocus: true }, native.Style { height: 52.0, padding_x: 14.0, radius: 12.0, background: CARD }) { move t => .Name(move t) }
v.on_submit(.Save)

v.switch("news", s.news, BLOOD) { on => .News(on) }
```

A field shows what is in the state. To limit or change what people type, change it in `on`. The placeholder is a lighter shade of the text color, unless you set `placeholder_color`. `v.on_submit` belongs to the field right above it, and `v.focused("name")` says if the field has the keyboard.

`native.Field` has more:

- `secure` hides what is typed, for a password.
- `multiline` lets the text have more than one line. The return key then starts a new line and `on_submit` is not sent.
- `max_length` is the most characters the field takes. `0` means no limit.
- `editable: false` shows the text, but nobody can change it.
- `autocorrect: false` turns the phone's corrections off, for a user name or a code.
- `keep_focus` leaves the keyboard open after the return key, to add one thing after another.

```blood
v.field("password", s.name, native.Field { placeholder: "Password", secure: true, capitalize: .None, autocorrect: false }, native.Style { height: 52.0 }) { move t => .Name(move t) }
```

## Pictures

`v.spinner("wait", BLOOD)` is the phone's own turning wheel. With `native.CLEAR` as the color it keeps the phone's color.

```blood
v.image("photo", "https://example.com/photo.jpg", .Cover, native.Style { aspect: 1.5, radius: 12.0 })
v.image("map", "asset:map.png", .Contain, native.Style { height: 120.0 })
```

`asset:map.png` is the file `assets/map.png`. Add `map@2x.png` and `map@3x.png` next to it for sharper screens.

## Scrolling and lists

`v.scroll` draws everything in it. `v.list` draws only the rows on screen and a few around them, so it can be as long as you like. Its rows all have the same height.

```blood
v.refresh("pull", s.busy, BLOOD, .Refresh) { v =>
    v.list("people", s.people.len(), 64.0, native.Style { padding_x: 20.0 }) { v, i =>
        v.row("person", native.Style { height: 64.0 }) { v =>
            v.on_press(.Open(i))
            v.text("name", s.people[i], native.Style { font_size: 17.0 })
        }
    }
}
```

A row's path has its number in it: `pull/people/3/person`. For a sideways strip use `v.strip`, and `v.scroll_with` takes `ScrollOptions` for paging, snapping and hidden bars:

```blood
v.strip("days", native.Style { gap: 8.0, padding_x: 20.0 }, native.ScrollOptions { bars: false, snap: 128.0 }) { v =>
    for i in 0..7 { v.space("$i", native.Style { width: 120.0, height: 80.0, radius: 12.0, background: CARD }) }
}
```

`ScrollOptions` also has:

- `bounce: false` stops the page at its end on iOS instead of letting it spring back.
- `fast` makes a flick stop sooner, which suits a strip that snaps.
- `dismiss_keyboard: false` keeps the keyboard open while the page moves. Otherwise dragging the page can close it.
- `adjust_insets` lets iOS add the space for the safe edges and the bars.

## Screens

A screen is open because you draw it. `v.stack` turns that into the platform's own navigation: `UINavigationController` on iOS, fragments and a toolbar on Android.

```blood
v.stack("nav") { v =>
    v.screen("home", native.Screen { title: "People", large_title: true, right: "Add", tint: BLOOD }) { v =>
        v.on_right(.Add)
        v.scroll("page", native.Style { padding: 20.0 }) { v => v.text("hi", "Hello", native.Style {}) }
    }
    if s.open >= 0 {
        v.screen("person", native.Screen { title: "Person" }) { v =>
            v.on_back(.Close)
            v.text("name", s.people[s.open.to_u64()], native.Style { font_size: 30.0 })
        }
    }
    if s.adding {
        v.screen("add", native.Screen { presentation: .Sheet, half: true }) { v =>
            v.on_back(.Cancel)
            v.button("save", "Save", .Save, BUTTON)
        }
    }
}
```

`on_back` is sent for the back button, the swipe, Android's back gesture and a sheet that is pulled down. Your `on` then changes the state so the screen is not drawn any more. `presentation` is `.Push`, `.Modal`, `.Sheet` or `.FullScreen`.

`left` puts a button on the left of the bar, and `v.on_left` is its message, like `right` and `v.on_right`. `title_color` is the color of the title. `header: false` leaves the bar out.

```blood
v.stack("steps") { v =>
    v.screen("first", native.Screen { title: "New person", left: "Cancel", right: "Save", title_color: BLOOD }) { v =>
        v.on_left(.Cancel)
        v.on_right(.Save)
        v.status_bar(.Dark)
    }
}
```

`v.status_bar(.Light)` makes the clock and the battery at the top of the phone white, for a dark page, and `.Dark` makes them black. Without it they follow dark mode.

The bar has the color of the page, or the one you give as `bar`. If the first thing in a screen is a scroll view or a list, the page slides under the bar on iOS, and from iOS 26 the bar is glass. `cmds.scroll_to` with `0.0` goes to the top of the page, just below the bar.

## The outside world

Work that answers later is declared in `draw`, like a view. It starts when it first appears. When you stop drawing it, it is cancelled, and a request that is still running is aborted.

```blood
if s.busy {
    v.fetch("people", native.Request { url: "https://example.com/people.json" }) { move r => .Loaded(r.ok, r.body.clone()) }
}
if s.adding { v.every("tick", 1000.0, .Tick) }
if s.failed { v.after("hide", 3000.0, .Hide) }
v.on_open(.Opened)
```

Things that just happen are commands. `on` gives them to `cmds`:

```blood
cmds.haptic(.Success)
cmds.focus("nav/add/name")
cmds.blur()
cmds.scroll_to("nav/home/page", 0.0)
cmds.open_url("https://example.com")
cmds.share("Some text or a link")
cmds.after(300.0, .Hide)
cmds.log("${s.people.len()} people")
cmds.ask("Remove this person?", "You can't undo this.", [
    native.Choice<Msg> { label: "Keep", msg: .Keep, cancel: true }
    native.Choice<Msg> { label: "Remove", msg: .Remove, danger: true }
])
```

`cmds.send(.Hide)` sends another message, which `on` gets right after this one.

`cmds.log` prints in the terminal where `npx expo start` runs, and in the browser's console.

`v.clock()` is the time on the phone, in its own time zone, with `year`, `month`, `day`, `hour`, `minute`, `second` and `weekday`. It is read when the screen is drawn, so use `v.every` for a clock that runs. `v.clock_at(ms)` does the same for a time you saved. In `on` there are `cmds.clock()`, and `cmds.time()` for the milliseconds to save.

```blood
let now = v.clock()
v.text("time", if now.minute < 10 { "${now.hour}:0${now.minute}" } else { "${now.hour}:${now.minute}" }, native.Style { tabular: true })
```

Use `std.json.decode` for what comes back:

```blood
priv fn names(body: str) -> Vec<str> { std.json.decode<Vec<str>>(body) catch { _ => [] } }
```

## Expo modules

Any Expo module can be called by name. Install it as usual (`npx expo install expo-battery`), then give the module's native name, the method and its arguments as a JSON list:

```blood
v.call("power", "ExpoBattery", "getBatteryLevelAsync", "[]") { move r => .Power(r.body.clone()) }
```

`r.body` is the answer as JSON. The native name is the one in the package's `requireNativeModule` call. If the app doesn't have the module, `r.ok` is `false` and `r.body` says so. `cmds.call` does the same when you don't need the answer. `cmds.copy_text` needs `expo-clipboard`.

For anything else, add a module of your own in JavaScript. Make `index.js`, and set `"main": "index.js"` in `package.json`:

```js
import { services } from 'blood-native'
import 'blood-native/entry'

services.add('dice', { roll: (sides) => 1 + Math.floor(Math.random() * sides) })
```

## Motion

`v.spring` returns the value for this moment and keeps the screen drawing until it rests. The first argument is a key, the second is where it should go.

```blood
let open = v.spring("open", if s.adding { 1.0 } else { 0.0 }, native.SNAPPY)
v.col("panel", native.Style { opacity: open, move_y: (1.0 - open) * 40.0 }) { v =>
    v.text("hi", "Hello", native.Style {})
}
```

There are `native.SMOOTH`, `native.SNAPPY` and `native.BOUNCY`, or give your own `native.Motion { stiffness: 300.0, damping: 20.0 }`. `v.spring_from` starts somewhere else the first time. With "Reduce motion" on, springs jump to the end.

`cmds.animate()` asks the system to animate the next change of layout, such as a row that goes away. A screen that opens or closes in the same step keeps its own animation.

## Saving

`cmds.save` keeps a text under a name, in a file in the app's own folder. `storage` reads it back:

```blood
if s.busy { v.call("load", "storage", "get", "[\"people\"]") { move r => .Found(r.ok, r.body.clone()) } }
```

```blood
cmds.save("people", std.json.encode(s.people))
```

`@derive(std.Json)` on `State` is for hot reload. It lets the app keep its state when you save a file.

## Tests

Tests run on your computer, in Blood, against the real view tree. `blood-native test` runs them.

```blood
test "adding a person" {
    let t = native.Test.open<State, Msg>(State { adding: true }, draw, on)
    assert t.app.state.adding
    assert !t.has("nav/person")
}
```

| Call | What it does |
| --- | --- |
| `tap`, `press`, `release` | Touch the view at a path |
| `type_text`, `submit`, `flip`, `focus`, `blur` | Use a field or a switch |
| `back`, `swipe_back`, `pull`, `scroll_to` | Move around |
| `wait(ms)`, `settle()` | Let timers and springs run |
| `reply(module, status, body)` | Answer a call or a request (`"http"`, `"storage"`) |
| `called(module, method)` | The arguments of the last call |
| `has`, `text`, `prop`, `sketch` | Look at the screen |

`Test.open_in` takes an `Env`, for dark mode, Android or a small phone.

## Release

```sh
npx expo run:ios --configuration Release
npx expo run:android --variant release
```

A release build compiles your Blood code to machine code for the phone and links it into the app. The JavaScript bundle also holds a second copy, for one case: an update sent over the air changes the bundle but not the library inside the app. When the two don't match, the app runs the copy from the bundle.

`package.json` can choose:

```json
{ "blood-native": { "app": "src", "engine": "auto" } }
```

| `engine` | Runs in development | Runs in release |
| --- | --- | --- |
| `auto` | JavaScript copy | Native library, or the JavaScript copy after an update over the air |
| `native` | Native library until you save a change, then the JavaScript copy | Native library only, and a smaller bundle |
| `javascript` | JavaScript copy | JavaScript copy |
