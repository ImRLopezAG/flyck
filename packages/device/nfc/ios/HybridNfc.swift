internal import CoreNFC
internal import Foundation
internal import NitroModules

/// An error whose message starts with the code the JavaScript side reads.
private func failure(_ code: String, _ message: String) -> RuntimeError {
  RuntimeError("\(code): \(message)")
}

private func buffer(_ data: Data) -> ArrayBuffer {
  (try? ArrayBuffer.copy(data: data)) ?? ArrayBuffer.empty()
}

private func nativeRecord(_ payload: NFCNDEFPayload) -> NativeNdefRecord {
  NativeNdefRecord(
    tnf: Double(payload.typeNameFormat.rawValue),
    type: buffer(payload.type),
    id: buffer(payload.identifier),
    payload: buffer(payload.payload)
  )
}

/// One reader session: reads the first tag it finds, or writes `records` to it, then ends.
private final class Session: NSObject, NFCNDEFReaderSessionDelegate {
  private var claimed = false
  private let records: [NFCNDEFPayload]?
  private var settle: ((Result<NativeTag, Error>) -> Void)?
  var session: NFCNDEFReaderSession?

  init(records: [NFCNDEFPayload]?, settle: @escaping (Result<NativeTag, Error>) -> Void) {
    self.records = records
    self.settle = settle
  }

  func finish(_ result: Result<NativeTag, Error>, message: String? = nil) {
    guard let settle else { return }
    self.settle = nil
    switch result {
    case .success:
      if let message { session?.alertMessage = message }
      session?.invalidate()
    case .failure(let error):
      session?.invalidate(errorMessage: message ?? (error as? RuntimeError)?.description ?? "")
    }
    settle(result)
  }

  func readerSession(_ session: NFCNDEFReaderSession, didInvalidateWithError error: Error) {
    // The system ends the session; settling a second time does nothing.
    let code = (error as? NFCReaderError)?.code
    switch code {
    case .readerSessionInvalidationErrorUserCanceled:
      finish(.failure(failure("cancelled", "The scan was cancelled.")))
    case .readerSessionInvalidationErrorSessionTimeout:
      finish(.failure(failure("timeout", "No tag was found in time.")))
    case .readerSessionInvalidationErrorSystemIsBusy:
      finish(.failure(failure("busy", "Another NFC session is running.")))
    case .readerErrorUnsupportedFeature:
      finish(.failure(failure("unsupported", "This device can't read NFC tags.")))
    default:
      finish(.failure(failure("io", error.localizedDescription)))
    }
  }

  func readerSession(_ session: NFCNDEFReaderSession, didDetectNDEFs messages: [NFCNDEFMessage]) {
    // Not called: implementing didDetect tags takes its place, which also allows writing.
  }

  func readerSession(_ session: NFCNDEFReaderSession, didDetect tags: [NFCNDEFTag]) {
    guard settle != nil, !claimed else { return }
    guard tags.count == 1, let tag = tags.first else {
      session.alertMessage = "More than one tag was found. Hold only one near the device."
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { session.restartPolling() }
      return
    }
    claimed = true
    session.connect(to: tag) { error in
      guard self.settle != nil else { return }
      if let error { return self.finish(.failure(failure("io", error.localizedDescription))) }
      tag.queryNDEFStatus { status, capacity, error in
        guard self.settle != nil else { return }
        if let error { return self.finish(.failure(failure("io", error.localizedDescription))) }
        if status == .notSupported {
          return self.finish(.failure(failure("not-ndef", "The tag does not hold NDEF data.")))
        }
        let base = { (records: [NativeNdefRecord]) in
          NativeTag(
            id: nil, techTypes: ["Ndef"], records: records, writable: status == .readWrite, maxSize: Double(capacity))
        }
        if let records = self.records {
          guard status == .readWrite else {
            return self.finish(.failure(failure("read-only", "The tag can't be written.")))
          }
          let message = NFCNDEFMessage(records: records)
          if message.length > capacity {
            return self.finish(
              .failure(failure("too-large", "The message needs \(message.length) bytes; the tag holds \(capacity).")))
          }
          tag.writeNDEF(message) { error in
            if let error { return self.finish(.failure(failure("io", error.localizedDescription))) }
            self.finish(.success(base(records.map(nativeRecord))))
          }
          return
        }
        tag.readNDEF { message, error in
          // An empty tag reads as an error with code `ndefReaderSessionErrorZeroLengthMessage`.
          if let error = error as? NFCReaderError, error.code == .ndefReaderSessionErrorZeroLengthMessage {
            return self.finish(.success(base([])))
          }
          if let error { return self.finish(.failure(failure("io", error.localizedDescription))) }
          self.finish(.success(base((message?.records ?? []).map(nativeRecord))))
        }
      }
    }
  }
}

/// NDEF tags through Core NFC. The system shows its scan sheet for each session.
final class HybridNfc: HybridNfcSpec {
  private var current: Session?

  func isSupported() throws -> Bool {
    NFCNDEFReaderSession.readingAvailable
  }

  func isEnabled() throws -> Bool {
    NFCNDEFReaderSession.readingAvailable
  }

  func read(alertMessage: String, timeoutMs: Double) throws -> any Promise<NativeTag> {
    start(records: nil, alertMessage: alertMessage, timeoutMs: timeoutMs)
  }

  func write(records: [NativeNdefRecord], alertMessage: String, timeoutMs: Double) throws -> any Promise<NativeTag> {
    let payloads = records.map { record in
      NFCNDEFPayload(
        format: NFCTypeNameFormat(rawValue: UInt8(record.tnf)) ?? .unknown,
        type: record.type.toData(copyIfNeeded: true),
        identifier: record.id.toData(copyIfNeeded: true),
        payload: record.payload.toData(copyIfNeeded: true)
      )
    }
    return start(records: payloads, alertMessage: alertMessage, timeoutMs: timeoutMs)
  }

  private func start(records: [NFCNDEFPayload]?, alertMessage: String, timeoutMs: Double) -> any Promise<NativeTag> {
    let promise: any Promise<NativeTag> = .pending()
    DispatchQueue.main.async {
      guard NFCNDEFReaderSession.readingAvailable else {
        return promise.reject(error: failure("unsupported", "This device can't read NFC tags."))
      }
      guard self.current == nil else {
        return promise.reject(error: failure("busy", "An NFC session is already running."))
      }
      var session: Session!
      // The session drops this closure once it settles, so the strong capture doesn't outlive it.
      session = Session(records: records) { result in
        if self.current === session { self.current = nil }
        switch result {
        case .success(let tag): promise.resolve(result: tag)
        case .failure(let error): promise.reject(error: error)
        }
      }
      let reader = NFCNDEFReaderSession(delegate: session, queue: .main, invalidateAfterFirstRead: false)
      reader.alertMessage = alertMessage
      session.session = reader
      self.current = session
      reader.begin()
      // The system also ends a session after 60 seconds; this ends it sooner when asked.
      DispatchQueue.main.asyncAfter(deadline: .now() + timeoutMs / 1000) { [weak session] in
        session?.finish(.failure(failure("timeout", "No tag was found within \(Int(timeoutMs)) ms.")))
      }
    }
    return promise
  }

  func cancel() throws {
    DispatchQueue.main.async {
      self.current?.finish(.failure(failure("cancelled", "The scan was cancelled.")))
      self.current = nil
    }
  }
}
