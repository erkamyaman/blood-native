import UIKit
import AVFoundation

func settle() {
    RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.05))
}

func descendants(_ view: UIView) -> [UIView] {
    [view] + view.subviews.flatMap(descendants)
}

let root = UIView(frame: CGRect(x: 0, y: 0, width: 430, height: 932))
do {
    let engine = Engine()
    engine.setFramesActive(false)
    engine.setFramesActive(true)
    precondition(!engine.framesRunning)
    engine.setFramesActive(false)
    engine.requestFrame()
    precondition(!engine.framesRunning)
    engine.setFramesActive(true)
    precondition(engine.framesRunning)
    engine.setFramesActive(false)
    precondition(!engine.framesRunning)
    engine.setFramesActive(true)
    precondition(engine.framesRunning)
}
let engine = Engine()
let modules = Modules(engine: engine, root: root)
let renderer = Renderer(root: root, engine: engine)
engine.onChange = { renderer.render() }
if let font = Bundle.main.url(forResource: "Anton", withExtension: "ttf") {
    CTFontManagerRegisterFontsForURL(font as CFURL, .process, nil)
}
engine.start(root)
settle()

func nodes(_ roots: [Node]) -> [Node] {
    roots.flatMap { [$0] + nodes($0.children) }
}

func button(_ title: String) -> UIButton? {
    descendants(root).compactMap { $0 as? UIButton }.last { $0.accessibilityLabel == title }
}

func has(_ text: String) -> Bool {
    descendants(root).contains { ($0 as? UILabel)?.text == text && $0.bounds.width > 0 && $0.bounds.height > 0 }
}

func tap(_ title: String) {
    precondition(has(title), "Missing \(title)")
    precondition(renderer.tap(title))
    settle()
}

func dismiss(_ title: String) {
    guard let control = button(title) else { fatalError("Missing \(title)") }
    control.sendActions(for: .primaryActionTriggered)
    settle()
}

precondition(tourPath("M0 0L10 0L10 10ZM20 20l5 0")?.currentPoint == CGPoint(x: 25, y: 20))
precondition(tourPath("M0,0 5,0 5,5Z")?.bounds.size == CGSize(width: 5, height: 5))
precondition(tourPath("M0 0Z5 5") == nil)
let film = FilmView()
let layer = film.layer as! AVPlayerLayer
let source = #"[0,[{"uri":"file:///tmp/fixture.mp4"}]]"#
for replacement: [String: Any] in [[:], ["player": NSNull()], ["player": "invalid"]] {
    film.configure(props: ["player": source]) { _, _ in }
    precondition(layer.player != nil)
    film.configure(props: replacement) { _, _ in }
    precondition(layer.player == nil)
}

func checkCoverOverlay() {
    let hero = BNNodeNew()!
    defer { BNNodeFreeRecursive(hero) }
    BNNodeStyleSetAlignItems(hero, .center)
    BNNodeStyleSetJustifyContent(hero, .center)
    let film = BNNodeNew()!
    let drip = BNNodeNew()!
    for (index, layer) in [film, drip].enumerated() {
        BNNodeStyleSetWidth(layer, 320)
        BNNodeStyleSetHeight(layer, 180)
        BNNodeInsertChild(hero, layer, index)
    }
    BNNodeStyleSetPositionType(drip, .absolute)
    BNNodeCalculateLayout(hero, 400, 700, .LTR)
    for layer in [film, drip] {
        precondition(BNNodeLayoutGetLeft(layer) == 40 && BNNodeLayoutGetTop(layer) == 260, "Cover layers should overlap")
    }
    BNNodeStyleSetPosition(drip, .top, 10)
    BNNodeCalculateLayout(hero, 400, 700, .LTR)
    precondition(BNNodeLayoutGetTop(drip) == 10 && BNNodeLayoutGetTop(film) == 260)
}

final class OrderProbe: UIView {
    var moves = 0
    override func bringSubviewToFront(_ view: UIView) {
        moves += 1
        super.bringSubviewToFront(view)
    }
}

func checkOrder() {
    let parent = OrderProbe()
    let a = UIView(), b = UIView(), overlay = UIView()
    parent.addSubview(a)
    parent.addSubview(b)
    Renderer.order([a, b], in: parent)
    precondition(parent.moves == 0)
    Renderer.order([b, a], in: parent)
    precondition(parent.subviews == [b, a])
    parent.addSubview(overlay)
    Renderer.order([a, b], in: parent)
    precondition(parent.subviews == [overlay, a, b])
    parent.moves = 0
    Renderer.order([a, b], in: parent)
    precondition(parent.moves == 0)
}

