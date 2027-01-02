import SwiftUI
import WatchConnectivity
#if os(iOS)
let phoneScreen = true
#else
import WatchKit
let phoneScreen = false
#endif

final class Relay: NSObject, ObservableObject, WCSessionDelegate {
    @Published var index = UserDefaults.standard.object(forKey:"world") as? Int ?? 2
    @Published var live = false
    @Published var pressed = -1
    let session = WCSession.default
    var stamp = UserDefaults.standard.double(forKey:"stamp")
    #if targetEnvironment(simulator)
    var simulatorLink: SimulatorLink?
    #endif
    override init() {
        super.init()
        #if targetEnvironment(simulator)
        if !CommandLine.arguments.contains("--native-session") {
            simulatorLink = SimulatorLink(self)
            return
        }
        #endif
        session.delegate = self
        session.activate()
    }
    func select(_ i:Int) {
        guard names.indices.contains(i), i != index else {return}
        apply(i,Date().timeIntervalSince1970)
        push()
        #if os(watchOS)
        WKInterfaceDevice.current().play(.click)
        #endif
    }
    func apply(_ i:Int,_ time:Double) {
        stamp = time
        UserDefaults.standard.set(time,forKey:"stamp")
        UserDefaults.standard.set(i,forKey:"world")
        withAnimation(.easeInOut(duration:0.32)){index = i}
    }
    func push(){
        #if targetEnvironment(simulator)
        if simulatorLink != nil {return}
        #endif
        guard session.activationState == .activated else {return}
        let info:[String:Any] = ["world":index,"stamp":stamp]
        do {try session.updateApplicationContext(info)} catch {print("Context",error)}
        if session.isReachable {session.sendMessage(info,replyHandler:nil){print("Send",$0)}}
    }
    func receive(_ m:[String:Any]) {
        guard let i = m["world"] as? Int, names.indices.contains(i), let t = m["stamp"] as? Double else {return}
        DispatchQueue.main.async {
            guard t > self.stamp else {return}
            print("RECEIVED",names[i],Date().timeIntervalSince1970)
            self.apply(i,t)
        }
    }
    func session(_ session:WCSession,didReceiveMessage m:[String:Any]) {receive(m)}
    func session(_ session:WCSession,didReceiveApplicationContext m:[String:Any]) {receive(m)}
    func session(_ s:WCSession,activationDidCompleteWith state:WCSessionActivationState,error:Error?) {
        guard state == .activated else {return}
        receive(s.receivedApplicationContext)
        DispatchQueue.main.async {
            self.live = s.isReachable
            if self.stamp > 0 {self.push()}
        }
    }
    func sessionReachabilityDidChange(_ s:WCSession){
        DispatchQueue.main.async {
            self.live = s.isReachable
            print("LIVE",self.live)
            if self.live {self.push()}
        }
    }
    #if os(iOS)
    func sessionDidBecomeInactive(_ session: WCSession) {}
    func sessionDidDeactivate(_ session: WCSession) { session.activate() }
    #endif
    func step(_ d:Int) {select(Int(atlas_select(Int32(index),Int32(d))))}
    #if targetEnvironment(simulator)
    func demoInput() {
        guard ProcessInfo.processInfo.arguments.contains("--relay-demo") else {return}
        let path = FileManager.default.urls(for:.documentDirectory,in:.userDomainMask)[0].appendingPathComponent("relay-action")
        Timer.scheduledTimer(withTimeInterval:0.08,repeats:true){[weak self] _ in
            guard let self, let s=try? String(contentsOf:path,encoding:.utf8),let action=Int(s.trimmingCharacters(in:.whitespacesAndNewlines)) else {return}
            try? FileManager.default.removeItem(at:path)
            self.pressed=action
            DispatchQueue.main.asyncAfter(deadline:.now()+0.14){
                if phoneScreen {self.select(action)} else {self.step(action==10 ? 1 : -1)}
                print("INPUT",action,Date().timeIntervalSince1970)
            }
            DispatchQueue.main.asyncAfter(deadline:.now()+0.42){self.pressed = -1}
        }
    }
    #endif
}

