import UIKit
import OSLog

final class Node {
    let id: Int
    let kind: String
    var needsUpdate = true
    var props: [String: Any] = [:] { didSet { needsUpdate = true } }
    var children: [Node] = []
    fileprivate var foreignEvents: [String: Int] = [:]
    fileprivate let foreign: Bool

    init(id: Int, kind: String, foreign: Bool = false) {
        self.id = id
        self.kind = kind
        self.foreign = foreign
    }
}

private extension Array where Element == UInt32 {
    mutating func string(_ value: String) {
        append(UInt32(value.utf8.count))
        var packed: UInt32 = 0
        var shift = 0
        for byte in value.utf8 {
            packed |= UInt32(byte) << shift
            shift += 8
            if shift == 32 {
                append(packed)
                shift = 0
                packed = 0
            }
        }
        if shift != 0 { append(packed) }
    }
}

private enum WireError: Error {
    case invalidSize, truncated, missingName, missingNode, unknownValue, unknownOperation
}

private final class Output {
    static let maxWords = 64 * 1024 * 1024 / 4
    var buffer = [UInt32](repeating: 0, count: 32768)
    var at = 0
    var end = 0
    var names: [Int: String] = [:]

    func word() throws -> Int {
        guard at < end else { throw WireError.truncated }
        defer { at += 1 }
        return Int(buffer[at])
    }

    func count() throws -> Int {
        let count = try word()
        guard count <= end - at else { throw WireError.truncated }
        return count
    }

    func number() throws -> CGFloat { try CGFloat(Float(bitPattern: UInt32(word()))) }

    func string() throws -> String {
        let length = try word()
        let start = at * 4
        at += (length + 3) / 4
        guard at <= end else { throw WireError.truncated }
        return buffer.withUnsafeBytes { String(decoding: $0[start..<(start + length)], as: UTF8.self) }
    }

    func name(_ id: Int) throws -> String {
        guard let name = names[id] else { throw WireError.missingName }
        return name
    }

    func name() throws -> String { try name(word()) }

    func json() throws -> Any {
        let raw = try string()
        return (try? JSONSerialization.jsonObject(with: Data(raw.utf8), options: .fragmentsAllowed)) ?? raw
    }

    func value(_ kind: Int) throws -> Any? {
        switch kind {
        case 0: return nil
        case 1: return try number()
        case 2: return true
        case 3: return false
        case 4, 14, 20, 21: return try string()
        case 5, 18: return try UInt32(word())
        case 6: return try json()
        case 7: return try name()
        case 8: return "\(try number())%"
        case 9: return "auto"
        case 10:
            let x = try number(), y = try number(), scale = try number(), degrees = try number()
            return CGAffineTransform(translationX: x, y: y)
                .rotated(by: degrees * .pi / 180).scaledBy(x: scale, y: scale)
        case 11:
            return try ["offsetY": number(), "blurRadius": number(), "color": UInt32(word())] as [String: Any]
        case 12:
            return try ["from": UInt32(word()), "to": UInt32(word()), "angle": number()] as [String: Any]
        case 13: return try (0..<count()).map { _ in try name() }
        case 15: return try [UInt32(word())]
        case 16: return UInt32(0)
        case 17: return "currentColor"
        default: throw WireError.unknownValue
        }
    }

    @discardableResult func props(_ node: Node) throws -> Bool {
        var paintOnly = true
        for _ in 0..<(try count()) {
            let head = try word()
            let id = head & 65535
            let key = try name(id)
            let item = try value(head >> 16)
            if key != "backgroundColor" && key != "opacity" && key != "transform" { paintOnly = false }
            node.props[key] = item
            if node.foreign && key.hasPrefix("on") {
                node.foreignEvents["top" + key.dropFirst(2)] = item as? Bool == true ? id : nil
            }
        }
        return paintOnly
    }
}