func checkMountedFrames() {
    let parent = engine.roots[0]
    let row = Node(id: 900021, kind: "View")
    let child = Node(id: 900022, kind: "View")
    let sibling = Node(id: 900023, kind: "View")
    row.props = ["position": "absolute", "width": 150, "height": 88]
    child.props = ["width": "50%", "height": 30]
    sibling.props = ["position": "absolute", "width": 40, "height": 15]
    row.children = [child]
    parent.children.append(contentsOf: [row, sibling])
    defer {
        parent.children.removeLast(2)
        renderer.render()
    }
    renderer.render()
    let rowView = descendants(root).first { $0.accessibilityIdentifier == "bn-900021" }!
    let childView = rowView.subviews.first!
    let siblingView = descendants(root).first { $0.accessibilityIdentifier == "bn-900023" }!
    precondition(!rowView.autoresizesSubviews)
    for width in [150, 110, 150] {
        row.props["width"] = width
        child.props["transform"] = width == 110 ? CGAffineTransform(scaleX: 2, y: 2) : nil
        renderer.render()
        precondition(rowView.bounds.size == CGSize(width: width, height: 88))
        precondition(childView.bounds.size == CGSize(width: width / 2, height: 30))
        precondition(childView.transform.a == (width == 110 ? 2 : 1))
        precondition(siblingView.bounds.size == CGSize(width: 40, height: 15))
    }
}

func checkRepaint() {
    let node = engine.roots[0]
    let view = root.subviews.first!
    let saved = node.props
    let original = view.backgroundColor
    let transform = view.transform
    let alpha = view.alpha
    node.props["backgroundColor"] = UInt32(0xFF00FF00)
    node.props["opacity"] = 0.5
    node.props["transform"] = CGAffineTransform(translationX: 4, y: 2)
    precondition(!renderer.repaint([node, Node(id: node.id, kind: node.kind)]))
    precondition(view.alpha == alpha)
    precondition(renderer.repaint([node]))
    precondition(view.alpha == 0.5 && view.transform.tx == 4 && view.backgroundColor != original)
    node.props = saved
    precondition(renderer.repaint([node]))
    precondition(view.alpha == alpha && view.transform == transform && view.backgroundColor == original)
    root.bounds.size.width += 1
    precondition(!renderer.repaint([node]))
    root.bounds.size.width -= 1
}

func checkLabelReuse() {
    let parent = engine.roots[0]
    func append(_ id: Int, _ value: String) -> UILabel {
        let text = Node(id: id + 1, kind: "RawText")
        text.props["text"] = value
        let paragraph = Node(id: id, kind: "Paragraph")
        paragraph.children = [text]
        parent.children.append(paragraph)
        renderer.render()
        return descendants(root).compactMap { $0 as? UILabel }.first { $0.text == value }!
    }
    let old = append(900001, "Old title")
    let raw = parent.children.last!.children[0]
    for value in ["New value", "Old title"] {
        raw.props["text"] = value
        renderer.render()
        precondition(old.text == value, "Retained paragraph must reflect raw text edits")
    }
    root.bounds.size.width += 1
    renderer.render()
    precondition(old.clipsToBounds, "Unchanged text should still clip after a resize")
    root.bounds.size.width -= 1
    old.accessibilityHint = "Old hint"
    parent.children.removeLast()
    renderer.render()
    precondition(old.superview == nil && old.attributedText == nil && old.accessibilityHint == nil)
    let next = append(900003, "New title")
    precondition(next === old && next.accessibilityIdentifier == "bn-900003")
    precondition(next.accessibilityHint == nil && next.text == "New title")
    parent.children.removeLast()
    renderer.render()
}

