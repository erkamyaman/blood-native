import UIKit

@main
final class App: UIResponder, UIApplicationDelegate {}

final class Scene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        let controller = TourController()
        window.rootViewController = controller
        for context in options.urlContexts { controller.open(context.url, launch: true) }
        self.window = window
        window.makeKeyAndVisible()
        if let name = ProcessInfo.processInfo.environment["TOUR_PAGE"] {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                if name == "menu" { _ = controller.renderer.tap("Explore demos") }
                else if let url = URL(string: "bloodtour://\(name)") { controller.open(url, launch: false) }
            }
        }
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        (window?.rootViewController as? TourController)?.setSceneActive(true)
    }

    func sceneWillResignActive(_ scene: UIScene) {
        (window?.rootViewController as? TourController)?.setSceneActive(false)
    }

    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        guard let controller = window?.rootViewController as? TourController else { return }
        for context in contexts { controller.open(context.url, launch: false) }
    }
}

final class TourController: UIViewController {
    let engine = Engine()
    lazy var modules = Modules(engine: engine, root: view)
    lazy var renderer = Renderer(root: view, engine: engine)
    private var started = false
    private var keyboard: CGFloat = 0

    private let profile = ProcessInfo.processInfo.environment["PLASMA_PROFILE"] == "1" ? RenderSample() : nil
    private var visible = false