final class Engine {
    private(set) var paintChanges: [Node]?
    private(set) var roots: [Node] = []
    var onChange: () -> Void = {}
    var onCall: (Int, String, String, Any) -> Void = { _, _, _, _ in }
    var onCancel: (Int) -> Void = { _ in }
    var onCommand: (Int, String, [Any]) -> Void = { _, _, _ in }
    var onMeasure: (Int) -> CGRect? = { _ in nil }
    private var handle = [UInt32](repeating: 0, count: 2)
    private var nodes: [Int: Node] = [:]
    private var listeners: [String: (Int, [[String]])] = [:]
    private var calls = Set<Int>()
    private var timers: [Int: DispatchWorkItem] = [:]
    private var lastFrame: CFTimeInterval = 0
    private var frame: CADisplayLink?
    private var framesActive = true
    private var frameRequested = false
    var framesRunning: Bool { frame?.isPaused == false }
    private var environment: [UInt32] = []
    private var queue: [UInt32] = []
    private let out = Output()
    private var running = false
    private(set) static var requiresRelaunch = false
    private static let live = NSHashTable<Engine>(options: [.weakMemory, .objectPointerPersonality])

    private static func requireRelaunch() {
        guard !requiresRelaunch else { return }
        requiresRelaunch = true
        DispatchQueue.main.async {
            for engine in live.allObjects where engine.opened { engine.stop() }
        }
    }

    private var opened = false
    private var stopped = false
    var onStop: (() -> Void)? {
        didSet { if stopped { onStop?() } }
    }

    init() {
        guard !Self.requiresRelaunch else {
            out.buffer = []
            stopped = true
            return
        }
        let result = handle.withUnsafeMutableBytes { bn_open($0.baseAddress!.assumingMemoryBound(to: UInt8.self), $0.count) }
        opened = check(result)
        if opened { Self.live.add(self) }
    }

    deinit {
        frame?.invalidate()
        for timer in timers.values { timer.cancel() }
        closeRuntime()
    }

    private func check(_ result: UInt32) -> Bool {
        guard result == 0 else { return true }
        Self.requireRelaunch()
        let reason = blood_last_trap_msg().map { String(cString: $0) } ?? "unknown"
        Logger().error("Plasma stopped after a Blood trap: \(reason, privacy: .private)")
        stop()
        return false
    }

    private func closeRuntime() {
        if opened {
            opened = false
            Self.live.remove(self)
            if bn_close(handle[0], handle[1]) == 0 {
                Self.requireRelaunch()
                Logger().error("Plasma could not release the failed runtime. Quit the app to reclaim its memory.")
            }
        }
    }

    private func stop() {
        guard !stopped else { return }
        stopped = true
        closeRuntime()
        out.buffer = []
        out.at = 0
        out.end = 0
        out.names.removeAll()
        nodes.removeAll()
        listeners.removeAll()
        queue.removeAll()
        frameRequested = false
        frame?.invalidate()
        frame = nil
        for timer in timers.values { timer.cancel() }
        timers.removeAll()
        let active = calls
        calls.removeAll()
        for token in active { onCancel(token) }
        onStop?()
    }

    func start(_ view: UIView) {
        if environment.isEmpty { update(view) }
    }

    func update(_ view: UIView, keyboard: CGFloat = 0) {
        let bounds = view.bounds
        guard bounds.width > 0 && bounds.height > 0 else { return }
        let safe = view.safeAreaInsets
        let traits = view.traitCollection
        let fontScale = UIFont.preferredFont(forTextStyle: .body, compatibleWith: traits).pointSize / 17
        let words: [UInt32] = [
            0, Float(bounds.width).bitPattern, Float(bounds.height).bitPattern,
            Float(traits.displayScale).bitPattern, Float(fontScale).bitPattern,
            traits.userInterfaceStyle == .dark ? 1 : 0,
            Float(safe.top).bitPattern, Float(safe.right).bitPattern,
            Float(safe.bottom).bitPattern, Float(safe.left).bitPattern, Float(keyboard).bitPattern,
            UIAccessibility.isReduceMotionEnabled ? 1 : 0,
            UInt32(ProcessInfo.processInfo.operatingSystemVersion.majorVersion),
            view.effectiveUserInterfaceLayoutDirection == .rightToLeft ? 1 : 0
        ]
        guard environment != words else { return }
        let event: UInt32 = environment.isEmpty ? 1 : 2
        environment = words
        send([event] + words)
    }