func checkVoiceOver() {
    let parent = engine.roots[0]
    let choice = Node(id: 900041, kind: "View")
    choice.props = ["accessible": true, "accessibilityRole": "button", "accessibilityLabel": "Ada",
                    "accessibilityState": ["selected": true, "disabled": true]]
    let caption = Node(id: 900042, kind: "Paragraph")
    let text = Node(id: 900043, kind: "RawText")
    text.props["text"] = "Choose"
    caption.children = [text]
    choice.children = [caption]
    parent.children.append(choice)
    defer {
        parent.children.removeLast()
        renderer.render()
    }
    renderer.render()
    let view = descendants(root).first { $0.accessibilityIdentifier == "bn-900041" }!
    precondition(view.isAccessibilityElement && view.accessibilityLabel == "Ada")
    precondition(view.accessibilityTraits.contains([.button, .selected, .notEnabled]))
    choice.props["accessibilityLabel"] = nil
    renderer.render()
    precondition(view.accessibilityLabel == "Choose")
    text.props["text"] = "Chosen"
    renderer.render()
    precondition(view.accessibilityLabel == "Chosen")
    choice.props["accessibilityState"] = ["disabled": false]
    for (name, trait) in [("link", UIAccessibilityTraits.link), ("header", .header), ("image", .image)] {
        choice.props["accessibilityRole"] = name
        choice.needsUpdate = true
        renderer.render()
        precondition(view.accessibilityTraits == trait)
    }
    choice.props = [:]
    choice.needsUpdate = true
    renderer.render()
    precondition(!view.isAccessibilityElement && view.accessibilityTraits.isEmpty)
}

checkVoiceOver()
checkOrder()
checkMountedFrames()
checkRepaint()
if !UIAccessibility.isVoiceOverRunning { checkLabelReuse() }
checkCoverOverlay()
tap("Explore demos")
let pages = ["LIQUID", "PULSE", "CARDS", "SPRINGS", "CONTROLS", "SHEETS", "TABS", "SCREENS", "HAPTICS", "LISTS", "FEED", "STYLE", "EVENTS", "VIDEO", "CAMERA", "PLACES", "BENCHMARKS", "GALLERY", "PLAYGROUND", "REPRO"]
func menuCovered() -> Bool {
    var current = descendants(root).first { ($0 as? UILabel)?.text == "LIQUID" }
    precondition(current != nil)
    while let view = current {
        if view.accessibilityElementsHidden { return true }
        current = view.superview
    }
    return false
}

