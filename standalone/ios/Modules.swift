import UIKit
import AVFoundation

private func jsonText(_ value: Any) -> String {
    guard let data = try? JSONSerialization.data(withJSONObject: value, options: .fragmentsAllowed) else { return "null" }
    return String(decoding: data, as: UTF8.self)
}

#if !WITHOUT_Camera
struct CameraAccess {
    var available: () -> Bool = { AVCaptureDevice.default(for: .video) != nil }
    var status: () -> AVAuthorizationStatus = { AVCaptureDevice.authorizationStatus(for: .video) }
    var request: (@escaping (Bool) -> Void) -> Void = { AVCaptureDevice.requestAccess(for: .video, completionHandler: $0) }

    func check(requesting: Bool, finish: @escaping (Bool, Int, String) -> Void) {
        guard available() else {
            finish(false, 503, "No camera available")
            return
        }
        let answer = {
            let state = status()
            finish(true, 200, jsonText(["granted": state == .authorized, "canAskAgain": state == .notDetermined]))
        }
        if requesting && status() == .notDetermined {
            request { _ in answer() }
        } else { answer() }
    }
}

#endif

final class Modules {
    typealias Reply = (Bool, Int, String) -> Void
    typealias Method = ([Any], @escaping Reply) -> Void
    typealias CancellableMethod = ([Any], @escaping Reply) -> (() -> Void)?
    private var methods: [String: [String: CancellableMethod]] = [:]
    private var cancellations: [Int: () -> Void] = [:]

    func register(_ module: String, _ method: String, _ handler: @escaping Method) {
        registerCancellable(module, method) { args, finish in
            handler(args, finish)
            return nil
        }
    }

    func registerCancellable(_ module: String, _ method: String, _ handler: @escaping CancellableMethod) {
        methods[module, default: [:]][method] = handler
    }

    private weak var root: UIView?
    private weak var engine: Engine?
    private var beats: [Int: Timer] = [:]
    private var pending = Set<Int>()
    private let enabled = Bundle.main.object(forInfoDictionaryKey: "PlasmaModules") as? [String]
    private static let restricted: Set<String> = ["audio", "biometrics", "ExpoCamera", "location", "notifications", "sensors", "bluetooth", "nfc"]
    private var linkToken: Int?
    private var stateToken: Int?
    private var observers: [NSObjectProtocol] = []
    private var initialURL: URL?
    private var queuedLinks = 0

    func open(_ url: URL, launch: Bool = false) {
        guard let token = linkToken else {
            if launch { initialURL = url }
            return
        }
        if queuedLinks > 0 {
            enqueueLink(url, token)
        } else {
            engine?.reply(token, true, 200, url.absoluteString, true)
        }
    }

