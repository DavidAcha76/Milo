import ExpoModulesCore
import Foundation
import Network

public class LocalOAuthCallbackModule: Module {
  private let queue = DispatchQueue(label: "app.praxis.belo.callback")
  private var listener: NWListener?
  private var callback: String?
  private var connections: [ObjectIdentifier: NWConnection] = [:]

  public func definition() -> ModuleDefinition {
    Name("LocalOAuthCallback")

    AsyncFunction("start") { (state: String, page: String, promise: Promise) in
      self.queue.async { self.start(state: state, page: page, promise: promise) }
    }

    AsyncFunction("getCallback") { (promise: Promise) in
      self.queue.async { promise.resolve(self.callback) }
    }

    AsyncFunction("stop") { (promise: Promise) in
      self.queue.async {
        self.stop()
        promise.resolve(nil)
      }
    }

    OnDestroy {
      self.queue.async { self.stop() }
    }
  }

  private func start(state: String, page: String, promise: Promise) {
    guard listener == nil else {
      promise.reject("LISTENER_BUSY", "A login is already in progress.")
      return
    }

    do {
      let parameters = NWParameters.tcp
      parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: .any)
      let server = try NWListener(using: parameters)
      listener = server
      server.newConnectionHandler = { [weak self] connection in
        self?.accept(connection, state: state, page: page)
      }
      server.stateUpdateHandler = { [weak self, weak server] status in
        switch status {
        case .ready:
          guard let port = server?.port?.rawValue else {
            self?.stop()
            promise.reject("LISTENER_ERROR", "The callback has no local port.")
            return
          }
          server?.stateUpdateHandler = nil
          promise.resolve(Int(port))
        case .failed(let error), .waiting(let error):
          self?.stop()
          promise.reject("LISTENER_ERROR", error.localizedDescription)
        case .cancelled:
          promise.reject("LISTENER_ERROR", "The callback was cancelled.")
        default:
          break
        }
      }
      server.start(queue: queue)
    } catch {
      promise.reject("LISTENER_ERROR", error.localizedDescription)
    }
  }

  private func stop() {
    listener?.stateUpdateHandler = nil
    listener?.cancel()
    listener = nil
    callback = nil
    for connection in connections.values { connection.cancel() }
    connections.removeAll()
  }

  private func accept(_ connection: NWConnection, state: String, page: String) {
    let identifier = ObjectIdentifier(connection)
    connections[identifier] = connection
    connection.start(queue: queue)
    receive(connection, data: Data(), state: state, page: page)
    queue.asyncAfter(deadline: .now() + 3) { [weak self, weak connection] in
      guard let connection else { return }
      self?.close(connection)
    }
  }

  private func receive(_ connection: NWConnection, data: Data, state: String, page: String) {
    connection.receive(minimumIncompleteLength: 1, maximumLength: 4096) { [weak self] bytes, _, complete, error in
      guard let self else { return }
      let request = data + (bytes ?? Data())
      if request.count > 16_384 || error != nil {
        self.close(connection)
      } else if let end = request.range(of: Data("\r\n\r\n".utf8)) {
        let headers = String(decoding: request[..<end.lowerBound], as: UTF8.self)
        self.respond(connection, line: headers.components(separatedBy: "\r\n")[0], state: state, page: page)
      } else if complete {
        self.close(connection)
      } else {
        self.receive(connection, data: request, state: state, page: page)
      }
    }
  }

  private func respond(_ connection: NWConnection, line: String, state: String, page: String) {
    let request = line.split(separator: " ")
    var accepted = false
    if request.count == 3, request[0] == "GET", request[1].hasPrefix("/oauth/callback?"),
      let url = URLComponents(string: String(request[1])) {
      let query = url.queryItems ?? []
      let states = query.filter { $0.name == "state" }
      accepted = states.count == 1 && states.first?.value == state &&
        (query.filter { $0.name == "code" }.count == 1 || query.filter { $0.name == "error" }.count == 1)
      if accepted && callback == nil { callback = String(request[1]) }
    }

    let body = accepted ? page : "Ruta no disponible."
    let status = accepted ? "200 OK" : "404 Not Found"
    let headers = "HTTP/1.1 \(status)\r\nContent-Type: text/html; charset=utf-8\r\n" +
      "Content-Length: \(body.utf8.count)\r\nConnection: close\r\nCache-Control: no-store\r\n" +
      "Referrer-Policy: no-referrer\r\n\r\n"
    connection.send(content: Data((headers + body).utf8), completion: .contentProcessed { [weak self] _ in
      self?.close(connection)
    })
  }

  private func close(_ connection: NWConnection) {
    if connections.removeValue(forKey: ObjectIdentifier(connection)) != nil { connection.cancel() }
  }
}
