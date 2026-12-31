import UIKit

private typealias Props = [String: Any]

private extension Dictionary where Key == String, Value == Any {
    func number(_ key: String, _ fallback: CGFloat = 0) -> CGFloat {
        (self[key] as? NSNumber).map { CGFloat($0.doubleValue) } ?? fallback
    }

    func flag(_ key: String, _ fallback: Bool = false) -> Bool { self[key] as? Bool ?? fallback }
    func string(_ key: String) -> String { self[key] as? String ?? "" }

    func tint(_ key: String) -> UIColor? {
        guard let color = self[key] as? UInt32 else { return nil }
        func part(_ shift: Int) -> CGFloat { CGFloat(color >> shift & 255) / 255 }
        return UIColor(red: part(16), green: part(8), blue: part(0), alpha: part(24))
    }

    var font: UIFont {
        let size = number("fontSize", 14)
        let weight: UIFont.Weight = ["300": .light, "500": .medium, "600": .semibold, "700": .bold, "800": .heavy, "900": .black][string("fontWeight")] ?? .regular
        let name = string("fontFamily")
        if name == "ui-monospace" { return .monospacedSystemFont(ofSize: size, weight: weight) }
        if !name.isEmpty, let font = UIFont(name: name, size: size) { return font }
        return .systemFont(ofSize: size, weight: weight)
    }

    var alignment: NSTextAlignment {
        ["center": .center, "right": .right, "justify": .justified][string("textAlign")] ?? .natural
    }
}

private final class Words: UILabel {
    var padding = UIEdgeInsets.zero

    private struct TextStyle: Equatable {
        let font: UIFont
        let color: UIColor
        let lines: Int
        let alignment: NSTextAlignment
        let height: CGFloat
        let spacing: CGFloat
    }

    private var style: TextStyle?
    private var sizes: [Float: BNSize] = [:]
    private var measuredTraits: UITraitCollection?

    func recycle() {
        attributedText = nil
        accessibilityLabel = nil
        accessibilityHint = nil
        accessibilityIdentifier = nil
        sizes.removeAll(keepingCapacity: true)
        layer.removeAllAnimations()
    }

    func configure(_ value: String, _ p: Props) {
        let next = TextStyle(font: p.font, color: p.tint("color") ?? .label, lines: Int(p.number("numberOfLines")),
                             alignment: p.alignment, height: p.number("lineHeight"), spacing: p.number("letterSpacing"))
        clipsToBounds = true
        if style == next && attributedText?.string.utf8.elementsEqual(value.utf8) == true { return }
        sizes.removeAll(keepingCapacity: true)
        style = next
        self.font = next.font
        self.textColor = next.color
        self.numberOfLines = next.lines
        self.textAlignment = next.alignment
        let paragraph = NSMutableParagraphStyle()
        paragraph.alignment = self.textAlignment
        paragraph.lineBreakMode = self.numberOfLines > 0 ? .byTruncatingTail : .byWordWrapping
        let leading = next.height
        var attributes: [NSAttributedString.Key: Any] = [.kern: next.spacing, .paragraphStyle: paragraph]
        if leading > 0 {
            paragraph.minimumLineHeight = leading
            paragraph.maximumLineHeight = leading
            attributes[.baselineOffset] = (leading - self.font.lineHeight) / 2
        }
        self.attributedText = NSAttributedString(string: value, attributes: attributes)
    }

    override func drawText(in rect: CGRect) {
        super.drawText(in: rect.inset(by: padding))
    }

    func measured(_ width: Float) -> BNSize {
        if measuredTraits != traitCollection {
            measuredTraits = traitCollection
            sizes.removeAll(keepingCapacity: true)
        }
        if let known = sizes[width] { return known }
        let bound = width.isFinite ? CGFloat(width) : CGFloat.greatestFiniteMagnitude
        let size = sizeThatFits(CGSize(width: bound, height: .greatestFiniteMagnitude))
        let result = BNSize(width: Float(ceil(size.width)), height: Float(ceil(size.height)))
        if sizes.count == 4 { sizes.removeAll(keepingCapacity: true) }
        sizes[width] = result
        return result
    }

