import Foundation

struct WidgetSnapshot: Codable {
    let title: String
    let value: String

    static var file: URL? {
        guard let group = Bundle.main.object(forInfoDictionaryKey: "PlasmaWidgetGroup") as? String else { return nil }
        return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?
            .appendingPathComponent("plasma-widget.json")
    }
}
