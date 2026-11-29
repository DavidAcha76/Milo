package expo.modules.localoauthcallback

import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.util.concurrent.Executors

class LocalOAuthCallbackModule : Module() {
  private val worker = Executors.newSingleThreadExecutor()
  private var listener: ServerSocket? = null
  private var callback: String? = null

  override fun definition() = ModuleDefinition {
    Name("LocalOAuthCallback")

    AsyncFunction("start") { state: String, page: String ->
      start(state, page)
    }

    AsyncFunction("getCallback") {
      synchronized(this@LocalOAuthCallbackModule) { callback }
    }

    AsyncFunction("stop") {
      stop()
    }

    OnDestroy {
      stop()
      worker.shutdownNow()
    }
  }

  @Synchronized
  private fun start(state: String, page: String): Int {
    check(listener == null)
    val server = ServerSocket()
    try {
      server.bind(InetSocketAddress("127.0.0.1", 0))
      listener = server
      worker.execute { listen(server, state, page) }
      return server.localPort
    } catch (error: Exception) {
      listener = null
      server.close()
      throw error
    }
  }

  @Synchronized
  private fun stop() {
    listener?.close()
    listener = null
    callback = null
  }

  private fun listen(server: ServerSocket, state: String, page: String) {
    while (!server.isClosed) {
      val client = try {
        server.accept()
      } catch (_: IOException) {
        return
      }
      try {
        client.use { receive(it, server, state, page) }
      } catch (_: IOException) {
        // The browser can open speculative connections or close a tab mid-request.
      }
    }
  }

  private fun receive(client: Socket, server: ServerSocket, state: String, page: String) {
    client.soTimeout = 2_000
    val line = readRequestLine(client.getInputStream().buffered()) ?: return
    val request = line.split(' ')
    val target = request.getOrNull(1)
    val uri = target?.takeIf { it.startsWith("/oauth/callback?") }?.let(Uri::parse)
    val accepted = request.size == 3 && request[0] == "GET" && uri != null &&
      uri.getQueryParameters("state") == listOf(state) &&
      (uri.getQueryParameters("code").size == 1 || uri.getQueryParameters("error").size == 1)

    if (accepted) {
      synchronized(this) {
        if (listener == server && callback == null) callback = target
      }
    }

    val body = if (accepted) page else "Ruta no disponible."
    val bytes = body.toByteArray(Charsets.UTF_8)
    val status = if (accepted) "200 OK" else "404 Not Found"
    val headers = "HTTP/1.1 $status\r\nContent-Type: text/html; charset=utf-8\r\n" +
      "Content-Length: ${bytes.size}\r\nConnection: close\r\nCache-Control: no-store\r\n" +
      "Referrer-Policy: no-referrer\r\n\r\n"
    client.getOutputStream().apply {
      write(headers.toByteArray(Charsets.US_ASCII))
      write(bytes)
      flush()
    }
  }

  private fun readRequestLine(input: InputStream): String? {
    val buffer = ByteArrayOutputStream()
    var lastBytes = 0
    repeat(16_384) {
      val byte = input.read()
      if (byte == -1) return null
      buffer.write(byte)
      lastBytes = (lastBytes shl 8) or byte
      if (lastBytes == 0x0d0a0d0a) return buffer.toString("UTF-8").substringBefore("\r\n")
    }
    return null
  }
}