    private func enqueueLink(_ url: URL, _ token: Int) {
        queuedLinks += 1
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.queuedLinks -= 1
            guard self.linkToken == token else { return }
            self.engine?.reply(token, true, 200, url.absoluteString, true)
        }
    }

    #if WITHOUT_Services
    convenience init(engine: Engine, root: UIView) {
        self.init(engine, root)
    }
    #else
    convenience init(engine: Engine, root: UIView, storage: NativeStorage = NativeStorage()) {
        self.init(engine, root)
        storage.install(in: self)
    }
    #endif

    private init(_ engine: Engine, _ root: UIView) {
        self.engine = engine
        self.root = root
        for (notification, state) in [(UIApplication.didEnterBackgroundNotification, "background"), (UIApplication.didBecomeActiveNotification, "active")] {
            observers.append(NotificationCenter.default.addObserver(forName: notification, object: nil, queue: .main) { [weak self] _ in
                guard let self, let token = self.stateToken else { return }
                self.engine?.reply(token, true, 200, state, true)
            })
        }
        engine.onCall = { [weak self] token, name, method, value in
            self?.call(token, name, method, value as? [Any] ?? [])
        }
        engine.onCancel = { [weak self] token in
            if self?.linkToken == token { self?.linkToken = nil }
            if self?.stateToken == token { self?.stateToken = nil }
            self?.pending.remove(token)
            self?.cancellations.removeValue(forKey: token)?()
            self?.beats.removeValue(forKey: token)?.invalidate()
        }
    }

    deinit { shutdown() }

    func shutdown() {
        engine?.onCall = { _, _, _, _ in }
        engine?.onCancel = { _ in }
        engine = nil
        pending.removeAll()
        beats.values.forEach { $0.invalidate() }
        cancellations.values.forEach { $0() }
        observers.forEach { NotificationCenter.default.removeObserver($0) }
        beats.removeAll()
        cancellations.removeAll()
        observers.removeAll()
        methods.removeAll()
    }

    private func call(_ token: Int, _ name: String, _ method: String, _ args: [Any]) {
        if token != 0 { pending.insert(token) }
        let finish: (Bool, Int, String) -> Void = { [weak self] ok, status, body in
            guard token != 0 else { return }
            DispatchQueue.main.async {
                guard let self, self.pending.remove(token) != nil else { return }
                self.cancellations.removeValue(forKey: token)
                self.engine?.reply(token, ok, status, body)
            }
        }
        let cancelsReminder = name == "notifications" && (method == "cancel" || method == "cancelAll")
        if let enabled, Self.restricted.contains(name), !enabled.contains(name), !cancelsReminder {
            finish(false, 403, "Module disabled in plasma.json")
            return
        }
        if let handler = methods[name]?[method] {
            let cancel = handler(args, finish)
            if pending.contains(token) { cancellations[token] = cancel }
            return
        }
        let text = args.first as? String ?? ""
        switch (name, method) {
        case ("liquid", "load"):
            finish(true, 200, "{}")
        case ("app", "state"):
            stateToken = token
        case ("linking", "url"):
            linkToken = token
            if let url = initialURL, args.first as? Bool == true {
                enqueueLink(url, token)
            }
            initialURL = nil
        case ("fonts", "load"):
            finish(true, 200, "false")
        case ("intro", "load"):
            guard let url = Bundle.main.url(forResource: text == "drip" ? "drip" : "intro", withExtension: "mp4") else {
                finish(false, 404, "")
                return
            }
            finish(true, 200, jsonText([["uri": url.absoluteString], false] as [Any]))
        case ("heart", "beat"):
            var count = 0
            beats[token]?.invalidate()
            beats[token] = Timer.scheduledTimer(withTimeInterval: 0.8, repeats: true) { [weak self] _ in
                count += 1
                self?.engine?.reply(token, true, 200, String(count), true)
            }
        #if !WITHOUT_Camera
        case ("ExpoCamera", "requestCameraPermissionsAsync"), ("ExpoCamera", "getCameraPermissionsAsync"):
            CameraAccess().check(requesting: method == "requestCameraPermissionsAsync", finish: finish)
        #endif
        case ("cameraSettings", "open"), ("linking", "openURL"):
            guard let url = URL(string: name == "cameraSettings" ? UIApplication.openSettingsURLString : text) else {
                finish(false, 400, "")
                return
            }
            UIApplication.shared.open(url) { ok in finish(ok, ok ? 200 : 0, "") }
        case ("haptics", "play"):
            switch text {
            case "select": UISelectionFeedbackGenerator().selectionChanged()
            case "success", "warning", "error":
                UINotificationFeedbackGenerator().notificationOccurred(text == "success" ? .success : text == "warning" ? .warning : .error)
            default: UIImpactFeedbackGenerator(style: text == "light" ? .light : text == "heavy" ? .heavy : .medium).impactOccurred()
            }
            finish(true, 200, "")
        case ("share", "text"):
            guard let root, let host = root.window?.rootViewController, host.presentedViewController == nil else {
                finish(false, 409, "")
                return
            }
            let share = UIActivityViewController(activityItems: [text], applicationActivities: nil)
            share.popoverPresentationController?.sourceView = root
            share.popoverPresentationController?.sourceRect = CGRect(x: root.bounds.midX, y: root.bounds.midY, width: 1, height: 1)
            share.completionWithItemsHandler = { _, sent, _, error in
                finish(sent, error == nil ? 200 : 0, error?.localizedDescription ?? (sent ? "sharedAction" : "dismissedAction"))
            }
            host.present(share, animated: true)
        case ("alert", "ask"):
            guard args.count == 3, let choices = args[2] as? [[String]], let host = root?.window?.rootViewController,
                  host.presentedViewController == nil else {
                finish(false, 409, "")
                return
            }
            let alert = UIAlertController(title: text, message: args[1] as? String, preferredStyle: .alert)
            for (index, choice) in choices.enumerated() where choice.count == 2 {
                let style: UIAlertAction.Style = choice[1] == "destructive" ? .destructive : choice[1] == "cancel" ? .cancel : .default
                alert.addAction(UIAlertAction(title: choice[0], style: style) { _ in finish(true, index, choice[0]) })
            }
            if alert.actions.isEmpty {
                alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in finish(true, 0, "OK") })
            }
            host.present(alert, animated: true)
        case ("console", "log"):
            print(text)
            finish(true, 200, "")
        case ("blood-native:screen-reader", "announce"):
            UIAccessibility.post(notification: .announcement, argument: text)
            finish(true, 200, "")
        default:
            finish(false, 404, "Unsupported service: \(name).\(method)")
        }
    }
}