@main struct OrbitRelay:App {
    @StateObject var link=Relay()
    var body:some Scene { WindowGroup { Explorer(r:link).preferredColorScheme(.dark) } }
}
let hues:[Color]=[.gray,.orange,.cyan,Color(red:1,green:0.18,blue:0.2),.orange,Color(red:1,green:0.72,blue:0.48),Color(red:1,green:0.83,blue:0.56),.mint,.blue]
struct Explorer:View {
    @ObservedObject var r:Relay
    @State var globe=Globe()
    @State var crown=0.0
    @Environment(\.scenePhase) var phase
    @Environment(\.accessibilityReduceMotion) var reduce
    var i:Int { r.index }
    var accent:Color {hues[i]}
    var body: some View {
        GeometryReader { g in
            let size=min(g.size.width*(phoneScreen ? 0.83:0.68),g.size.height*(phoneScreen ? 0.49:0.55))
            ZStack {
                Color(red:0.012,green:0.021,blue:0.045).ignoresSafeArea()
                RadialGradient(colors:[accent.opacity(0.18),.clear],center:UnitPoint(x:0.43,y:0.4),startRadius:0,endRadius:size*0.94).ignoresSafeArea()
                Canvas { ctx,s in
                    for k in 1...190 {
                        let x=s.width*abs(sin(Double(k)*33.192))
                        let y=s.height*abs(sin(Double(k)*53.185))
                        let d:CGFloat=k%10==0 ? 1.65:0.8
                        ctx.fill(Path(ellipseIn:CGRect(x:x,y:y,width:d,height:d)),with:.color(.white.opacity(k%3==0 ? 0.55:0.22)))
                    }
                }.ignoresSafeArea()
                VStack(spacing:0){
                    #if os(iOS)
                    HStack {
                        Image(systemName:"globe.americas.fill").foregroundStyle(accent)
                        Text("Orbit Relay").font(.headline)
                        Spacer()
                        Image(systemName:"applewatch")
                        Text(r.live ? "Connected":"Offline").font(.subheadline)
                        status
                    }.padding(.horizontal,24).padding(.top,16)
                    Spacer()
                    #else
                    HStack(spacing:4){status;Text("RELAY").font(.system(size:10,weight:.bold,design:.rounded)).tracking(1);Spacer()}.padding(.leading,19).padding(.top,9)
                    Spacer(minLength:0)
                    #endif
                    TimelineView(.animation(minimumInterval:1/18,paused:phase != .active || reduce)) { t in
                        let tick=Int32(Int64(t.date.timeIntervalSinceReferenceDate*18)%1024)
                        Image(decorative:globe.frame(i,tick),scale:2).resizable().scaledToFit()
                            .rotationEffect(.degrees(i==6 ? -21 : i==7 ? 85:-12))
                    }.frame(width:size,height:size).scaleEffect(i==6 ? 1.18:1)
                    #if os(iOS)
                    Spacer()
                    Text(types[i].uppercased()).font(.system(size:12,weight:.semibold,design:.monospaced)).tracking(2).foregroundStyle(accent)
                    Text(names[i]).font(.system(size:58,weight:.semibold,design:.rounded)).padding(.vertical,4)
                    Text(facts[i]).font(.system(size:17)).foregroundStyle(.white.opacity(0.78)).multilineTextAlignment(.center).padding(.horizontal,35).frame(height:52)
                    Spacer()
                    HStack(spacing:0){
                        ForEach(names.indices,id:\.self){ j in
                            Button {r.select(j)} label:{
                                VStack(spacing:9){
                                    Circle().fill(hues[j].gradient).frame(width:17,height:17).opacity(j==i ? 1:0.67).overlay(Circle().stroke(.white,lineWidth:j==i ? 1.5:0).padding(-5))
                                    Text(String(names[j].prefix(2))).font(.system(size:11,weight:.medium,design:.monospaced)).opacity(i==j ? 1:0.6)
                                }.frame(maxWidth:.infinity).frame(height:68).background(r.pressed==j ? Color.white.opacity(0.32):.clear,in:Capsule())
                            }.buttonStyle(.plain).accessibilityLabel(names[j])
                        }
                    }.padding(.horizontal,8).padding(.vertical,3).background(.white.opacity(0.07),in:RoundedRectangle(cornerRadius:25)).padding(.horizontal,12).padding(.bottom,16)
                    #else
                    Text(names[i]).font(.system(size:22,weight:.semibold,design:.rounded)).minimumScaleFactor(0.75)
                    Spacer(minLength:1)
                    HStack(spacing:14) {
                        arrow(-1,11,"chevron.left")
                        arrow(1,10,"chevron.right")
                    }.padding(.bottom,7)
                    #endif
                }.frame(maxWidth:.infinity,maxHeight:.infinity)
                .contentShape(Rectangle())
                .simultaneousGesture(DragGesture(minimumDistance:28).onEnded { d in r.step(d.translation.width<0 ? 1:-1) })
                #if os(watchOS)
                .focusable().digitalCrownRotation($crown,from:-10000,through:10000,by:1,sensitivity:.low)
                .onChange(of:crown){ old,new in r.step(Int(new.rounded())-Int(old.rounded())) }
                #endif
            }
        }.ignoresSafeArea(edges:phoneScreen ? []:.all)
        .onAppear {
            #if targetEnvironment(simulator)
            r.demoInput()
            #endif
        }
    }
    var status:some View {Circle().fill(r.live ? Color.mint:.orange).frame(width:7,height:7)}
    func arrow(_ d:Int,_ key:Int,_ symbol:String)->some View {
        Button{r.step(d)}label:{Image(systemName:symbol).font(.system(size:16,weight:.bold)).frame(width:56,height:36).background(r.pressed==key ? .white:accent.opacity(0.22),in:Capsule()).foregroundStyle(r.pressed==key ? .black:.white)}.buttonStyle(.plain).accessibilityLabel(d==1 ? "Next":"Previous")
    }
}

