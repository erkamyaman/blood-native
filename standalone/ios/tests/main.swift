import LocalAuthentication
import UIKit
import AVFoundation
import SQLite3

final class Engine {
    var onCall: (Int, String, String, Any) -> Void = { _, _, _, _ in }
    var onCancel: (Int) -> Void = { _ in }
    var responses: [Int: [(Bool, Int, String)]] = [:]

    func reply(_ token: Int, _ ok: Bool, _ status: Int, _ body: String, _ more: Bool = false) {
        responses[token, default: []].append((ok, status, body))
    }
}

var state: AVAuthorizationStatus = .notDetermined
var prompts = 0
let access = CameraAccess(available: { true }, status: { state }, request: { callback in
    prompts += 1
    state = .denied
    callback(false)
})
func checkAccess(_ request: Bool, granted: Bool, ask: Bool) {
    var body: [String: Bool]?
    access.check(requesting: request) { ok, status, text in
        precondition(ok && status == 200)
        body = try? JSONDecoder().decode([String: Bool].self, from: Data(text.utf8))
    }
    precondition(body == ["granted": granted, "canAskAgain": ask])
}
checkAccess(false, granted: false, ask: true)
precondition(prompts == 0)
checkAccess(true, granted: false, ask: false)
checkAccess(true, granted: false, ask: false)
state = .restricted
checkAccess(true, granted: false, ask: false)
state = .authorized
checkAccess(false, granted: true, ask: false)
precondition(prompts == 1)

let engine = Engine()
let root = UIView()
let modules = Modules(engine: engine, root: root)
engine.onCall(1, "ExpoCamera", "getCameraPermissionsAsync", [])
engine.onCall(2, "ExpoCamera", "requestCameraPermissionsAsync", [])
engine.onCall(3, "unknown", "missing", [])
engine.onCall(4, "fonts", "load", [])
engine.onCancel(4)
engine.onCall(5, "heart", "beat", [])
engine.onCall(6, "linking", "url", [true])
modules.open(URL(string: "tour://camera")!)
engine.onCancel(6)
modules.open(URL(string: "tour://haptics")!, launch: true)
engine.onCall(8, "linking", "url", [true])
engine.onCancel(8)
engine.onCall(9, "linking", "url", [false])
modules.open(URL(string: "tour://next")!)
engine.onCall(7, "app", "state", [])
NotificationCenter.default.post(name: UIApplication.didEnterBackgroundNotification, object: nil)
NotificationCenter.default.post(name: UIApplication.didBecomeActiveNotification, object: nil)
engine.onCancel(7)
NotificationCenter.default.post(name: UIApplication.didEnterBackgroundNotification, object: nil)
let feedback = ["select", "light", "medium", "heavy", "success", "warning", "error"]
for (index, name) in feedback.enumerated() {
    engine.onCall(index + 10, "haptics", "play", [name])
}
let end = Date(timeIntervalSinceNow: 3)
while engine.responses[5] == nil && Date() < end {
    RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.03))
}
engine.onCancel(5)
RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.9))
for token in [1, 2] {
    precondition(engine.responses[token]?.first?.0 == false)
    precondition(engine.responses[token]?.first?.1 == 503)
}
precondition(engine.responses[3]?.first?.1 == 404)
precondition(engine.responses[4] == nil)
precondition(engine.responses[5]?.map { $0.2 } == ["1"])
precondition(engine.responses[6]?.map { $0.2 } == ["tour://camera"])
precondition(engine.responses[8] == nil)
precondition(engine.responses[9]?.map { $0.2 } == ["tour://next"], "Cancelled launch link leaked into the new subscription")
precondition(engine.responses[7]?.map { $0.2 } == ["background", "active"])
for index in feedback.indices {
    precondition(engine.responses[index + 10]?.first?.0 == true)
}
engine.onCancel(9)
modules.open(URL(string: "tour://launch")!, launch: true)
modules.open(URL(string: "tour://early")!)
engine.onCall(18, "linking", "url", [true])
modules.open(URL(string: "tour://second")!)
RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.05))
precondition(engine.responses[18]?.map { $0.2 } == ["tour://launch", "tour://second"], "URLs were delivered out of order")
engine.onCancel(18)
engine.onCall(19, "linking", "url", [true])
RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.05))
precondition(engine.responses[19] == nil)
engine.onCancel(19)
print("Passed simulator checks for camera unavailability, haptic dispatch, links, lifecycle, subscriptions and cancellation.")

