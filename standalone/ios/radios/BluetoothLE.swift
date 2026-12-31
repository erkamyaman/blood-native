import CoreBluetooth
import UIKit

private final class BluetoothLE: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    private var manager: CBCentralManager?
    private var peripheral: CBPeripheral?
    private var service: CBUUID?
    private var field: CBUUID?
    private var reply: Modules.Reply?
    private var timeout: DispatchWorkItem?

    override init() {
        super.init()
        NotificationCenter.default.addObserver(self, selector: #selector(pause), name: UIApplication.didEnterBackgroundNotification, object: nil)
    }

    @objc private func pause() { finish(499, "Stopped") }

    func run(_ args: [Any], read: Bool, reply: @escaping Modules.Reply) -> (() -> Void)? {
        guard self.reply == nil else { reply(false,409,"Busy"); return nil }
        let ids = args.compactMap { ($0 as? String).flatMap(UUID.init(uuidString:)) }
        guard args.count == (read ? 2 : 1), ids.count == args.count else {
            reply(false,400,"Invalid UUID")
            return nil
        }
        #if targetEnvironment(simulator)
        reply(false,503,"Bluetooth unavailable")
        return nil
        #else
        self.reply = reply
        service = CBUUID(nsuuid: ids[0])
        field = read ? CBUUID(nsuuid: ids[1]) : nil
        let work = DispatchWorkItem { [weak self] in self?.finish(408,"Timed out") }
        timeout = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 15, execute: work)
        manager = CBCentralManager(delegate: self, queue: .main, options: [CBCentralManagerOptionShowPowerAlertKey:false])
        return { [weak self] in
            guard self?.timeout === work else { return }
            self?.stop()
        }
        #endif
    }

    private func stop() {
        timeout?.cancel()
        timeout = nil
        reply = nil
        manager?.delegate = nil
        peripheral?.delegate = nil
        if manager?.state == .poweredOn {
            manager?.stopScan()
            if let peripheral { manager?.cancelPeripheralConnection(peripheral) }
        }
        manager = nil
        peripheral = nil
    }

    private func finish(_ status: Int, _ value: String) {
        let done = reply
        stop()
        done?(status == 200,status,value)
    }

    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        guard central === manager, let service else { return }
        switch central.state {
        case .unknown, .resetting: break
        case .poweredOn: central.scanForPeripherals(withServices: [service])
        case .unauthorized: finish(403,"Bluetooth permission denied")
        default: finish(503,"Bluetooth unavailable")
        }
    }

    func centralManager(_ central: CBCentralManager, didDiscover device: CBPeripheral, advertisementData: [String:Any], rssi RSSI: NSNumber) {
        guard central === manager, peripheral == nil else { return }
        central.stopScan()
        guard field != nil else { finish(200,RSSI.stringValue); return }
        peripheral = device
        device.delegate = self
        central.connect(device)
    }

    func centralManager(_ central: CBCentralManager, didConnect device: CBPeripheral) {
        if central === manager, device === peripheral, let service { device.discoverServices([service]) }
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect device: CBPeripheral, error: Error?) {
        if central === manager { finish(503,"Connection failed") }
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral device: CBPeripheral, error: Error?) {
        if central === manager { finish(503,"Disconnected") }
    }

    func peripheral(_ device: CBPeripheral, didDiscoverServices error: Error?) {
        guard device === peripheral else { return }
        guard error == nil, let found = device.services?.first(where: { $0.uuid == service }), let field else {
            finish(404,"Service missing"); return
        }
        device.discoverCharacteristics([field], for: found)
    }

    func peripheral(_ device: CBPeripheral, didDiscoverCharacteristicsFor found: CBService, error: Error?) {
        guard device === peripheral else { return }
        guard error == nil, let value = found.characteristics?.first(where: { $0.uuid == field }) else {
            finish(404,"Characteristic missing"); return
        }
        device.readValue(for: value)
    }

    func peripheral(_ device: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard device === peripheral, characteristic.uuid == field else { return }
        guard error == nil, let data = characteristic.value else { finish(503,"Read failed"); return }
        finish(200,data.base64EncodedString())
    }
}

extension Modules {
    func installBluetooth() {
        let radio = BluetoothLE()
        register("bluetooth", "available") { _, reply in
            #if targetEnvironment(simulator)
            reply(true,200,"false")
            #else
            reply(true,200,CBManager.authorization == .denied || CBManager.authorization == .restricted ? "false" : "true")
            #endif
        }
        for method in ["scan","read"] {
            registerCancellable("bluetooth",method) { args, reply in
                radio.run(args,read: method == "read",reply: reply)
            }
        }
    }
}
