import UIKit

private let failOpen = ProcessInfo.processInfo.environment["FAIL_OPEN"] == "1"
private var failStep = false
private var malformed = false

func bn_close(_ lo: UInt32, _ hi: UInt32) -> UInt32 {
    liveClose(lo, hi)
}

func bn_open(_ out: UnsafeMutablePointer<UInt8>, _ length: Int) -> UInt32 {
    if failOpen { return 0 }
    return liveOpen(out, length)
}

func bn_step(_ lo: UInt32, _ hi: UInt32, _ input: UnsafePointer<UInt8>, _ size: Int,
             _ out: UnsafeMutablePointer<UInt8>, _ length: Int) -> UInt32 {
    if malformed {
        malformed = false
        return 3
    }
    if failStep {
        failStep = false
        return 0
    }
    return liveStep(lo, hi, input, size, out, length)
}

final class Recovery: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        let window = UIWindow(windowScene: scene as! UIWindowScene)
        window.rootViewController = TourController()
        self.window = window
        window.makeKeyAndVisible()
        Task { @MainActor in
            if !failOpen {
                let controller = window.rootViewController as! TourController
                await wait { self.views(controller.view).contains { ($0 as? UILabel)?.text == "Explore demos" } }
                malformed = true
                precondition(controller.renderer.tap("Explore demos"))
                await restart(window)
                let fresh = window.rootViewController as! TourController
                precondition(fresh.renderer.tap("Explore demos"))
                await wait { self.views(fresh.view).contains { ($0 as? UILabel)?.text == "LIQUID" } }
                failStep = true
                precondition(fresh.renderer.tap("LIQUID"))
                precondition(!failStep)
            }
            let stopped = window.rootViewController as! TourController
            await wait {
                self.views(stopped.view).contains { ($0 as? UILabel)?.text?.contains("app switcher") == true }
            }
            precondition(!views(stopped.view).contains { ($0 as? UIButton)?.configuration?.title == "Restart app" })
            try! Data("passed".utf8).write(to: URL.documentsDirectory.appending(path: "recovery"))
        }
    }

    private func views(_ root: UIView) -> [UIView] {
        [root] + root.subviews.flatMap(views)
    }

    private func wait(_ ready: () -> Bool) async {
        for _ in 0..<100 {
            if ready() { return }
            try! await Task.sleep(for: .milliseconds(50))
        }
        fatalError("Timed out waiting for recovery UI")
    }

    private func restart(_ window: UIWindow) async {
        let stopped = window.rootViewController as! TourController
        func button() -> UIButton? {
            views(stopped.view).compactMap { $0 as? UIButton }.first { $0.configuration?.title == "Restart app" }
        }
        await wait { button() != nil && window.windowScene?.activationState == .foregroundActive }
        window.layoutIfNeeded()
        let restart = button()!
        precondition(restart.superview?.accessibilityViewIsModal == true)
        let center = CGPoint(x: window.bounds.midX, y: window.bounds.midY)
        precondition(window.hitTest(center, with: nil)?.isDescendant(of: restart) == true)
        restart.sendActions(for: .primaryActionTriggered)
        let fresh = window.rootViewController as! TourController
        precondition(fresh !== stopped)
        await wait { self.views(fresh.view).contains { ($0 as? UILabel)?.text == "Explore demos" } }
    }
}