func checkStorage() throws {
    let namespace = "blood.tests." + UUID().uuidString
    let directory = FileManager.default.temporaryDirectory.appending(component: namespace)
    let defaults = UserDefaults(suiteName: namespace)!
    let board = UIPasteboard.withUniqueName()
    defer {
        try? FileManager.default.removeItem(at: directory)
        defaults.removePersistentDomain(forName: namespace)
        UIPasteboard.remove(withName: board.name)
    }
    let engine = Engine()
    let storage = NativeStorage(directory: directory, defaults: defaults, service: namespace, clipboard: { board })
    let modules = Modules(engine: engine, root: root, storage: storage)
    defer { withExtendedLifetime(modules) {} }
    var token = 0
    func expect(_ module: String, _ method: String, _ args: [Any], _ body: String = "", _ status: Int = 200) {
        token += 1
        engine.onCall(token, module, method, args)
        let end = Date(timeIntervalSinceNow: 3)
        while engine.responses[token] == nil && Date() < end {
            RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.01))
        }
        guard let (ok, code, value) = engine.responses[token]?.first else { fatalError("No response from \(module).\(method)") }
        precondition(ok == (status == 200) && code == status && value == body, "\(module).\(method) gave \(code), expected \(status)")
        precondition(engine.responses[token]?.count == 1)
    }
    modules.register("test", "echo") { _, reply in
        reply(true, 200, "first")
        reply(true, 200, "duplicate")
    }
    var cancellations = 0
    modules.registerCancellable("test", "cancel") { _, reply in
        reply(true, 200, "")
        return { cancellations += 1 }
    }
    engine.onCall(99, "test", "cancel", [])
    engine.onCancel(99)
    engine.onCancel(99)
    expect("test", "echo", [], "first")
    precondition(engine.responses[99] == nil && cancellations == 1)
    expect("test", "cancel", [])
    engine.onCancel(token)
    precondition(cancellations == 1)
    for name in ["storage", "secure"] {
        expect(name, "set", ["sample"], "", 400)
        expect(name, "get", ["sample"], "", 404)
        expect(name, "set", ["sample", ""])
        expect(name, "get", ["sample"], "")
        expect(name, "set", ["sample", "🩸"])
        expect(name, "get", ["sample"], "🩸")
        if name == "storage" { expect(name, "load", ["sample"], "🩸") }
        expect(name, "remove", ["sample"])
        expect(name, "get", ["sample"], "", 404)
    }
    expect("files", "write", ["tour.txt", "Hello 🩸"])
    expect("files", "read", ["tour.txt"], "Hello 🩸")
    expect("files", "list", [], #"["tour.txt"]"#)
    for path in ["../escape", "/absolute", "folder/file", ".hidden", "abc\0def", ""] {
        expect("files", "write", [path, "x"], "", 400)
    }
    let link = directory.appending(component: "link")
    try FileManager.default.createSymbolicLink(at: link, withDestinationURL: directory.appending(component: "tour.txt"))
    expect("files", "read", ["link"], "", 400)
    expect("files", "write", ["link", "x"], "", 400)
    expect("files", "remove", ["link"], "", 400)
    expect("files", "read", ["tour.txt"], "Hello 🩸")
    expect("files", "remove", ["tour.txt"])
    expect("files", "read", ["tour.txt"], "", 404)
    expect("files", "list", [], "[]")
    expect("clipboard", "copy", ["private board"])
    expect("clipboard", "hasText", [], "true")
    expect("clipboard", "hasText", [true], "", 400)
    expect("clipboard", "read", [], "private board")
    print("Passed registry, Keychain, preferences, sandbox files and private pasteboard checks.")
}
try checkStorage()

