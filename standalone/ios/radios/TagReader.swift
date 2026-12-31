import Foundation
#if !targetEnvironment(simulator)
import CoreNFC

private final class TagReader: NSObject, NFCNDEFReaderSessionDelegate {
    private var session: NFCNDEFReaderSession?
    private var reply: Modules.Reply?
    private var message: NFCNDEFMessage?
    private var working = false
    private var timeout: DispatchWorkItem?

    func run(_ text: String?, reply: @escaping Modules.Reply) -> (() -> Void)? {
        guard NFCNDEFReaderSession.readingAvailable else { reply(false,503,"NFC unavailable"); return nil }
        guard session == nil else { reply(false,409,"Busy"); return nil }
        if let text {
            guard let payload = NFCNDEFPayload.wellKnownTypeTextPayload(string: text, locale: Locale(identifier:"en")) else {
                reply(false,400,"Invalid text"); return nil
            }
            message = NFCNDEFMessage(records:[payload])
        }
        self.reply = reply
        let reader = NFCNDEFReaderSession(delegate:self,queue:.main,invalidateAfterFirstRead:false)
        session = reader
        reader.alertMessage = text == nil ? "Hold near a tag to read text." : "Hold near a tag to replace its contents."
        let work = DispatchWorkItem { [weak self] in self?.finish(408,"Timed out") }
        timeout = work
        DispatchQueue.main.asyncAfter(deadline:.now() + 30, execute:work)
        reader.begin()
        return { [weak self] in self?.reply = nil; self?.finish(499,"Stopped") }
    }

    private func finish(_ status: Int, _ body: String, invalidate: Bool = true) {
        let done = reply
        let reader = session
        timeout?.cancel()
        timeout = nil
        session = nil
        reply = nil
        message = nil
        working = false
        if invalidate {
            if status == 200 { reader?.invalidate() }
            else { reader?.invalidate(errorMessage: body) }
        }
        done?(status == 200,status,body)
    }

    func readerSession(_ reader: NFCNDEFReaderSession, didInvalidateWithError error: Error) {
        guard session === reader else { return }
        let cancelled = (error as? NFCReaderError)?.code == .readerSessionInvalidationErrorUserCanceled
        finish(cancelled ? 499 : 503,error.localizedDescription,invalidate:false)
    }

    func readerSession(_ reader: NFCNDEFReaderSession, didDetectNDEFs messages: [NFCNDEFMessage]) {
        guard session === reader, message == nil else { return }
        for payload in messages.flatMap({ $0.records }) {
            if let text = payload.wellKnownTypeTextPayload().0 { finish(200,text); return }
        }
        finish(404,"No text record")
    }

    func readerSession(_ reader: NFCNDEFReaderSession, didDetect tags: [NFCNDEFTag]) {
        guard session === reader, !working else { return }
        guard tags.count == 1, let tag = tags.first else { finish(409,"Present one tag"); return }
        working = true
        reader.connect(to: tag) { [weak self] error in
            guard let self, self.session === reader else { return }
            guard error == nil else { self.finish(503,"Connection failed"); return }
            if let message = self.message {
                tag.queryNDEFStatus { status, capacity, error in
                    guard self.session === reader else { return }
                    guard error == nil, status == .readWrite, capacity >= message.length else {
                        self.finish(422,"Tag cannot hold text"); return
                    }
                    tag.writeNDEF(message) { error in
                        guard self.session === reader else { return }
                        self.finish(error == nil ? 200 : 503,error == nil ? "" : "Write failed")
                    }
                }
            } else {
                tag.readNDEF { data, error in
                    guard self.session === reader else { return }
                    guard let data, error == nil else { self.finish(503,"Read failed"); return }
                    self.readerSession(reader,didDetectNDEFs:[data])
                }
            }
        }
    }
}
#endif

extension Modules {
    func installNFC() {
        #if targetEnvironment(simulator)
        let available = false
        #else
        let reader = TagReader()
        let available = NFCNDEFReaderSession.readingAvailable
        #endif
        register("nfc","available") { _, reply in reply(true,200,available ? "true" : "false") }
        for method in ["read","write"] {
            registerCancellable("nfc",method) { args, reply in
                let text = args.first as? String
                guard (method == "read" && args.isEmpty) ||
                      (method == "write" && args.count == 1 && text?.isEmpty == false && (text?.utf8.count ?? 513) <= 512) else {
                    reply(false,400,"Invalid tag request"); return nil
                }
                #if targetEnvironment(simulator)
                reply(false,503,"NFC unavailable")
                return nil
                #else
                return reader.run(text,reply:reply)
                #endif
            }
        }
    }
}
