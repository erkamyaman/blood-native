import UIKit
import Security

private enum StorageFailure: Error {
    case invalid, missing, keychain(OSStatus)
}

final class NativeStorage {
    private let queue = DispatchQueue(label: "blood.native.storage", qos: .userInitiated)
    private let directory: URL
    private let defaults: UserDefaults
    private let service: String
    private let clipboard: () -> UIPasteboard

    init(directory: URL = .applicationSupportDirectory.appending(path: "BloodFiles"),
         defaults: UserDefaults = .standard,
         service: String = (Bundle.main.bundleIdentifier ?? "blood-native") + ".secure",
         clipboard: @escaping () -> UIPasteboard = { .general }) {
        self.directory = directory
        self.defaults = defaults
        self.service = service
        self.clipboard = clipboard
    }

    func install(in modules: Modules) {
        modules.register("clipboard", "copy") { [self] args, finish in
            guard args.count == 1, let text = args.first as? String else { return finish(false, 400, "") }
            clipboard().string = text
            finish(true, 200, "")
        }
        modules.register("clipboard", "hasText") { [self] args, finish in
            guard args.isEmpty else { return finish(false, 400, "") }
            finish(true, 200, String(clipboard().hasStrings))
        }
        modules.register("clipboard", "read") { [self] args, finish in
            guard args.isEmpty else { return finish(false, 400, "") }
            guard let text = clipboard().string else { return finish(false, 404, "") }
            finish(true, 200, text)
        }
        for (module, methods) in [
            "storage": ["set", "get", "load", "remove"],
            "secure": ["set", "get", "remove"],
            "files": ["write", "read", "remove", "list"]
        ] {
            for method in methods {
                modules.register(module, method) { [self] args, finish in
                    let count = method == "list" ? 0 : method == "write" || method == "set" ? 2 : 1
                    guard let values = args as? [String], values.count == count,
                          values.first?.isEmpty != true else { return finish(false, 400, "") }
                    queue.async {
                        do {
                            let result: String
                            switch module {
                            case "storage": result = try self.preference(method, values)
                            case "secure": result = try self.keychain(method, values)
                            default: result = try self.file(method, values)
                            }
                            finish(true, 200, result)
                        } catch StorageFailure.invalid { finish(false, 400, "") }
                        catch StorageFailure.missing { finish(false, 404, "") }
                        catch StorageFailure.keychain(let code) { finish(false, 500, "Keychain status \(code)") }
                        catch { finish(false, 500, "File operation failed") }
                    }
                }
            }
        }
    }

    private func preference(_ method: String, _ args: [String]) throws -> String {
        let key = "blood.native." + args[0]
        switch method {
        case "set": defaults.set(args[1], forKey: key)
        case "remove": defaults.removeObject(forKey: key)
        default:
            guard let text = defaults.string(forKey: key) else { throw StorageFailure.missing }
            return text
        }
        return ""
    }

    private func keychain(_ method: String, _ args: [String]) throws -> String {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: args[0]
        ]
        let status: OSStatus
        switch method {
        case "set":
            let update: [String: Any] = [
                kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
                kSecValueData as String: Data(args[1].utf8)
            ]
            let result = SecItemUpdate(query as CFDictionary, update as CFDictionary)
            if result == errSecItemNotFound {
                query.merge(update) { _, value in value }
                status = SecItemAdd(query as CFDictionary, nil)
            } else {
                status = result
            }
        case "remove":
            status = SecItemDelete(query as CFDictionary)
            if status == errSecItemNotFound { return "" }
        default:
            query[kSecReturnData as String] = true
            query[kSecMatchLimit as String] = kSecMatchLimitOne
            var result: CFTypeRef?
            status = SecItemCopyMatching(query as CFDictionary, &result)
            if status == errSecItemNotFound { throw StorageFailure.missing }
            if status == errSecSuccess, let data = result as? Data {
                return String(decoding: data, as: UTF8.self)
            }
        }
        guard status == errSecSuccess else { throw StorageFailure.keychain(status) }
        return ""
    }

    private func file(_ method: String, _ args: [String]) throws -> String {
        let manager = FileManager.default
        try manager.createDirectory(at: directory, withIntermediateDirectories: true)
        guard try directory.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink == false else {
            throw StorageFailure.invalid
        }
        if method == "list" {
            let names = try manager.contentsOfDirectory(at: directory, includingPropertiesForKeys: [.isRegularFileKey], options: .skipsHiddenFiles)
                .filter { try $0.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true }
                .map(\.lastPathComponent).sorted()
            return String(decoding: try JSONEncoder().encode(names), as: UTF8.self)
        }
        let name = args[0]
        guard !name.hasPrefix("."), !name.contains("/"), !name.contains("\\"), !name.utf8.contains(0), name.utf8.count <= 255 else {
            throw StorageFailure.invalid
        }
        let url = directory.appending(component: name, directoryHint: .notDirectory)
        var info = stat()
        if lstat(url.path, &info) == 0 {
            guard info.st_mode & S_IFMT == S_IFREG else { throw StorageFailure.invalid }
        } else if errno != ENOENT {
            throw CocoaError(.fileReadUnknown)
        } else if method != "write" {
            if method == "remove" { return "" }
            throw StorageFailure.missing
        }
        switch method {
        case "write": try Data(args[1].utf8).write(to: url, options: .atomic)
        case "remove": try manager.removeItem(at: url)
        default: return try String(contentsOf: url, encoding: .utf8)
        }
        return ""
    }
}