    func lineLayout(size: CGSize) -> [[String: Any]] {
        let innerWidth = size.width - padding.left - padding.right
        let innerHeight = size.height - padding.top - padding.bottom
        guard let attributed = attributedText, innerWidth > 0, innerHeight > 0 else { return [] }
        let font = self.font ?? UIFont.systemFont(ofSize: 14)
        let styled = NSMutableAttributedString(attributedString: attributed)
        styled.addAttribute(.font, value: font, range: NSRange(location: 0, length: styled.length))
        let storage = NSTextStorage(attributedString: styled)
        let manager = NSLayoutManager()
        let room = CGSize(width: innerWidth, height: innerHeight)
        let container = NSTextContainer(size: room)
        container.lineFragmentPadding = 0
        container.maximumNumberOfLines = numberOfLines > 0 ? numberOfLines : 0
        container.lineBreakMode = numberOfLines > 0 ? .byTruncatingTail : .byWordWrapping
        manager.addTextContainer(container)
        storage.addLayoutManager(manager)
        manager.ensureLayout(for: container)
        let glyphs = manager.glyphRange(for: container)
        let text = attributed.string as NSString
        var lines: [[String: Any]] = []
        let drawn = textRect(forBounds: CGRect(origin: .zero, size: size).inset(by: padding), limitedToNumberOfLines: numberOfLines)
        manager.enumerateLineFragments(forGlyphRange: glyphs) { rect, usedRect, _, glyph, _ in
            var visible = glyph
            if self.numberOfLines > 0, glyph.length > 0 {
                let truncated = manager.truncatedGlyphRange(inLineFragmentForGlyphAt: glyph.location)
                if truncated.location != NSNotFound, truncated.location >= glyph.location {
                    visible = NSRange(location: glyph.location, length: min(glyph.length, truncated.location - glyph.location))
                }
            }
            let chars = manager.characterRange(forGlyphRange: visible, actualGlyphRange: nil)
            let start = min(chars.location, text.length)
            let length = min(chars.length, text.length - start)
            lines.append([
                "text": text.substring(with: NSRange(location: start, length: length)),
                "x": self.padding.left + usedRect.minX,
                "y": drawn.minY + rect.minY,
                "width": usedRect.width,
                "height": rect.height,
                "descender": abs(font.descender),
                "capHeight": font.capHeight,
                "ascender": font.ascender,
                "xHeight": font.xHeight,
            ])
        }
        return lines
    }
}

private final class Field: UITextField {
    var count = 0
    var limit = 0
    var inset: CGFloat = 0
    override func textRect(forBounds bounds: CGRect) -> CGRect { bounds.insetBy(dx: inset, dy: 0) }
    override func editingRect(forBounds bounds: CGRect) -> CGRect { textRect(forBounds: bounds) }
}

private let alignment: [String: BNAlign] = ["flex-start": .flexStart, "center": .center, "flex-end": .flexEnd, "stretch": .stretch, "baseline": .baseline, "space-between": .spaceBetween, "space-around": .spaceAround, "space-evenly": .spaceEvenly]
private let justify: [String: BNJustify] = ["center": .center, "flex-end": .flexEnd, "space-around": .spaceAround, "space-between": .spaceBetween, "space-evenly": .spaceEvenly]
private let directions: [String: BNFlexDirection] = ["row": .row, "row-reverse": .rowReverse, "column-reverse": .columnReverse]
private let edges: [String: BNEdge] = ["": .all, "Horizontal": .horizontal, "Vertical": .vertical, "Top": .top, "Left": .left, "Bottom": .bottom, "Right": .right]
private let sides: [String: BNEdge] = ["top": .top, "left": .left, "bottom": .bottom, "right": .right]

private func layoutStyle(_ y: BNNodeRef, _ p: Props) {
    for (key, value) in p {
        if let word = value as? String {
            switch key {
            case "alignItems": if let v = alignment[word] { BNNodeStyleSetAlignItems(y, v) }
            case "alignSelf": if let v = alignment[word] { BNNodeStyleSetAlignSelf(y, v) }
            case "alignContent": if let v = alignment[word] { BNNodeStyleSetAlignContent(y, v) }
            case "justifyContent": if let v = justify[word] { BNNodeStyleSetJustifyContent(y, v) }
            case "display": if word == "none" { BNNodeStyleSetDisplay(y, .none) }
            case "flexWrap":
                if word == "wrap" { BNNodeStyleSetFlexWrap(y, .wrap) }
                if word == "wrap-reverse" { BNNodeStyleSetFlexWrap(y, .wrapReverse) }
            case "position": if word == "absolute" { BNNodeStyleSetPositionType(y, .absolute) }
            case "overflow": if word == "scroll" { BNNodeStyleSetOverflow(y, .scroll) }
            case "flexDirection": if let v = directions[word] { BNNodeStyleSetFlexDirection(y, v) }
            default: break
            }
            if word != "auto" && word.last != "%" { continue }
        }
        let n: Float
        let percent: Bool
        if let points = value as? CGFloat {
            n = Float(points)
            percent = false
        } else if let text = value as? String {
            if text == "auto", key.hasPrefix("margin"), let edge = edges[String(key.dropFirst(6))] {
                BNNodeStyleSetMarginAuto(y, edge)
                continue
            }
            guard text.last == "%", let amount = Float(text.dropLast()) else { continue }
            n = amount
            percent = true
        } else {
            guard let number = value as? NSNumber else { continue }
            n = number.floatValue
            percent = false
        }
        switch key {
        case "flex": BNNodeStyleSetFlex(y, n)
        case "flexGrow": BNNodeStyleSetFlexGrow(y, n)
        case "flexShrink": BNNodeStyleSetFlexShrink(y, n)
        case "flexBasis": (percent ? BNNodeStyleSetFlexBasisPercent : BNNodeStyleSetFlexBasis)(y, n)
        case "width": (percent ? BNNodeStyleSetWidthPercent : BNNodeStyleSetWidth)(y, n)
        case "height": (percent ? BNNodeStyleSetHeightPercent : BNNodeStyleSetHeight)(y, n)
        case "minWidth": (percent ? BNNodeStyleSetMinWidthPercent : BNNodeStyleSetMinWidth)(y, n)
        case "minHeight": (percent ? BNNodeStyleSetMinHeightPercent : BNNodeStyleSetMinHeight)(y, n)
        case "maxWidth": (percent ? BNNodeStyleSetMaxWidthPercent : BNNodeStyleSetMaxWidth)(y, n)
        case "maxHeight": (percent ? BNNodeStyleSetMaxHeightPercent : BNNodeStyleSetMaxHeight)(y, n)
        case "gap": BNNodeStyleSetGap(y, .all, n)
        case "rowGap": BNNodeStyleSetGap(y, .row, n)
        case "columnGap": BNNodeStyleSetGap(y, .column, n)
        case "aspectRatio": BNNodeStyleSetAspectRatio(y, n)
        default:
            if let edge = sides[key] {
                (percent ? BNNodeStyleSetPositionPercent : BNNodeStyleSetPosition)(y, edge, n)
            } else if key.hasPrefix("padding"), let edge = edges[String(key.dropFirst(7))] {
                (percent ? BNNodeStyleSetPaddingPercent : BNNodeStyleSetPadding)(y, edge, n)
            } else if key.hasPrefix("margin"), let edge = edges[String(key.dropFirst(6))] {
                (percent ? BNNodeStyleSetMarginPercent : BNNodeStyleSetMargin)(y, edge, n)
            } else if key.hasPrefix("border"), key.hasSuffix("Width"), let edge = edges[String(key.dropFirst(6).dropLast(5))] {
                BNNodeStyleSetBorder(y, edge, n)
            }
        }
    }
}

