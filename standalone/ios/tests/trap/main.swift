import UIKit

func exercise(_ scenario: Int32) {
    mode = scenario
    steps = 0
    closes = 0
    autoreleasepool {
        let engine = Engine()
        let view = UIView(frame: CGRect(x: 0, y: 0, width: 390, height: 800))
        var commits = 0
        engine.onChange = { commits += 1 }
        var stops = 0
        engine.onStop = {
            precondition(closes == (scenario == 1 ? 0 : 1))
            precondition(Engine.requiresRelaunch == (scenario <= 3 || scenario == 18 || scenario == 19))
            stops += 1
        }
        var cancelled = [Int]()
        engine.onCancel = { [weak engine] id in
            cancelled.append(id)
            engine?.reply(id, true, 200, "cancelled")
        }
        engine.start(view)
        let first = engine.roots.first
        if scenario != 1 {
            precondition(first?.kind == "View" && engine.framesRunning)
            engine.update(view, keyboard: 210)
        }
        engine.reply(7, true, 200, "late reply")
        engine.update(view, keyboard: 0)
        engine.setFramesActive(false)
        engine.setFramesActive(true)
        engine.requestFrame()
        if !Engine.requiresRelaunch { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.05)) }
        let decoder = Mirror(reflecting: engine).descendant("out")!
        let buffer = Mirror(reflecting: decoder).descendant("buffer") as! [UInt32]
        precondition(buffer.capacity == 0, "Stopped runtime retained its output buffer")
        precondition(engine.roots.first === first)
        precondition(commits == (scenario == 1 ? 0 : 1))
        precondition(stops == 1 && !engine.framesRunning)
        precondition(cancelled == (scenario == 1 ? [] : [7]))
        precondition(steps == (scenario == 1 ? 0 : 2))
    }
    precondition(closes == (scenario == 1 ? 0 : 1))
}

for scenario: Int32 in 4...16 { exercise(scenario) }

mode = 17
steps = 0
closes = 0
autoreleasepool {
    let engine = Engine()
    engine.setFramesActive(false)
    let view = UIView(frame: CGRect(x: 0, y: 0, width: 390, height: 800))
    var commits = 0
    engine.onChange = { commits += 1 }
    engine.onStop = { fatalError("Valid output retry failed") }
    engine.start(view)
    engine.update(view, keyboard: 210)
    precondition(commits == 2 && steps == 2)
}
precondition(closes == 1)
let sibling = Engine()
let idle = Engine()
var idleStops = 0
idle.onStop = { idleStops += 1 }
let failure = Int32(CommandLine.arguments[1])!
if failure == 20 {
    mode = failure
    closes = 0
    autoreleasepool { _ = Engine() }
} else {
    exercise(failure)
}
precondition(Engine.requiresRelaunch)
let finalSteps = steps
let beforeSibling = closes
var siblingStops = 0
sibling.onStop = { siblingStops += 1 }
let siblingView = UIView(frame: CGRect(x: 0, y: 0, width: 390, height: 800))
sibling.start(siblingView)
sibling.update(siblingView, keyboard: 210)
precondition(steps == finalSteps && closes == beforeSibling + 1 && siblingStops == 1)
precondition(idleStops == 0)
RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.05))
precondition(steps == finalSteps && closes == beforeSibling + 2 && idleStops == 1 && siblingStops == 1)
idle.start(siblingView)
precondition(steps == finalSteps && closes == beforeSibling + 2 && idleStops == 1)
let finalCloses = closes
for _ in 0..<30 {
    autoreleasepool {
        let refused = Engine()
        var notified = false
        refused.onStop = { notified = true }
        refused.start(UIView(frame: CGRect(x: 0, y: 0, width: 390, height: 800)))
        precondition(notified && steps == finalSteps && closes == finalCloses)
    }
}
print("Passed Plasma engine traps and malformed output")