final class Fixture: URLProtocol {
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        precondition(request.httpMethod == "POST")
        precondition(request.value(forHTTPHeaderField: "X-Test") == "tour")
        let response = HTTPURLResponse(url: request.url!, statusCode: 422, httpVersion: nil, headerFields: nil)!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data("check input".utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
    override func stopLoading() {}
}

let config = URLSessionConfiguration.ephemeral
config.protocolClasses = [Fixture.self]
modules.installServices(session: URLSession(configuration: config))
engine.onCall(501, "http", "fetch", ["file:///tmp/file"])
engine.onCall(502, "http", "fetch", ["https://example.invalid", ["method":"POST", "headers":["X-Test":"tour"], "body":"demo"]])
engine.onCall(503, "sensors", "acceleration", [])
engine.onCall(504, "network", "state", [])
engine.onCall(505, "locale", "current", [])
engine.onCall(506, "device", "info", [])
engine.onCall(507, "accessibility", "state", [])
engine.onCall(508, "battery", "state", [])
engine.onCall(509, "sensors", "gyroscope", [])
engine.onCall(510, "sensors", "magnetometer", [])
let deadline = Date().addingTimeInterval(4)
while (501...510).contains(where: { engine.responses[$0] == nil }) && Date() < deadline {
    RunLoop.main.run(until: Date().addingTimeInterval(0.02))
}
precondition(engine.responses[501]?.first?.1 == 0)
precondition(engine.responses[502]?.first?.1 == 422 && engine.responses[502]?.first?.2 == "check input")
for id in [503,508,509,510] { precondition([200,503].contains(engine.responses[id]?.first?.1 ?? -1)) }
for id in 504...507 {
    let reply = engine.responses[id]!.first!
    precondition(reply.0 && reply.1 == 200)
    precondition((try? JSONSerialization.jsonObject(with: Data(reply.2.utf8))) is [String: Any])
}
print("Passed HTTP, sensors, network, locale, device, accessibility and battery checks")

func request(_ token: Int, _ module: String, _ method: String, _ args: [Any] = [], status: Int = 200) -> String {
    engine.onCall(token, module, method, args)
    let deadline = Date().addingTimeInterval(4)
    while engine.responses[token] == nil && Date() < deadline {
        RunLoop.main.run(until: Date().addingTimeInterval(0.01))
    }
    guard let reply = engine.responses[token]?.first else { fatalError("No reply from \(module).\(method)") }
    precondition(reply.1 == status && reply.0 == (status == 200), "\(module).\(method) replied \(reply)")
    return reply.2
}

for (index, style) in ["decimal", "percent", "currency"].enumerated() {
    let text = request(550 + index, "locale", "format", [0.25, style])
    precondition(!text.isEmpty && text != "null")
}
_ = request(553, "locale", "format", [true, "decimal"], status: 400)
_ = request(554, "locale", "format", [0, "unknown"], status: 400)
let preferences = try! JSONSerialization.jsonObject(with: Data(request(541, "locale", "preferences").utf8)) as! [String: Any]
precondition(["rtl", "ltr"].contains(preferences["direction"] as! String))
precondition(preferences["metric"] is Bool && preferences["region"] is String && preferences["currency"] is String)
let available = try! JSONSerialization.jsonObject(with: Data(request(542, "sensors", "available").utf8)) as! [String: Bool]
precondition(Set(available.keys) == ["acceleration", "gyroscope", "magnetometer"])
precondition(Double(request(543, "screen", "fontScale"))! > 0)
_ = request(544, "sensors", "available", [false], status: 400)
_ = request(545, "screen", "fontScale", [true], status: 400)
_ = request(546, "locale", "preferences", [true], status: 400)
print("Passed locale preferences, sensor availability and font scale checks")

func checkDatabase() throws {
    let folder = FileManager.default.temporaryDirectory.appending(component: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: folder) }
    let path = folder.appending(component: "test.sqlite")
    modules.installDatabase(file: path)
    var token = 600
    @discardableResult
    func execute(_ sql: String, _ values: [Any] = [], status: Int = 200) -> [String: Any] {
        token += 1
        let body = request(token, "sqlite", "execute", [sql, values], status: status)
        if status != 200 { return [:] }
        return try! JSONSerialization.jsonObject(with: Data(body.utf8)) as! [String: Any]
    }
    execute("CREATE TABLE entries(id INTEGER PRIMARY KEY, name TEXT UNIQUE, weight REAL, payload BLOB, extra TEXT)")
    let input = "'); DROP TABLE entries;-- 🩸\0still here"
    let add = "INSERT INTO entries VALUES (?, ?, ?, ?, ?)"
    let values: [Any] = [Int64.max, input, 2.5, ["base64": "AAH/"], NSNull()]
    precondition(execute(add, values)["changes"] as? Int == 1)
    execute(add, values, status: 409)
    modules.installDatabase(file: path)
    let result = execute("SELECT id, name, weight, payload, extra FROM entries WHERE name = ?", [input])
    precondition(result["columns"] as? [String] == ["id", "name", "weight", "payload", "extra"])
    let rows = result["rows"] as! [[Any]]
    precondition(rows.count == 1 && (rows[0][0] as? NSNumber)?.int64Value == Int64.max)
    precondition(rows[0][1] as? String == input && rows[0][2] as? Double == 2.5)
    precondition(rows[0][3] as? [String: String] == ["base64": "AAH/"] && rows[0][4] is NSNull)
    let flags = execute("SELECT ?, ?, ?", [true, false, ["base64": ""]])["rows"] as! [[Any]]
    precondition(flags[0][0] as? Int == 1 && flags[0][1] as? Int == 0)
    precondition(flags[0][2] as? [String: String] == ["base64": ""])
    execute("SELECT ?", [], status: 400)
    execute("SELECT ?", [["base64": "wrong!"]], status: 400)
    execute("SELECT ?", [[:]], status: 400)
    execute("DELETE FROM entries; SELECT 1", status: 400)
    execute("ATTACH DATABASE ':memory:' AS other", status: 400)
    execute("DELETE FROM entries\0SELECT 1", status: 400)
    execute("BEGIN", status: 400)
    precondition(execute("DELETE FROM entries")["changes"] as? Int == 1)
    precondition((execute("SELECT * FROM entries")["rows"] as? [[Any]])?.isEmpty == true)
    @discardableResult
    func batch(_ commands: [[Any]], status: Int = 200) -> [[String: Any]] {
        token += 1
        let body = request(token, "sqlite", "batch", [commands], status: status)
        if status != 200 { return [] }
        return try! JSONSerialization.jsonObject(with: Data(body.utf8)) as! [[String: Any]]
    }
    let insert: [Any] = ["INSERT INTO entries (name) VALUES (?)", ["batch"]]
    let read: [Any] = ["SELECT name, '?;''--' FROM entries", []]
    let saved = batch([insert, read])
    precondition(saved.count == 2 && saved[0]["changes"] as? Int == 1 && saved[1]["changes"] as? Int == 0)
    precondition(saved[1]["rows"] as? [[String]] == [["batch", "?;'--"]])
    let update: [Any] = ["UPDATE entries SET name = ?", ["changed"]]
    batch([update, ["INSERT INTO entries(name) VALUES (?)", ["changed"]]], status: 409)
    batch([], status: 400)
    for bad in ["COMMIT", "SAVEPOINT nested", "SELECT ?1", "SELECT 1; SELECT 2", "SELECT 1 -- comment", "SELECT * FROM absent"] {
        batch([update, [bad, []]], status: 400)
    }
    batch([update, ["SELECT ?", []]], status: 400)
    batch([update, ["SELECT 1"]], status: 400)
    precondition(execute("SELECT name FROM entries")["rows"] as? [[String]] == [["batch"]])
    execute("CREATE TABLE child(ref INTEGER REFERENCES entries(id) DEFERRABLE INITIALLY DEFERRED)")
    batch([update, ["INSERT INTO child VALUES (-1)", []]], status: 409)
    precondition(execute("SELECT name FROM entries")["rows"] as? [[String]] == [["batch"]])
    precondition((execute("SELECT * FROM child")["rows"] as? [[Any]])?.isEmpty == true)
    let oldEngine = Engine()
    let oldSession = Modules(engine: oldEngine, root: root)
    oldSession.installDatabase(file: path)
    var connection: OpaquePointer?
    precondition(sqlite3_open(path.path, &connection) == SQLITE_OK)
    guard let lock = connection else { fatalError("Cannot open test database") }
    defer { sqlite3_close(lock) }
    precondition(sqlite3_exec(lock, "BEGIN IMMEDIATE", nil, nil, nil) == SQLITE_OK)
    oldEngine.onCall(1, "sqlite", "execute", ["UPDATE entries SET name = ?", ["saved"]])
    oldSession.shutdown()
    modules.installDatabase(file: path)
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
        precondition(sqlite3_exec(lock, "ROLLBACK", nil, nil, nil) == SQLITE_OK)
    }
    let restored = execute("SELECT name FROM entries")["rows"] as? [[String]]
    precondition(restored == [["saved"]], "Restart read stale SQLite data: \(String(describing: restored))")
    precondition(oldEngine.responses.isEmpty)
    print("Passed SQLite restart ordering and suppression of old callbacks")
    print("Passed atomic batch commit, read-after-write, validation, rollback and deferred constraint checks")
    print("Passed SQLite persistence, bound arguments, typed rows, invalid input and deletion")
}
try checkDatabase()