private final class TouchObserver: UIGestureRecognizer {
    weak var host: Renderer?
    private var finger: UITouch?
    private var slot: Int?

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        guard finger == nil, let first = touches.first else { return }
        finger = first
        var target = first.view
        while let current = target {
            if let id = host?.owners[ObjectIdentifier(current)] {
                slot = id
                host?.touch("topTouchStart", id, first.location(in: view))
                return
            }
            target = current.superview
        }
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
        if let slot, let finger { host?.touch("topTouchMove", slot, finger.location(in: view)) }
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        if let slot, let finger, touches.contains(finger) {
            self.slot = nil
            host?.touch("topTouchEnd", slot, finger.location(in: view))
        }
        state = .failed
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        if let slot { host?.touch("topTouchCancel", slot, .zero) }
        state = .failed
    }

    override func reset() {
        finger = nil
        slot = nil
        super.reset()
    }
}

private final class Surface: UIView {
    override var accessibilityLabel: String? {
        get {
            if let label = super.accessibilityLabel { return label }
            guard isAccessibilityElement else { return nil }
            var parts: [String] = []
            func collect(_ view: UIView) {
                guard !view.isHidden, view.alpha > 0, !view.accessibilityElementsHidden else { return }
                if let label = view as? UILabel {
                    if let text = label.accessibilityLabel ?? label.text, !text.isEmpty { parts.append(text) }
                } else if view is Surface {
                    view.subviews.forEach(collect)
                }
            }
            subviews.forEach(collect)
            return parts.isEmpty ? nil : parts.joined(separator: " ")
        }
        set { super.accessibilityLabel = newValue }
    }

    var back: UIButton?
    var backGesture: UIGestureRecognizer?

    func removeBack() {
        back?.removeFromSuperview()
        back = nil
        if let backGesture { removeGestureRecognizer(backGesture) }
        backGesture = nil
    }

    var bar: UITabBar?
    var gradient: CAGradientLayer?

    func style(_ p: Props) {
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        if let shadow = p["boxShadow"] as? Props {
            layer.shadowColor = shadow.tint("color")?.cgColor
            layer.shadowOpacity = 1
            layer.shadowOffset = CGSize(width: 0, height: shadow.number("offsetY"))
            layer.shadowRadius = shadow.number("blurRadius") / 2
        } else {
            layer.shadowOpacity = 0
        }
        guard let gradient else { return }
        gradient.frame = bounds
        let radius = layer.cornerRadius
        let w = bounds.width, h = bounds.height
        let limit = min(w, h) / 2
        let radii = ["TopLeft", "TopRight", "BottomRight", "BottomLeft"].map {
            max(0, min(limit, p.number("border" + $0 + "Radius", radius)))
        }
        guard radii.contains(where: { $0 != radii[0] }) else {
            gradient.mask = nil
            gradient.cornerRadius = radii[0]
            return
        }
        backgroundColor = .clear
        gradient.cornerRadius = 0
        let path = CGMutablePath()
        path.move(to: CGPoint(x: 0, y: radii[0]))
        let corners = [CGPoint.zero, CGPoint(x: w, y: 0), CGPoint(x: w, y: h), CGPoint(x: 0, y: h)]
        for i in corners.indices {
            path.addArc(tangent1End: corners[i], tangent2End: corners[(i + 1) % 4], radius: radii[i])
        }
        path.closeSubpath()
        let shape = gradient.mask as? CAShapeLayer ?? CAShapeLayer()
        shape.frame = bounds
        shape.path = path
        gradient.mask = shape
    }
}

