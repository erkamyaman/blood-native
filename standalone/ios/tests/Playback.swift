import UIKit
import AVFoundation

final class Playback: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        let window = UIWindow(windowScene: scene as! UIWindowScene)
        let controller = TourController()
        window.rootViewController = controller
        controller.open(URL(string: "bloodtour://video")!, launch: true)
        self.window = window
        window.makeKeyAndVisible()
        Task { @MainActor in
            for _ in 0..<150 {
                try! await Task.sleep(for: .milliseconds(200))
                if controller.renderer.tap("Play") { break }
            }
            guard let film = player(in: controller.view),
                  let player = (film.layer as? AVPlayerLayer)?.player else { fatalError("Missing player") }
            for _ in 0..<50 {
                try! await Task.sleep(for: .milliseconds(200))
                if player.currentTime().seconds > 0.1 { break }
            }
            precondition(player.currentTime().seconds > 0.1 && controller.renderer.tap("Pause"))
            try! await Task.sleep(for: .milliseconds(300))
            precondition(player.rate == 0)
            try! Data("passed".utf8).write(to: URL.documentsDirectory.appending(path: "playback"))
        }
    }

    private func player(in view: UIView) -> FilmView? {
        if let film = view as? FilmView { return film }
        for child in view.subviews {
            if let film = player(in: child) { return film }
        }
        return nil
    }
}