typealias NativeEvent = (String, [String: Any]) -> Void

#if !WITHOUT_FilmView
final class FilmView: UIView {
    override class var layerClass: AnyClass { AVPlayerLayer.self }
    private var surface: AVPlayerLayer { layer as! AVPlayerLayer }
    private var source: String?
    private var send: NativeEvent?
    private var ready: NSKeyValueObservation?
    private var failure: NSKeyValueObservation?
    private var ended: NSObjectProtocol?
    private var looping = false

    deinit {
        if let ended { NotificationCenter.default.removeObserver(ended) }
    }

    func clearPlayer() {
        source = nil
        ready = nil
        failure = nil
        if let ended { NotificationCenter.default.removeObserver(ended) }
        ended = nil
        looping = false
        surface.player?.pause()
        surface.player = nil
    }

    func configure(props: [String: Any], send: @escaping NativeEvent) {
        self.send = send
        surface.videoGravity = props["contentFit"] as? String == "cover" ? .resizeAspectFill : .resizeAspect
        let next = props["player"] as? String
        guard next != source else { return }
        clearPlayer()
        guard let raw = next else { return }
        guard let spec = try? JSONSerialization.jsonObject(with: Data(raw.utf8)) as? [Any],
              let args = spec.last as? [Any], let uri = (args.first as? [String: Any])?["uri"] as? String,
              let url = URL(string: uri), url.scheme != nil else {
            DispatchQueue.main.async { [weak self] in
                guard let self, self.source == nil else { return }
                self.send?("topMissing", ["retry": true])
            }
            return
        }
        source = raw
        let item = AVPlayerItem(url: url)
        let player = AVPlayer(playerItem: item)
        surface.player = player
        ready = surface.observe(\.isReadyForDisplay, options: [.initial, .new]) { [weak self] layer, _ in
            guard layer.isReadyForDisplay else { return }
            DispatchQueue.main.async {
                guard let self, self.surface.player === player, self.ready != nil else { return }
                self.ready = nil
                self.send?("topFirstFrameRender", [:])
            }
        }
        failure = item.observe(\.status, options: [.initial, .new]) { [weak self] item, _ in
            guard item.status == .failed else { return }
            DispatchQueue.main.async {
                guard let self, self.surface.player === player else { return }
                self.send?("topMissing", ["retry": true])
            }
        }
        ended = NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main) { [weak self] _ in
            guard let self, self.looping else { return }
            self.surface.player?.seek(to: .zero)
            self.surface.player?.play()
        }
    }

    func call(_ method: String, _ args: Any) {
        switch method {
        case "player.loop": looping = (args as? [Any])?.first as? Bool == true
        case "player.play": surface.player?.play()
        case "player.pause": surface.player?.pause()
        default: break
        }
    }
}