final class Renderer: NSObject, UIScrollViewDelegate, UITextFieldDelegate, UITabBarDelegate {
    private let root: UIView
    private let engine: Engine
    private var spareLabels: [Words] = []
    private var views: [Int: UIView] = [:]
    private var accessibilityDefaults: [Int: (element: Bool, traits: UIAccessibilityTraits)] = [:]
    private var live: [Int: Node] = [:]
    private var layouts: [Int: CGRect] = [:]
    private var textLayouts: [Int: String] = [:]
    private var viewsNeedRefresh = true
    private var renderedSize: CGSize?
    private var renderedInsets: UIEdgeInsets?
    private var provenance = 0
    private var rendering = false
    fileprivate var owners: [ObjectIdentifier: Int] = [:]

    init(root: UIView, engine: Engine) {
        self.root = root
        self.engine = engine
        super.init()
        let observer = TouchObserver(target: nil, action: nil)
        observer.host = self
        observer.cancelsTouchesInView = false
        observer.delaysTouchesEnded = false
        root.addGestureRecognizer(observer)
        engine.onMeasure = { [weak self] id in
            guard let self, let view = self.views[id] else { return nil }
            return view.convert(view.bounds, to: self.root)
        }
        engine.onCommand = { [weak self] id, name, args in self?.command(id, name, args) }
    }

    fileprivate func touch(_ event: String, _ id: Int, _ at: CGPoint) {
        let point: Props = ["identifier": 1, "pageX": at.x, "pageY": at.y]
        let touching = event == "topTouchStart" || event == "topTouchMove"
        engine.step(event, id, ["changedTouches": [point], "touches": touching ? [point] : []])
    }

    func stopMedia() {
        for view in views.values {
            #if !WITHOUT_FilmView
            (view as? FilmView)?.clearPlayer()
            #endif
            #if !WITHOUT_Camera
            (view as? CameraView)?.removeFromSuperview()
            #endif
            #if !WITHOUT_LiquidView
            (view as? LiquidView)?.isHidden = true
            #endif
        }
    }

    func tap(_ title: String) -> Bool {
        guard let pair = views.first(where: { ($0.value as? UILabel)?.text == title }) else { return false }
        let point = pair.value.convert(CGPoint(x: pair.value.bounds.midX, y: pair.value.bounds.midY), to: root)
        touch("topTouchStart", pair.key, point)
        touch("topTouchEnd", pair.key, point)
        return true
    }

    private func command(_ id: Int, _ name: String, _ args: [Any]) {
        guard let view = views[id] else { return }
        switch name {
        case "focus": view.becomeFirstResponder()
        case "blur": view.resignFirstResponder()
        case "setTextAndSelection":
            if args.count > 1, let text = args[1] as? String { (view as? Field)?.text = text }
        case "setValue", "setNativeValue":
            (view as? UISwitch)?.isOn = args.first as? Bool ?? false
        case "scrollTo":
            guard let scroll = view as? UIScrollView, args.count >= 3 else { return }
            let x = (args[0] as? NSNumber)?.doubleValue ?? 0
            let y = (args[1] as? NSNumber)?.doubleValue ?? 0
            scroll.setContentOffset(CGPoint(x: x, y: y), animated: args[2] as? Bool ?? false)
        case "scrollToEnd":
            guard let scroll = view as? UIScrollView else { return }
            scroll.setContentOffset(CGPoint(x: max(0, scroll.contentSize.width - scroll.bounds.width), y: max(0, scroll.contentSize.height - scroll.bounds.height)), animated: args.first as? Bool ?? false)
        case "flashScrollIndicators": (view as? UIScrollView)?.flashScrollIndicators()
        #if !WITHOUT_FilmView
        default: (view as? FilmView)?.call(name, args)
        #else
        default: break
        #endif
        }
    }

    private func missingKit(_ name: String) -> UIView {
        let label = UILabel()
        label.text = "Enable \(name) in plasma.json"
        return label
    }

    private func create(_ node: Node) -> UIView {
        switch node.kind {
        case "Paragraph": return spareLabels.popLast() ?? Words()
        case "ScrollView":
            let scroll = UIScrollView()
            scroll.contentInsetAdjustmentBehavior = .never
            scroll.delegate = self
            return scroll
        case "Switch":
            let control = UISwitch()
            control.addAction(UIAction { [weak self, weak control] _ in
                if let control { self?.switched(control) }
            }, for: .valueChanged)
            return control
        case "TextInput":
            let field = Field()
            field.delegate = self
            field.text = node.props.string("text")
            field.addAction(UIAction { [weak self, weak field] _ in
                if let field { self?.edited(field) }
            }, for: .editingChanged)
            return field
        case "ActivityIndicatorView": return UIActivityIndicatorView(style: .medium)
        #if !WITHOUT_Camera
        case "ExpoCamera": return CameraView(frame: .zero)
        #else
        case "ExpoCamera": return missingKit("camera")
        #endif
        #if !WITHOUT_FilmView
        case "ExpoVideo": return FilmView(frame: .zero)
        #else
        case "ExpoVideo": return missingKit("video")
        #endif
        #if !WITHOUT_LiquidView
        case "RNCWebView": return LiquidView(frame: .zero)
        #else
        case "RNCWebView": return missingKit("liquid")
        #endif
        #if !WITHOUT_VectorView
        case "RNSVGSvgView": return VectorView(frame: .zero)
        #else
        case "RNSVGSvgView": return missingKit("vector")
        #endif
        default:
            let surface = Surface()
            surface.autoresizesSubviews = false
            return surface
        }
    }