func checkSystem() {
    var awake = false
    var speech: [String] = []
    var display: DisplayState? = DisplayState(width: 420, height: 920, scale: 3, brightness: 0.65)
    let system = NativeSystem(display: { display }, awake: { awake = $0 },
                              speak: { speech.append($0) }, stop: { speech.removeAll() })
    modules.installSystem(system)
    let info = request(701, "app", "info")
    precondition((try? JSONSerialization.jsonObject(with: Data(info.utf8))) is [String: String])
    let screen = request(702, "screen", "info")
    let size = try! JSONSerialization.jsonObject(with: Data(screen.utf8)) as! [String: Double]
    precondition(size == ["width": 420, "height": 920, "scale": 3])
    precondition(Double(request(703, "screen", "brightness")) == 0.65)
    precondition(request(711, "screen", "orientation") == "portrait")
    display = DisplayState(width: 920, height: 420, scale: 3, brightness: 0.65)
    precondition(request(712, "screen", "orientation") == "landscape")
    precondition(["true", "false"].contains(request(713, "battery", "lowPower")))
    let calendar = request(714, "locale", "calendar")
    let settings = try! JSONSerialization.jsonObject(with: Data(calendar.utf8)) as! [String: Any]
    precondition(settings["uses24hourClock"] is Bool && (1...7).contains(settings["firstWeekday"] as! Int))
    display = nil
    _ = request(715, "screen", "orientation", status: 503)
    _ = request(704, "screen", "brightness", status: 503)
    _ = request(705, "screen", "keepAwake", [true])
    precondition(awake)
    _ = request(706, "screen", "keepAwake", ["false"], status: 400)
    precondition(awake)
    _ = request(707, "screen", "keepAwake", [false])
    precondition(!awake)
    _ = request(708, "speech", "speak", [""], status: 400)
    _ = request(709, "speech", "speak", ["Hello Tour"])
    precondition(speech == ["Hello Tour"])
    _ = request(710, "speech", "stop")
    precondition(speech.isEmpty)
    print("Passed metadata, injected screen, keep awake and speech checks")
}
checkSystem()

