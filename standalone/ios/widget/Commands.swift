import WidgetKit
import Foundation

extension Modules {
    func installWidget() {
        register("widget", "set") { args, finish in
            guard args.count == 2, let title = args[0] as? String, let value = args[1] as? String,
                  title.utf16.count <= 64, value.utf16.count <= 256 else {
                return finish(false, 400, "Invalid widget text")
            }
            saveWidget(WidgetSnapshot(title: title, value: value), finish)
        }
        register("widget", "clear") { args, finish in
            guard args.isEmpty else { return finish(false, 400, "Expected no arguments") }
            saveWidget(nil, finish)
        }
    }
}

private func saveWidget(_ snapshot: WidgetSnapshot?, _ finish: Modules.Reply) {
    guard let file = WidgetSnapshot.file else { return finish(false, 503, "Widget group unavailable") }
    do {
        if let snapshot {
            try JSONEncoder().encode(snapshot).write(to: file, options: .atomic)
        } else if FileManager.default.fileExists(atPath: file.path) {
            try FileManager.default.removeItem(at: file)
        }
        WidgetCenter.shared.reloadTimelines(ofKind: "PlasmaSnapshot")
        finish(true, 200, "")
    } catch {
        finish(false, 500, "Cannot save widget")
    }
}