    override var keyCommands: [UIKeyCommand]? {
        guard let keys = Bundle.main.infoDictionary?["PlasmaShortcuts"] as? [String: String] else { return super.keyCommands }
        return (super.keyCommands ?? []) + keys.sorted { $0.key < $1.key }.map { key, title in
            let command = UIKeyCommand(input: key, modifierFlags: .command, action: #selector(shortcut(_:)))
            command.discoverabilityTitle = title
            return command
        }
    }

    @objc private func shortcut(_ sender: UIKeyCommand) {
        guard let key = sender.input, let url = URL(string: "plasma-key://\(key)") else { return }
        open(url, launch: false)
    }

    func open(_ url: URL, launch: Bool) {
        loadViewIfNeeded()
        modules.open(url, launch: launch)
    }

    func setSceneActive(_ active: Bool) {
        if !active { profile?.stop() }
        engine.setFramesActive(active && visible)
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        visible = true
        setSceneActive(view.window?.windowScene?.activationState == .foregroundActive)
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        visible = false
        setSceneActive(false)
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        engine.setFramesActive(false)
        view.backgroundColor = .black
        #if !WITHOUT_Services
        modules.installServices()
        #endif
        #if !WITHOUT_Audio
        modules.installAudio()
        #endif
        #if !WITHOUT_Compose
        modules.installCompose(root: view)
        #endif
        #if !WITHOUT_ImageOps
        modules.installImageOps()
        #endif
        #if !WITHOUT_Biometrics
        modules.installBiometrics()
        #endif
        #if !WITHOUT_DeviceServices
        modules.installDeviceServices()
        #endif
        #if !WITHOUT_Pickers
        modules.installPickers(root: view)
        #endif
        #if !WITHOUT_Database
        modules.installDatabase()
        #endif
        #if !WITHOUT_Services
        modules.installSystem(.live(view))
        #endif
        #if WITH_BluetoothLE
        modules.installBluetooth()
        #endif
        #if WITH_TagReader
        modules.installNFC()
        #endif
        #if PLASMA_WIDGET
        modules.installWidget()
        #endif
        _ = renderer
        engine.onChange = { [weak self] in
            guard let self else { return }
            if let profile = self.profile, self.visible, self.view.window?.windowScene?.activationState == .foregroundActive {
                profile.measure { self.renderer.render() }
            } else { self.renderer.render() }
        }
        engine.onStop = { [weak self] in
            DispatchQueue.main.async { self?.showRecovery() }
        }
        NotificationCenter.default.addObserver(self, selector: #selector(resize), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
    }

    private func showRecovery() {
        profile?.stop()
        modules.shutdown()
        renderer.stopMedia()
        UIApplication.shared.isIdleTimerDisabled = false
        presentedViewController?.dismiss(animated: false)
        view.endEditing(true)
        let overlay = UIView(frame: view.bounds)
        overlay.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        overlay.backgroundColor = UIColor.black.withAlphaComponent(0.6)
        overlay.accessibilityViewIsModal = true
        if Engine.requiresRelaunch {
            let notice = UILabel()
            notice.font = .preferredFont(forTextStyle: .headline)
            notice.adjustsFontForContentSizeCategory = true
            notice.numberOfLines = 0
            notice.textColor = .white
            notice.textAlignment = .center
            notice.text = "The app stopped. Swipe it away in the app switcher and open it again. Unsaved changes may be lost."
            notice.translatesAutoresizingMaskIntoConstraints = false
            overlay.backgroundColor = .black
            overlay.addSubview(notice)
            view.addSubview(overlay)
            NSLayoutConstraint.activate([
                notice.centerYAnchor.constraint(equalTo: overlay.centerYAnchor),
                notice.leadingAnchor.constraint(equalTo: overlay.safeAreaLayoutGuide.leadingAnchor, constant: 24),
                notice.trailingAnchor.constraint(equalTo: overlay.safeAreaLayoutGuide.trailingAnchor, constant: -24)
            ])
            UIAccessibility.post(notification: .screenChanged, argument: notice)
            return
        }
        let restart = UIButton(configuration: .filled(), primaryAction: UIAction(title: "Restart app") { [weak self] _ in
            guard let self, let window = self.view.window, window.rootViewController === self else { return }
            window.rootViewController = TourController()
        })
        restart.configuration?.subtitle = "The app stopped. Unsaved changes may be lost."
        restart.configuration?.titleAlignment = .center
        restart.configuration?.subtitleLineBreakMode = .byWordWrapping
        restart.translatesAutoresizingMaskIntoConstraints = false
        overlay.addSubview(restart)
        view.addSubview(overlay)
        NSLayoutConstraint.activate([
            restart.centerXAnchor.constraint(equalTo: overlay.centerXAnchor),
            restart.centerYAnchor.constraint(equalTo: overlay.centerYAnchor),
            restart.widthAnchor.constraint(lessThanOrEqualTo: overlay.safeAreaLayoutGuide.widthAnchor, constant: -32)
        ])
        UIAccessibility.post(notification: .screenChanged, argument: restart)
    }

    @objc private func resize(_ note: Notification) {
        guard let rect = note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect else { return }
        keyboard = view.bounds.intersection(view.convert(rect, from: nil)).height
        engine.update(view, keyboard: keyboard)
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        guard view.window != nil else { return }
        if !started {
            started = true
            engine.start(view)
        } else {
            engine.update(view, keyboard: keyboard)
        }
    }
}

private final class RenderSample: NSObject {
    private var link: CADisplayLink?
    private var start = 0.0
    private var commits = 0
    private var frames = 0
    private var previous = 0
    private var cost = 0.0

    func measure(_ render: () -> Void) {
        let before = CACurrentMediaTime()
        render()
        cost += CACurrentMediaTime() - before
        commits += 1
        if link == nil {
            start = before
            link = CADisplayLink(target: self, selector: #selector(tick))
            link?.add(to: .main, forMode: .common)
        }
    }

    func stop() {
        link?.invalidate()
        link = nil
        commits = 0
        frames = 0
        previous = 0
        cost = 0
    }

    @objc private func tick() {
        if previous != commits { frames += 1 }
        previous = commits
        let elapsed = CACurrentMediaTime() - start
        guard elapsed >= 1 else { return }
        var info = mach_task_basic_info()
        var count = mach_msg_type_number_t(MemoryLayout.size(ofValue: info) / 4)
        let capacity = Int(count)
        let result = withUnsafeMutablePointer(to: &info) { ptr in
            ptr.withMemoryRebound(to: integer_t.self, capacity: capacity) {
                task_info(mach_task_self_, task_flavor_t(MACH_TASK_BASIC_INFO), $0, &count)
            }
        }
        let rss = result == KERN_SUCCESS ? String(info.resident_size / 1024) : "unknown"
        NSLog("Plasma commits=%d updatedFPS=%.1f meanRenderMs=%.3f rssKiB=%@", commits, Double(frames) / elapsed, 1000 * cost / Double(commits), rss)
        stop()
    }
}