final class TestClipDevice: ClipDevice {
    var permission: AVAudioApplication.recordPermission = .undetermined
    var prompts = 0
    var fail = false
    var path: URL?
    var completed: (() -> Void)?
    func ask(_ done: @escaping (Bool) -> Void) {
        prompts += 1
        permission = .denied
        done(false)
    }
    func start(_ url: URL, recording: Bool, ended: @escaping () -> Void) throws {
        path = url
        completed = ended
        if recording { try Data([1, 2, 3]).write(to: url) }
        if fail { throw CocoaError(.fileWriteUnknown) }
    }
    func stop() { completed = nil }
}

func checkClip() {
    let device = TestClipDevice()
    modules.installAudio(device)
    var token = 800
    @discardableResult func call(_ name: String, _ status: Int = 200) -> [String: Bool] {
        token += 1
        let value = request(token, "audio", name, status: status)
        if status != 200 || value.isEmpty { return [:] }
        return try! JSONDecoder().decode([String: Bool].self, from: Data(value.utf8))
    }
    for (index, name) in ["record", "finish", "play", "stop", "clear", "status", "permission", "requestPermission"].enumerated() {
        _ = request(900 + index, "audio", name, [true], status: 400)
    }
    precondition(call("permission") == ["granted": false, "canAskAgain": true])
    call("record", 403)
    precondition(device.prompts == 0)
    precondition(call("requestPermission") == ["granted": false, "canAskAgain": false])
    call("requestPermission")
    precondition(device.prompts == 1)
    call("play", 404)
    call("finish", 409)
    device.permission = .granted
    precondition(call("permission") == ["granted": true, "canAskAgain": false])
    device.fail = true
    call("record", 503)
    precondition(!FileManager.default.fileExists(atPath: device.path!.path))
    device.fail = false
    call("record")
    let original = device.path!
    precondition(call("status") == ["recording": true, "playing": false, "hasClip": false])
    call("record", 409)
    call("play", 409)
    call("finish")
    call("play")
    precondition(call("status") == ["recording": false, "playing": true, "hasClip": true])
    call("record", 409)
    device.completed?()
    precondition(call("status")["playing"] == false)
    call("record")
    let interrupted = device.path!
    NotificationCenter.default.post(name: UIApplication.didEnterBackgroundNotification, object: nil)
    precondition(!FileManager.default.fileExists(atPath: interrupted.path))
    call("play", 409)
    call("record", 409)
    NotificationCenter.default.post(name: UIApplication.willEnterForegroundNotification, object: nil)
    call("play")
    precondition(device.path == original)
    call("stop")
    call("stop")
    call("record")
    call("finish")
    precondition(!FileManager.default.fileExists(atPath: original.path))
    call("play")
    call("clear")
    precondition(!FileManager.default.fileExists(atPath: device.path!.path))
    precondition(call("status") == ["recording": false, "playing": false, "hasClip": false])
    call("play", 404)
    print("Passed injected audio permissions, recording, playback, interruption, replacement and removal")
}
checkClip()