    private func contents(_ node: Node) -> String {
        node.kind == "RawText" ? node.props.string("text") : node.children.map(contents).joined()
    }

    private func textChanged(_ label: Words, _ node: Node) -> Bool {
        guard node.children.count == 1, let child = node.children.first, child.kind == "RawText" else { return true }
        return label.text?.utf8.elementsEqual(child.props.string("text").utf8) != true
    }

    private func attach(_ label: Words, _ y: BNNodeRef) {
        BNNodeSetContext(y, Unmanaged.passUnretained(label).toOpaque())
        BNNodeSetMeasureFunc(y) { node, width, _, _, _ in
            let text = Unmanaged<Words>.fromOpaque(BNNodeGetContext(node)!).takeUnretainedValue()
            return text.measured(width)
        }
    }

    private func restoreAccessibility(_ view: UIView, _ id: Int) {
        guard let original = accessibilityDefaults.removeValue(forKey: id) else { return }
        view.isAccessibilityElement = original.element
        view.accessibilityTraits = original.traits
    }

    private func updateAccessibility(_ view: UIView, _ node: Node) {
        let p = node.props
        let element = p["accessible"] as? Bool
        let state = p["accessibilityState"] as? Props
        var traits: UIAccessibilityTraits = []
        switch p.string("accessibilityRole") {
        case "button": traits.insert(.button)
        case "link": traits.insert(.link)
        case "header": traits.insert(.header)
        case "image": traits.insert(.image)
        default: break
        }
        if state?.flag("selected") == true { traits.insert(.selected) }
        if state?.flag("disabled") == true { traits.insert(.notEnabled) }
        guard element != nil || !traits.isEmpty else {
            restoreAccessibility(view, node.id)
            return
        }
        let original = accessibilityDefaults[node.id] ?? (element: view.isAccessibilityElement, traits: view.accessibilityTraits)
        accessibilityDefaults[node.id] = original
        view.isAccessibilityElement = element ?? original.element
        view.accessibilityTraits = original.traits.union(traits)
    }

    private func update(_ view: UIView, _ node: Node, _ y: BNNodeRef) {
        let p = node.props
        view.accessibilityIdentifier = p["testID"] as? String ?? "bn-\(node.id)"
        view.accessibilityLabel = p["accessibilityLabel"] as? String
        view.accessibilityHint = p["accessibilityHint"] as? String
        updateAccessibility(view, node)
        view.isHidden = p.string("display") == "none"
        view.backgroundColor = p.tint("backgroundColor") ?? .clear
        view.alpha = p.number("opacity", 1)
        view.layer.zPosition = p.number("zIndex")
        view.layer.cornerRadius = p.number("borderRadius")
        view.layer.borderWidth = p.number("borderWidth")
        view.layer.borderColor = p.tint("borderColor")?.cgColor
        view.clipsToBounds = p.string("overflow") == "hidden" || view is UIScrollView
        view.isUserInteractionEnabled = p.string("pointerEvents") != "none"
        if let surface = view as? Surface {
            if let spec = p["experimental_backgroundImage"] as? Props {
                let g = surface.gradient ?? CAGradientLayer()
                if g.superlayer == nil { surface.layer.insertSublayer(g, at: 0) }
                surface.gradient = g
                g.colors = [spec.tint("from"), spec.tint("to")].compactMap { $0?.cgColor }
                let a = spec.number("angle") * .pi / 180
                g.startPoint = CGPoint(x: 0.5 - sin(a) / 2, y: 0.5 + cos(a) / 2)
                g.endPoint = CGPoint(x: 1 - g.startPoint.x, y: 1 - g.startPoint.y)
                g.cornerRadius = view.layer.cornerRadius
            } else {
                surface.gradient?.removeFromSuperlayer()
                surface.gradient = nil
            }
        }
        let send: (String, Props) -> Void = { [weak engine, id = node.id] in engine?.step($0, id, $1) }
        switch view {
        case let label as Words:
            label.configure(contents(node), p)
            attach(label, y)
        case let scroll as UIScrollView:
            scroll.showsHorizontalScrollIndicator = p.flag("showsHorizontalScrollIndicator", true)
            scroll.showsVerticalScrollIndicator = p.flag("showsVerticalScrollIndicator", true)
            scroll.isScrollEnabled = p.flag("scrollEnabled", true)
            scroll.bounces = p.flag("bounces", true)
            scroll.alwaysBounceVertical = p.flag("alwaysBounceVertical")
            scroll.alwaysBounceHorizontal = p.flag("alwaysBounceHorizontal")
            scroll.isPagingEnabled = p.flag("pagingEnabled")
            scroll.keyboardDismissMode = p.string("keyboardDismissMode") == "interactive" ? .interactive : .none
        case let field as Field:
            field.font = p.font
            field.inset = p.number("paddingHorizontal", p.number("padding"))
            field.textColor = p.tint("color") ?? .label
            field.tintColor = p.tint("selectionColor")
            field.textAlignment = p.alignment
            field.limit = Int(p.number("maxLength"))
            field.autocorrectionType = p.flag("autoCorrect", true) ? .yes : .no
            field.placeholder = p["placeholder"] as? String
            field.returnKeyType = .done
            switch p.string("autoCapitalize") {
            case "none": field.autocapitalizationType = .none
            case "words": field.autocapitalizationType = .words
            case "characters": field.autocapitalizationType = .allCharacters
            default: field.autocapitalizationType = .sentences
            }
            field.isSecureTextEntry = p.flag("secureTextEntry")
            field.isEnabled = p.flag("editable", true)
        case let control as UISwitch:
            let size = control.intrinsicContentSize
            BNNodeStyleSetWidth(y, Float(size.width))
            BNNodeStyleSetHeight(y, Float(size.height))
            control.onTintColor = p.tint("onTintColor")
            control.isOn = p.flag("value")
            control.isEnabled = !p.flag("disabled")
        case let spinner as UIActivityIndicatorView:
            spinner.color = p.tint("color")
            p.flag("animating", true) ? spinner.startAnimating() : spinner.stopAnimating()
        #if !WITHOUT_FilmView
        case let video as FilmView: video.configure(props: p, send: send)
        #endif
        #if !WITHOUT_Camera
        case let camera as CameraView: camera.configure(props: p, send: send)
        #endif
        #if !WITHOUT_VectorView
        case let vector as VectorView: vector.configure(node)
        #endif
        default: break
        }
    }

