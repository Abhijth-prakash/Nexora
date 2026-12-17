jest.mock("../../services/aiService", () => ({ generateResponse: jest.fn() }));

const http = require("node:http");
const { once } = require("node:events");
const initializeSocket = require("../../config/socket");
const { generateResponse } = require("../../services/aiService");

test("rejects new AI messages and flushes the admitted reply before disconnecting", async () => {
  let start, finish;
  const admitted = new Promise(resolve => { start = resolve; });
  generateResponse.mockImplementation(() => new Promise(resolve => {
    finish = resolve;
    start();
  }));
  const server = http.createServer();
  const io = initializeSocket(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  let socket;
  try {
    const connection = once(io, "connection");
    socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/socket.io/?EIO=4&transport=websocket`);
    await once(socket, "open");
    socket.send("40");
    await connection;
    const received = [];
    let rejectLate;
    const rejected = new Promise(resolve => { rejectLate = resolve; });
    socket.addEventListener("message", event => {
      received.push(event.data);
      if (event.data.includes("Service temporarily unavailable")) rejectLate();
    });
    socket.send('42["send-message",{"message":"Show me shoes"}]');
    await admitted;

    const disconnected = once(socket, "close");
    const report = jest.fn();
    const draining = io.drainForShutdown(report);
    expect(report).toHaveBeenCalledWith("warn", "Waiting for active AI requests to complete.", { activeCount: 1 });
    expect(report.mock.calls.map(([, message]) => message)).not.toContain("All Socket.IO clients disconnected.");
    const refused = await fetch(`http://127.0.0.1:${server.address().port}/socket.io/?EIO=4&transport=polling`);
    expect(refused.status).toBe(403);
    socket.send('42["send-message",{"message":"Show me shirts"}]');
    await rejected;
    expect(generateResponse).toHaveBeenCalledTimes(1);
    finish({ content: "Fixture reply" });
    await Promise.all([draining, disconnected]);
    expect(received.some(packet => packet.includes("Fixture reply"))).toBe(true);
    expect(server.listening).toBe(true);
    expect(report.mock.calls.slice(-3).map(([, message]) => message)).toEqual([
      "All active AI requests completed.",
      "All Socket.IO clients disconnected.",
      "Socket.IO server closed successfully.",
    ]);
  } finally {
    finish?.({ content: "Fixture reply" });
    socket?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
