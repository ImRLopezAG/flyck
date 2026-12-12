// A harness server (app.json `harness.servers`) for __tests__/lab/socket.harness.tsx, on
// 127.0.0.1 only. It echoes every message back. The message "drop" makes it close that
// connection, so the harness can watch flyck/socket reconnect.
const PORT = 8124;

Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  fetch(request, server) {
    if (server.upgrade(request)) return undefined;
    return new Response("flyck socket echo server\n");
  },
  websocket: {
    message(socket, message) {
      if (message === "drop") {
        socket.close(1001, "dropped by the test server");
        return;
      }
      socket.send(message);
    },
  },
});

console.error(`ws-echo: listening on 127.0.0.1:${PORT}`);

// A module, so its top-level names stay out of the other harness servers' scope.
export {};