    private func field(_ path: [String], _ payload: [String: Any]) -> Any? {
        var value: Any? = payload
        for part in path {
            if let list = value as? [Any] {
                if part == "length" { value = list.count }
                else if let index = Int(part), list.indices.contains(index) { value = list[index] }
                else { return nil }
            } else {
                value = (value as? [String: Any])?[part]
            }
        }
        return value
    }

    func step(_ event: String, _ id: Int, _ payload: [String: Any]) {
        guard let node = nodes[id] else { return }
        if node.foreign {
            if let name = node.foreignEvents[event],
               let data = try? JSONSerialization.data(withJSONObject: payload) {
                var words: [UInt32] = [11, UInt32(name), UInt32(id)]
                words.string(String(decoding: data, as: UTF8.self))
                send(words)
            }
            if !event.hasPrefix("topTouch") { return }
        }
        guard let (name, fields) = listeners[event] else { return }
        var words: [UInt32] = [3, UInt32(name), UInt32(id), UInt32(fields.count)]
        for path in fields {
            switch field(path, payload) {
            case let number as NSNumber:
                words.append(1)
                words.append(number.floatValue.bitPattern)
            case let text as String:
                words.append(2)
                words.string(text)
            default:
                if let value = field(path, payload), JSONSerialization.isValidJSONObject(value),
                   let data = try? JSONSerialization.data(withJSONObject: value),
                   let text = String(data: data, encoding: .utf8) {
                    words.append(2)
                    words.string(text)
                } else { words.append(0) }
            }
        }
        send(words)
    }

    func reply(_ token: Int, _ ok: Bool, _ status: Int, _ body: String, _ more: Bool = false) {
        guard calls.contains(token) else { return }
        if !more { calls.remove(token) }
        var words: [UInt32] = [7, UInt32(token), ok ? 1 : 0, UInt32(truncatingIfNeeded: status)]
        words.string(body)
        send(words)
    }

    private func send(_ event: [UInt32]) {
        guard !stopped else { return }
        queue += event
        guard !running else { return }
        running = true
        defer { running = false }
        while !queue.isEmpty {
            guard !Self.requiresRelaunch else {
                stop()
                return
            }
            let time = UInt64(Date().timeIntervalSince1970 * 1000)
            let offset = TimeZone.current.secondsFromGMT() / 60
            let input = [UInt32(truncatingIfNeeded: time), UInt32(time >> 32), UInt32(truncatingIfNeeded: offset)] + queue
            queue.removeAll(keepingCapacity: true)
            let lo = handle[0], hi = handle[1]
            let result = input.withUnsafeBytes { source in
                out.buffer.withUnsafeMutableBytes { dest in
                    bn_step(lo, hi, source.baseAddress!.assumingMemoryBound(to: UInt8.self), source.count,
                            dest.baseAddress!.assumingMemoryBound(to: UInt8.self), dest.count)
                }
            }
            guard check(result) else { return }
            do {
                let words = Int(result / 4)
                guard result & 3 == 1, words <= Output.maxWords else { throw WireError.invalidSize }
                if words > out.buffer.count {
                    out.buffer = [UInt32](repeating: 0, count: min(words * 2, Output.maxWords))
                    let retry = out.buffer.withUnsafeMutableBytes {
                        bn_rest(lo, hi, $0.baseAddress!.assumingMemoryBound(to: UInt8.self), $0.count)
                    }
                    guard check(retry) else { return }
                    guard retry == result else { throw WireError.invalidSize }
                }
                out.at = 0
                out.end = words
                try run()
            } catch {
                Logger().error("Plasma stopped after invalid Blood output: \(String(describing: error), privacy: .public)")
                stop()
                return
            }
        }
    }

    private func schedule(_ token: Int, _ ms: CGFloat) {
        timers[token]?.cancel()
        let work = DispatchWorkItem { [weak self] in
            self?.timers[token] = nil
            self?.send([4, UInt32(token)])
        }
        timers[token] = work
        DispatchQueue.main.asyncAfter(deadline: .now() + Double(ms) / 1000, execute: work)
    }