    private var mounted: [(node: Node, view: UIView)] = []
    private var layoutCache = [UInt8](repeating: 0, count: 192 * 1024)
    private var geometry: [Float] = []

    private func build(_ node: Node, in parent: UIView) -> BNNodeRef {
        let id = node.id
        if views[id] == nil { node.needsUpdate = true }
        let view = views[id] ?? create(node)
        views[id] = view
        owners[ObjectIdentifier(view)] = id
        live[id] = node
        if view.superview !== parent { parent.addSubview(view) }
        let y = BNNodeNew()!
        mounted.append((node, view))
        layoutStyle(y, node.props)
        if node.needsUpdate || viewsNeedRefresh || !(view is Words || node.kind == "View") {
            update(view, node, y)
            node.needsUpdate = false
        } else if let label = view as? Words {
            if textChanged(label, node) { label.configure(contents(node), node.props) }
            attach(label, y)
        }
        if view is Words { return y }
        #if !WITHOUT_VectorView
        if view is VectorView { return y }
        #endif
        if node.kind == "RNSScreen" {
            let header = node.children.first { $0.kind == "RNSScreenStackHeaderConfig" }
            let sheet = node.props.string("stackPresentation") == "formSheet"
            if sheet {
                let detents = node.props["sheetAllowedDetents"] as? [NSNumber]
                BNNodeStyleSetPositionPercent(y, .top, 100 * (1 - (detents?.first?.floatValue ?? 1)))
                view.layer.cornerRadius = 26
                view.clipsToBounds = true
            }
            if sheet || header?.props.flag("hidden", true) == false {
                let top = sheet ? 0 : root.safeAreaInsets.top
                BNNodeStyleSetPadding(y, .top, Float(top + 44))
                addBack(view as! Surface, node, top, sheet, header?.props.tint("color"))
            } else {
                (view as? Surface)?.removeBack()
            }
        }
        let selected = (node.props["navStateRequest"] as? Props)?.string("selectedScreenKey")
        var parts: [UIView] = []
        var index = 0
        let foreground = node.kind == "RNSScreenStack" ? node.children.lastIndex {
            $0.kind == "RNSScreen" && $0.props.number("sheetLargestUndimmedDetent", -1) < 0
        } : nil
        for (position, child) in node.children.enumerated() {
            if child.kind == "RNSScreenStackHeaderConfig" { continue }
            if child.kind == "RNSTabsScreenIOS" && child.props.string("screenKey") != selected { continue }
            let item = build(child, in: view)
            if child.kind == "RNSScreen" {
                views[child.id]?.accessibilityElementsHidden = position < (foreground ?? 0)
            }
            BNNodeInsertChild(y, item, index)
            index += 1
            if child.kind == "RNSTabsScreenIOS" {
                BNNodeStyleSetPosition(item, .bottom, Float(60 + root.safeAreaInsets.bottom))
            }
            if !(view is UIScrollView), let part = views[child.id] {
                parts.append(part)
            }
        }
        Self.order(parts, in: view)
        if let surface = view as? Surface, node.kind == "RNSTabsHostIOS" {
            addTabs(surface, node, selected)
        }
        return y
    }