for title in pages {
    precondition(button("Back") == nil)
    tap(title)
    precondition(button("Back") != nil, "Could not open \(title)")
    if title == "VIDEO" { precondition(menuCovered(), "Covered menu still accessible") }
    switch title {
    case "LIQUID": precondition(descendants(root).contains { $0 is LiquidView })
    case "BENCHMARKS":
        tap("Append")
        precondition(has("Append 1,000 to 10,000 rows"))
        tap("Animate")
        precondition(has("Animate 3,480 views"))
        tap("Run locally")
        for size in ["100 cells", "400 cells"] {
            tap(size)
            let deadline = Date(timeIntervalSinceNow: 8)
            while !has("\(size) × 32 updates") && Date() < deadline { settle() }
            precondition(has("\(size) × 32 updates"))
            let result = descendants(root).compactMap { ($0 as? UILabel)?.text }.first { $0.hasSuffix(" ms total") }
            precondition(result != nil)
            print(size, result!)
        }
        tap("Recorded results")
        precondition(has("Animate 3,480 views"))
    case "GALLERY":
        tap("BLOOM")
        precondition(descendants(root).compactMap { $0 as? UILabel }.filter { $0.text == "BLOOM" }.count == 2)
    case "PLAYGROUND":
        let input = descendants(root).compactMap { $0 as? UITextField }.first!
        input.text = "Plasma"
        input.sendActions(for: .editingChanged)
        settle()
        precondition(has("Plasma"))
        tap("Reset")
        precondition(has("Hello, Blood"))
    case "REPRO":
        for step in ["Add", "Coupon", "Coupon", "Remove", "Minimize failure"] { tap(step) }
        precondition(has("4 taps reduced to 3"))
        tap("Try fix")
        RunLoop.main.run(until: Date(timeIntervalSinceNow: 2))
        precondition(has("Passed · Coupon cleared"))
    case "PULSE":
        tap("Morph")
        precondition(has("IRIS"))
    case "SPRINGS": tap("Jump")
    case "CONTROLS":
        let name = descendants(root).compactMap { $0 as? UITextField }.first!
        let field = nodes(engine.roots).first { $0.kind == "TextInput" }!
        for (mode, expected) in [("none", UITextAutocapitalizationType.none), ("characters", .allCharacters), ("sentences", .sentences), ("words", .words)] {
            field.props["autoCapitalize"] = mode
            renderer.render()
            precondition(name.autocapitalizationType == expected)
        }
        let label = descendants(root).compactMap { $0 as? UILabel }.first { $0.text == "Your name" }!
        let paragraph = nodes(engine.roots).first { label.accessibilityIdentifier == "bn-\($0.id)" }!
        let saved = paragraph.props
        let originalText = label.attributedText!
        renderer.render()
        precondition(label.attributedText === originalText)
        paragraph.props["letterSpacing"] = 4
        renderer.render()
        precondition(label.attributedText?.attribute(.kern, at: 0, effectiveRange: nil) as? CGFloat == 4)
        paragraph.props = saved
        renderer.render()
        precondition(label.attributedText == originalText)
        paragraph.props["lineHeight"] = 50
        renderer.render()
        let style = label.attributedText?.attribute(.paragraphStyle, at: 0, effectiveRange: nil) as? NSParagraphStyle
        precondition(style?.minimumLineHeight == 50 && style?.maximumLineHeight == 50)
        precondition(abs(label.bounds.height - 50) < 1)
        for limit in [2, 1, 0] {
            paragraph.props["numberOfLines"] = limit
            renderer.render()
            let mode = label.attributedText?.attribute(.paragraphStyle, at: 0, effectiveRange: nil) as? NSParagraphStyle
            precondition(mode?.lineBreakMode == (limit > 0 ? .byTruncatingTail : .byWordWrapping))
        }
        paragraph.props = saved
        renderer.render()
        name.text = "Ada"
        name.sendActions(for: .editingChanged)
        settle()
        precondition(has("Ada") && name.text == "Ada")
        tap("AB+")
        let badge = descendants(root).compactMap { $0 as? UILabel }.first { $0.text == "Ada" }!.superview!
        func badgeHas(_ text: String) -> Bool {
            badge.subviews.contains { ($0 as? UILabel)?.text == text }
        }
        precondition(badgeHas("AB+") && !has("Blood type pending"))
        let toggle = descendants(root).compactMap { $0 as? UISwitch }.first!
        precondition(toggle.frame.width > 0 && toggle.superview!.bounds.contains(toggle.frame))
        toggle.isOn = false
        toggle.sendActions(for: .valueChanged)
        settle()
        precondition(!toggle.isOn && !badgeHas("AB+") && has("AB+"))
        tap("Reset")
        precondition(name.text == "" && toggle.isOn && has("Your name") && badgeHas("Blood type pending"))
    case "SHEETS":
        tap("Open the sheet")
        precondition(has("Hello"))
        dismiss("Close")
        precondition(!has("Hello"))
    case "TABS":
        tap("Add one")
        precondition(has("1"))
        let bar = descendants(root).compactMap { $0 as? UITabBar }.first!
        bar.delegate?.tabBar?(bar, didSelect: bar.items![1])
        settle()
        precondition(!has("Add one"))
    case "SCREENS":
        let back = button("Back")!.superview!
        let screen = nodes(engine.roots).first { back.accessibilityIdentifier == "bn-\($0.id)" }!
        let header = screen.children.first { $0.kind == "RNSScreenStackHeaderConfig" }!
        let saved = header.props
        header.props["hidden"] = true
        renderer.render()
        precondition(button("Back") == nil && !(back.gestureRecognizers ?? []).contains { $0 is UIScreenEdgePanGestureRecognizer })
        header.props = saved
        renderer.render()
        precondition(button("Back") != nil && (back.gestureRecognizers ?? []).filter { $0 is UIScreenEdgePanGestureRecognizer }.count == 1)
        tap("Deeper")
        precondition(has("2"))
        dismiss("Back")
        precondition(!has("2"))
    case "HAPTICS": tap("LIGHT")
    case "LISTS":
        tap("ROW 5000")
        precondition(has("5000"))
    case "FEED": precondition(has("1"))
    case "STYLE": tap("Next")
    case "PLACES": precondition(has("Drag the map. Tap a drop."))
    case "VIDEO":
        guard let film = descendants(root).first(where: { $0 is FilmView }) else { fatalError("Missing player") }
        precondition(film.bounds.width > 0 && film.bounds.height > 0)
        precondition(abs(film.bounds.width - film.bounds.height * 16 / 9) < 2, "Expected a visible 16:9 player")
        let surface = film.layer as! AVPlayerLayer
        renderer.stopMedia()
        precondition(surface.player == nil)
    default: break
    }
    dismiss("Back")
    if title == "VIDEO" { precondition(!menuCovered()) }
    precondition(button("Back") == nil, "Could not close \(title)")
    print("Passed \(title)")
}