#endif

#if !WITHOUT_Camera
private final class Capture {
    let session = AVCaptureSession()
    private let queue = DispatchQueue(label: "blood.native.capture")
    private let codes = AVCaptureMetadataOutput()

    func stop() {
        queue.async { [self] in
            if session.isRunning { session.stopRunning() }
        }
    }

    func start(_ position: AVCaptureDevice.Position, scanning: Bool, delegate: AVCaptureMetadataOutputObjectsDelegate, fail: @escaping () -> Void) {
        queue.async { [self, weak delegate] in
            guard let delegate else { return }
            session.beginConfiguration()
            session.inputs.forEach { session.removeInput($0) }
            session.outputs.forEach { session.removeOutput($0) }
            guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: position),
                  let input = try? AVCaptureDeviceInput(device: device), session.canAddInput(input) else {
                session.commitConfiguration()
                DispatchQueue.main.async(execute: fail)
                return
            }
            session.addInput(input)
            if scanning {
                guard session.canAddOutput(codes) else {
                    session.commitConfiguration()
                    DispatchQueue.main.async(execute: fail)
                    return
                }
                session.addOutput(codes)
                codes.setMetadataObjectsDelegate(delegate, queue: .main)
                guard codes.availableMetadataObjectTypes.contains(.qr) else {
                    session.commitConfiguration()
                    DispatchQueue.main.async(execute: fail)
                    return
                }
                codes.metadataObjectTypes = [.qr]
            }
            session.commitConfiguration()
            if !session.isRunning { session.startRunning() }
            if !session.isRunning { DispatchQueue.main.async(execute: fail) }
        }
    }
}

final class CameraView: UIView, AVCaptureMetadataOutputObjectsDelegate {
    override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
    private let capture = Capture()
    private var send: NativeEvent?
    private var facing: AVCaptureDevice.Position = .back
    private var scanning = false
    private var active = false
    private var running = false
    private var reportedDisabled = false

    deinit { capture.stop() }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        refresh()
    }

    func configure(props: [String: Any], send: @escaping NativeEvent) {
        self.send = send
        let side: AVCaptureDevice.Position = props["facing"] as? String == "front" ? .front : .back
        let scan = props["barcodeScannerEnabled"] as? Bool == true
        let changed = side != facing || scanning != scan
        facing = side
        scanning = scan
        active = props["active"] as? Bool != false
        refresh(changed)
    }

    private func refresh(_ changed: Bool = false) {
        guard active, window != nil else {
            reportedDisabled = false
            if running { capture.stop() }
            running = false
            return
        }
        guard !running || changed else { return }
        if let enabled = Bundle.main.object(forInfoDictionaryKey: "PlasmaModules") as? [String], !enabled.contains("ExpoCamera") {
            guard !reportedDisabled else { return }
            reportedDisabled = true
            DispatchQueue.main.async { [weak self] in
                guard let self, self.reportedDisabled else { return }
                self.send?("topMountError", [:])
            }
            return
        }
        let preview = layer as! AVCaptureVideoPreviewLayer
        if preview.session == nil { preview.session = capture.session }
        preview.videoGravity = .resizeAspectFill
        running = true
        capture.start(facing, scanning: scanning, delegate: self) { [weak self] in
            guard let self, self.running else { return }
            self.send?("topMountError", [:])
        }
    }

    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
        guard running, scanning, let code = objects.compactMap({ ($0 as? AVMetadataMachineReadableCodeObject)?.stringValue }).first else { return }
        send?("topBarcodeScanned", ["data": code, "type": "qr"])
    }
}
#endif