    private func addBack(_ surface: Surface, _ node: Node, _ top: CGFloat, _ sheet: Bool, _ color: UIColor?) {
        if surface.back == nil {
            let button = UIButton(type: .system, primaryAction: UIAction { [weak engine, id = node.id] _ in
                engine?.step("topDismissed", id, ["dismissCount": 1])
            })
            button.accessibilityLabel = sheet ? "Close" : "Back"
            button.setImage(UIImage(systemName: sheet ? "xmark" : "chevron.backward"), for: .normal)
            button.tintColor = color ?? .systemRed
            surface.addSubview(button)
            surface.back = button
            let swipe = sheet ? UISwipeGestureRecognizer(target: self, action: #selector(back)) : UIScreenEdgePanGestureRecognizer(target: self, action: #selector(back))
            (swipe as? UISwipeGestureRecognizer)?.direction = .down
            (swipe as? UIScreenEdgePanGestureRecognizer)?.edges = .left
            surface.addGestureRecognizer(swipe)
            surface.backGesture = swipe
        }
        surface.back?.frame = CGRect(x: 6, y: top, width: 48, height: 44)
    }

    @objc private func back(_ swipe: UIGestureRecognizer) {
        guard swipe.state == .ended, let surface = swipe.view as? Surface else { return }
        if let pan = swipe as? UIPanGestureRecognizer, pan.translation(in: surface).x < 50 { return }
        surface.back?.sendActions(for: .primaryActionTriggered)
    }

    private func addTabs(_ surface: Surface, _ node: Node, _ selected: String?) {
        let bar = surface.bar ?? UITabBar()
        bar.delegate = self
        bar.tintColor = node.props.tint("tabBarTintColor")
        bar.items = node.children.enumerated().map { index, child in
            let p = child.props
            let item = UITabBarItem(title: p.string("title"), image: UIImage(systemName: p.string("iconResourceName")), tag: index)
            item.badgeValue = p["badgeValue"] as? String
            return item
        }
        if let i = node.children.firstIndex(where: { $0.props.string("screenKey") == selected }) {
            bar.selectedItem = bar.items?[i]
        }
        surface.bar = bar
        surface.addSubview(bar)
    }

    func tabBar(_ bar: UITabBar, didSelect item: UITabBarItem) {
        guard let view = bar.superview, let id = owners[ObjectIdentifier(view)], let node = live[id] else { return }
        provenance += 1
        let selected = node.children[item.tag].props.string("screenKey")
        engine.step("topTabSelected", id, ["selectedScreenKey": selected, "provenance": provenance, "actionOrigin": "user"])
    }

    private func place(_ tree: BNNodeRef) -> Bool {
        let count = mounted.count
        if geometry.count < count * 8 {
            geometry = [Float](repeating: 0, count: count * 8)
        }
        guard BNNodeCopyFrames(tree, &geometry, count) != 0 else { return false }
        var scrolls: [(UIScrollView, UIView)] = []
        for i in 0..<count {
            let (node, view) = mounted[i]
            let offset = i * 8
            let rect = CGRect(x: CGFloat(geometry[offset]), y: CGFloat(geometry[offset + 1]),
                              width: CGFloat(geometry[offset + 2]), height: CGFloat(geometry[offset + 3]))
            if let surface = view as? Surface, surface.bar == nil, surface.gradient == nil,
               node.props["boxShadow"] == nil, surface.layer.shadowOpacity == 0,
               node.props["transform"] == nil, surface.transform.isIdentity, !node.props.flag("onLayout") {
                if surface.frame != rect { surface.frame = rect }
                continue
            }
            apply(node, view, rect, offset)
            if let scroll = view as? UIScrollView, let content = node.children.last, let child = views[content.id] {
                scrolls.append((scroll, child))
            }
        }
        for (scroll, child) in scrolls.reversed() {
            scroll.contentSize = CGSize(width: child.frame.maxX, height: child.frame.maxY)
        }
        return true
    }

    private func apply(_ node: Node, _ view: UIView, _ rect: CGRect, _ offset: Int) {
        let id = node.id
        if let label = view as? Words {
            label.padding = UIEdgeInsets(top: CGFloat(geometry[offset + 5]), left: CGFloat(geometry[offset + 4]),
                                         bottom: CGFloat(geometry[offset + 7]), right: CGFloat(geometry[offset + 6]))
            if node.props.flag("onTextLayout") {
                let lines = label.lineLayout(size: rect.size)
                if JSONSerialization.isValidJSONObject(lines),
                   let data = try? JSONSerialization.data(withJSONObject: lines, options: [.sortedKeys]),
                   let key = String(data: data, encoding: .utf8), textLayouts[id] != key {
                    textLayouts[id] = key
                    DispatchQueue.main.async { [weak self, weak node] in
                        guard let self, let node, self.live[id] === node, self.textLayouts[id] == key else { return }
                        self.engine.step("topTextLayout", id, ["lines": lines])
                    }
                }
            } else {
                textLayouts[id] = nil
            }
        }
        if view.bounds.size != rect.size { view.bounds.size = rect.size }
        let center = CGPoint(x: rect.midX, y: rect.midY)
        if view.center != center { view.center = center }
        let transform = node.props["transform"] as? CGAffineTransform ?? .identity
        if view.transform != transform { view.transform = transform }
        if let surface = view as? Surface {
            if surface.gradient != nil || node.props["boxShadow"] != nil || surface.layer.shadowOpacity > 0 { surface.style(node.props) }
            if let bar = surface.bar {
                let h = 49 + root.safeAreaInsets.bottom
                bar.frame = CGRect(x: 0, y: rect.height - h, width: rect.width, height: h)
            }
        }
        if node.props.flag("onLayout"), layouts[id] != rect {
            layouts[id] = rect
            DispatchQueue.main.async { [weak self, weak node] in
                guard let self, let node, self.live[id] === node, self.layouts[id] == rect else { return }
                self.engine.step("topLayout", id, ["layout": ["x": rect.minX, "y": rect.minY, "width": rect.width, "height": rect.height]])
            }
        }
    }

    static func order(_ parts: [UIView], in parent: UIView) {
        guard !parts.isEmpty else { return }
        let current = parent.subviews.suffix(parts.count)
        if current.elementsEqual(parts, by: { $0 === $1 }) { return }
        for part in parts { parent.bringSubviewToFront(part) }
    }

    func repaint(_ changes: [Node]) -> Bool {
        guard !changes.isEmpty, renderedSize == root.bounds.size, renderedInsets == root.safeAreaInsets else { return false }
        for node in changes {
            guard live[node.id] === node, let surface = views[node.id] as? Surface, surface.gradient == nil else { return false }
        }
        for node in changes {
            let view = views[node.id]!
            view.backgroundColor = node.props.tint("backgroundColor") ?? .clear
            view.alpha = node.props.number("opacity", 1)
            view.transform = node.props["transform"] as? CGAffineTransform ?? .identity
        }
        return true
    }

    func render() {
        if let changes = engine.paintChanges, repaint(changes) { return }
        viewsNeedRefresh = renderedSize != root.bounds.size || renderedInsets != root.safeAreaInsets
        renderedSize = nil
        rendering = true
        let old = live
        live.removeAll(keepingCapacity: true)
        owners.removeAll(keepingCapacity: true)
        func discard(_ id: Int) {
            let view = views.removeValue(forKey: id)
            if let view { restoreAccessibility(view, id) }
            view?.removeFromSuperview()
            if let label = view as? Words, spareLabels.count < 96, !UIAccessibility.isVoiceOverRunning, UIView.inheritedAnimationDuration == 0, label.layer.animationKeys()?.isEmpty != false {
                label.recycle()
                spareLabels.append(label)
            }
            layouts[id] = nil
            textLayouts[id] = nil
        }
        func check(_ node: Node) {
            if let prior = old[node.id], prior !== node { discard(node.id) }
            node.children.forEach(check)
        }
        for node in engine.roots {
            check(node)
            let tree = build(node, in: root)
            let capacity = layoutCache.count
            if BNNodeCalculateCached(tree, Float(root.bounds.width), Float(root.bounds.height), .LTR, &layoutCache, capacity) != 0,
               place(tree) {
                renderedSize = root.bounds.size
                renderedInsets = root.safeAreaInsets
            } else {
                NSLog("Plasma layout failed for root %ld", node.id)
            }
            BNNodeFreeRecursive(tree)
            mounted.removeAll(keepingCapacity: true)
        }
        for id in old.keys where live[id] == nil { discard(id) }
        rendering = false
    }

    private func send(_ event: String, _ view: UIView, _ props: Props = [:]) {
        guard !rendering, let id = owners[ObjectIdentifier(view)] else { return }
        engine.step(event, id, props)
    }

    private func switched(_ view: UISwitch) { send("topChange", view, ["value": view.isOn]) }

    private func edited(_ field: Field) {
        field.count += 1
        send("topChange", field, ["text": field.text ?? "", "eventCount": field.count])
    }

    func textField(_ field: UITextField, shouldChangeCharactersIn range: NSRange, replacementString text: String) -> Bool {
        guard let field = field as? Field, field.limit > 0 else { return true }
        let current = field.text ?? ""
        guard let range = Range(range, in: current) else { return false }
        return current.replacingCharacters(in: range, with: text).count <= field.limit
    }

    func textFieldShouldReturn(_ field: UITextField) -> Bool {
        send("topSubmitEditing", field)
        field.resignFirstResponder()
        return true
    }

    func textFieldDidBeginEditing(_ field: UITextField) { send("topFocus", field) }
    func textFieldDidEndEditing(_ field: UITextField) { send("topBlur", field) }
    func scrollViewWillBeginDragging(_ view: UIScrollView) { send("topScrollBeginDrag", view) }

    func scrollViewDidScroll(_ scroll: UIScrollView) {
        send("topScroll", scroll, [
            "contentOffset": ["x": scroll.contentOffset.x, "y": scroll.contentOffset.y],
            "layoutMeasurement": ["width": scroll.bounds.width, "height": scroll.bounds.height],
            "contentSize": ["width": scroll.contentSize.width, "height": scroll.contentSize.height]
        ])
    }
}