final class FakeBiometricSession: BiometricSession {
    var state: BiometricResult = .ok
    var invalidated = false
    var done: ((BiometricResult) -> Void)?
    func status() -> BiometricResult { state }
    func verify(_ reason: String, _ done: @escaping (BiometricResult) -> Void) {
        precondition(reason == "Unlock")
        self.done = done
    }
    func invalidate() { invalidated = true }
}

func checkBiometrics() {
    var sessions: [FakeBiometricSession] = []
    var state: BiometricResult = .ok
    modules.installBiometrics {
        let session = FakeBiometricSession()
        session.state = state
        sessions.append(session)
        return session
    }
    func check(_ token: Int, _ reason: String, _ key: String = "authenticated") {
        RunLoop.main.run(until: Date().addingTimeInterval(0.025))
        precondition(engine.responses[token]?.count == 1)
        let (ok, status, body) = engine.responses[token]![0]
        let parsed = try! JSONSerialization.jsonObject(with: Data(body.utf8)) as! [String: Any]
        precondition(ok && status == 200 && parsed[key] as? Bool == (reason == "ok") && parsed["reason"] as? String == reason)
    }
    func begin(_ token: Int) {
        engine.onCall(token, "biometrics", "authenticate", ["Unlock"])
    }
    for (index, values) in [[], ["  \n"], [0], ["A", "B"]].enumerated() {
        _ = request(1000 + index, "biometrics", "authenticate", values, status: 400)
    }
    _ = request(1004, "biometrics", "status", ["extra"], status: 400)
    precondition(sessions.isEmpty)
    for (i, value) in [BiometricResult.ok, .unavailable, .locked, .notEnrolled].enumerated() {
        state = value
        engine.onCall(1010 + i, "biometrics", "status", [])
        check(1010 + i, value.rawValue, "available")
        if state != .ok {
            begin(1020 + i)
            check(1020 + i, value.rawValue)
        }
        precondition(sessions.last!.done == nil)
    }
    state = .ok
    begin(1030)
    let first = sessions.last!
    _ = request(1031, "biometrics", "authenticate", ["Unlock"], status: 409)
    engine.onCancel(1030)
    precondition(first.invalidated)
    begin(1032)
    first.done?(.ok)
    sessions.last!.done?(.failed)
    check(1032, "failed")
    precondition(engine.responses[1030] == nil)
    begin(1033)
    let interrupted = sessions.last!
    NotificationCenter.default.post(name: UIApplication.didEnterBackgroundNotification, object: nil)
    precondition(interrupted.invalidated)
    interrupted.done?(.ok)
    check(1033, "cancelled")
    _ = request(1034, "biometrics", "authenticate", ["Unlock"], status: 409)
    NotificationCenter.default.post(name: UIApplication.willEnterForegroundNotification, object: nil)
    begin(1035)
    sessions.last!.done?(.ok)
    sessions.last!.done?(.failed)
    check(1035, "ok")
    for (code, expected) in [(LAError.Code.biometryLockout, BiometricResult.locked), (.userCancel, .cancelled), (.biometryNotEnrolled, .notEnrolled), (.biometryNotAvailable, .unavailable), (.authenticationFailed, .failed)] {
        let error = NSError(domain: LAError.errorDomain, code: code.rawValue)
        precondition(BiometricResult.failure(error, fallback: .failed) == expected)
    }
    print("Passed injected biometric availability, denial, cancellation, late replies and success")
}
checkBiometrics()

