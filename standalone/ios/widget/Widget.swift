import SwiftUI
import WidgetKit

struct Entry: TimelineEntry {
    let date = Date()
    let snapshot: WidgetSnapshot
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry {
        Entry(snapshot: WidgetSnapshot(title: Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? "", value: "—"))
    }

    func current(_ context: Context) -> Entry {
        guard let file = WidgetSnapshot.file, let data = try? Data(contentsOf: file),
              let snapshot = try? JSONDecoder().decode(WidgetSnapshot.self, from: data) else {
            return placeholder(in: context)
        }
        return Entry(snapshot: snapshot)
    }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(current(context))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        completion(Timeline(entries: [current(context)], policy: .never))
    }
}

@main
struct PlasmaWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "PlasmaSnapshot", provider: Provider()) { entry in
            VStack(alignment: .leading, spacing: 6) {
                Text(verbatim: entry.snapshot.title).font(.subheadline).lineLimit(1)
                    .foregroundStyle(Color(red: 1, green: 0.67, blue: 0.58))
                Text(verbatim: entry.snapshot.value).font(.largeTitle.bold()).lineLimit(2)
                    .minimumScaleFactor(0.55).foregroundStyle(.white)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .containerBackground(for: .widget) { Color(red: 0.11, green: 0.10, blue: 0.10) }
        }
        .configurationDisplayName(Text(verbatim: Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? "Widget"))
        .description("See the latest value from your app.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