    private final class FrameTarget {
        weak var engine: Engine?
        @objc func tick() { engine?.tick() }
    }

    func setFramesActive(_ active: Bool) {
        guard active != framesActive else { return }
        framesActive = active
        lastFrame = 0
        if active && frameRequested { requestFrame() }
        else { frame?.isPaused = true }
    }

    private func tick() {
        guard framesActive && frameRequested else { return }
        frameRequested = false
        frame?.isPaused = true
        let now = CACurrentMediaTime()
        let elapsed = min(64, (now - lastFrame) * 1000)
        lastFrame = now
        send([5, Float(elapsed).bitPattern])
    }

    func requestFrame() {
        guard !stopped else { return }
        frameRequested = true
        guard framesActive else { return }
        if frame == nil {
            let target = FrameTarget()
            target.engine = self
            frame = CADisplayLink(target: target, selector: #selector(FrameTarget.tick))
            frame?.add(to: .main, forMode: .common)
        }
        let now = CACurrentMediaTime()
        if now - lastFrame > 0.064 { lastFrame = now }
        frame?.isPaused = false
    }

    private func node() throws -> Node {
        guard let node = nodes[try out.word()] else { throw WireError.missingNode }
        return node
    }

    private func children() throws -> [Node] {
        try (0..<out.count()).map { _ in try node() }
    }

    private func run() throws {
        var paint: [Node]? = []
        var animation: (Double, Int)?
        while out.at < out.end {
            let op = try out.word() & 255
            switch op {
            case 1:
                let base = try out.word()
                for (index, name) in try out.string().components(separatedBy: "\n").enumerated() {
                    out.names[base + index] = name
                }
            case 2, 19:
                paint = nil
                let node = try Node(id: out.word(), kind: out.name(), foreign: op == 19)
                try out.props(node)
                node.children = try children()
                nodes[node.id] = node
            case 3, 4, 5:
                let node = try node()
                if op != 4 {
                    if try out.props(node) { paint?.append(node) }
                    else { paint = nil }
                }
                if op != 3 {
                    if node.kind == "Paragraph" { node.needsUpdate = true }
                    let next = try children()
                    if !node.children.elementsEqual(next, by: { $0 === $1 }) {
                        paint = nil
                        node.children = next
                    }
                }
            case 6:
                let root = try node()
                paintChanges = roots.first === root ? paint : nil
                roots = [root]
                if let (duration, flags) = animation, !UIAccessibility.isReduceMotionEnabled {
                    UIView.animate(withDuration: duration, delay: 0, usingSpringWithDamping: flags & 1 == 1 ? 0.7 : 1,
                                   initialSpringVelocity: 0, options: [.allowUserInteraction, .beginFromCurrentState], animations: onChange)
                    animation = nil
                } else { onChange() }
                paintChanges = nil
                paint = []
            case 7: nodes[try out.word()] = nil
            case 8:
                let name = try out.word()
                let paths = try out.string().split(separator: " ").map { $0.components(separatedBy: ".") }
                listeners[try out.name(name)] = (name, paths)
            case 9, 20:
                let id = try out.word()
                let name = try op == 9 ? out.name() : out.string()
                try onCommand(id, name, out.json() as? [Any] ?? [])
            case 10: try schedule(out.word(), out.number())
            case 11: timers.removeValue(forKey: try out.word())?.cancel()
            case 12: requestFrame()
            case 13: animation = try (Double(out.number()) / 1000, out.word())
            case 14, 23:
                let token = try out.word()
                let name = try out.string(), method = try out.string(), args = try out.json()
                if token != 0 { calls.insert(token) }
                onCall(token, name, method, args)
            case 15:
                let token = try out.word()
                calls.remove(token)
                onCancel(token)
            case 16:
                let id = try out.word()
                if let rect = onMeasure(id) {
                    send([6, UInt32(id)] + [rect.minX, rect.minY, rect.width, rect.height].map { Float($0).bitPattern })
                }
            case 17: _ = try out.word()
            default: throw WireError.unknownOperation
            }
        }
    }
}