func checkCrypto() {
    let uuid = request(1100, "crypto", "randomUUID")
    precondition(uuid != request(1101, "crypto", "randomUUID"))
    precondition(uuid.range(of: "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", options: .regularExpression) != nil)
    _ = request(1102, "crypto", "randomUUID", ["unexpected"], status: 400)
    _ = request(1103, "crypto", "digest", ["SHA256"], status: 400)
    _ = request(1104, "crypto", "digest", ["SHA256", 1], status: 400)
    _ = request(1105, "crypto", "digest", ["MD5", "abc"], status: 400)
    precondition(request(1106, "crypto", "digest", ["SHA256", "abc"]) ==
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
    precondition(request(1107, "crypto", "digest", ["SHA-384", ""]) ==
        "38b060a751ac96384cd9327eb1b1e36a21fdb71114be07434c0cc7bf63f6e1da274edebfe76f65fbd51ad2f14898b95b")
    precondition(request(1108, "crypto", "digest", ["SHA512", "🩸"]) ==
        "06754c80da4dde16d82cfc114e473997c76303dfa64644d42599af877ad946840e38190667aefe659f0dbf60ad4162cfae0add35b131f0e96c29c3cfcd2deb52")
    print("Passed UUID v4 and UTF-8 digest checks")
}
checkCrypto()

let interrupted = TestClipDevice()
interrupted.permission = .granted
modules.installAudio(interrupted)
_ = request(9950, "audio", "record")
precondition(interrupted.completed != nil)
modules.shutdown()
modules.shutdown()
precondition(interrupted.completed == nil && !FileManager.default.fileExists(atPath: interrupted.path!.path))
print("Passed interrupted recording cleanup")