#if targetEnvironment(simulator)
final class SimulatorLink {
    private let fd = socket(AF_INET,SOCK_DGRAM,0)
    private var timer: Timer?
    private var peer = sockaddr_in()
    private var last = Date.distantPast
    init(_ relay: Relay) {
        var local = sockaddr_in()
        local.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        local.sin_family = sa_family_t(AF_INET)
        local.sin_addr.s_addr = inet_addr("127.0.0.1")
        local.sin_port = UInt16(phoneScreen ? 51328:51329).bigEndian
        peer = local
        peer.sin_port = UInt16(phoneScreen ? 51329:51328).bigEndian
        let length = socklen_t(local.sin_len)
        let result = withUnsafePointer(to:&local){ ptr in
            ptr.withMemoryRebound(to:sockaddr.self,capacity:1){ Darwin.bind(fd,$0,length) }
        }
        guard result == 0 else {return}
        let ok = withUnsafePointer(to:&peer){ ptr in
            ptr.withMemoryRebound(to:sockaddr.self,capacity:1){ Darwin.connect(fd,$0,length) }
        }
        guard ok == 0 else {return}
        timer = Timer.scheduledTimer(withTimeInterval:0.08,repeats:true){ [weak self, weak relay] _ in
            guard let self, let relay else {return}
            let msg = "OrbitRelay1 \(relay.index) \(relay.stamp)"
            _ = msg.withCString { send(self.fd,$0,msg.utf8.count,MSG_DONTWAIT) }
            var bytes = [UInt8](repeating:0,count:96)
            for _ in 0..<10 {
                let n = recv(self.fd,&bytes,96,MSG_DONTWAIT)
                guard n > 0 else {break}
                let parts = String(decoding:bytes.prefix(n),as:UTF8.self).split(separator:" ")
                guard parts.count==3,parts[0]=="OrbitRelay1",let i=Int(parts[1]),names.indices.contains(i),let t=Double(parts[2]),t.isFinite,t <= Date().timeIntervalSince1970+1 else {continue}
                self.last=Date()
                if t > relay.stamp {relay.receive(["world":i,"stamp":t])}
            }
            let online = Date().timeIntervalSince(self.last)<2
            if relay.live != online {relay.live=online}
        }
    }
    deinit {timer?.invalidate();close(fd)}
}
#endif
