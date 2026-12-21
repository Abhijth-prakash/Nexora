const express = require("express");
const cookieParser = require("cookie-parser");
const request = require("supertest");
const jwt = require("jsonwebtoken");
const Authservice = require("../../services/Authservice");
const WalletService = require("../../services/Walletservice");
const { generateUserToken } = require("../../utils/jwt");
const { errorHandler } = require("../../middilewares/errorHandler");
const authRoutes = require("../../routes/user/authRoutes");
const walletRoutes = require("../../routes/user/walletRoutes");

const app = express();
app.use(cookieParser());
app.use("/auth", authRoutes);
app.use("/users", walletRoutes);
app.use(errorHandler);

const firstId = "000000000000000000000001";
const secondId = "000000000000000000000002";

test.each([undefined, "bad-token", jwt.sign({ id: firstId }, process.env.JWT_USER_SECRET, { expiresIn: -1 })])(
  "wallet rejects absent, invalid or expired authentication and marks the response no-store",
  async token => {
    const service = jest.spyOn(WalletService, "getWallet");
    const check = request(app).get("/users/wallet");
    if (token) check.set("Cookie", `userToken=${token}`);
    await check.expect("Cache-Control", "private, no-store").expect(401);
    expect(service).not.toHaveBeenCalled();
  }
);

test("wallet reads the signed-in account and logout clears the cookie and disconnects its socket session", async () => {
  const token = generateUserToken({ id: firstId });
  const service = jest.spyOn(WalletService, "getWallet").mockImplementation(async id => ({
    balance: id === firstId ? 400 : 35,
    transactions: id === firstId ? [{ reference: "first-private-transaction" }] : [],
  }));
  const revoke = jest.spyOn(Authservice, "revokeNexusCancellation");
  app.locals.disconnectCustomerSession = jest.fn();

  const before = await request(app).get("/users/wallet").set("Cookie", `userToken=${token}`)
    .expect("Cache-Control", "private, no-store").expect(200);
  expect(before.body.data).toMatchObject({ balance: 400 });
  const logout = await request(app).get("/auth/logout").set("Cookie", `userToken=${token}`)
    .expect("Cache-Control", "private, no-store").expect(200);
  expect(logout.headers["set-cookie"][0]).toMatch(/^userToken=;/);
  expect(app.locals.disconnectCustomerSession).toHaveBeenCalledWith(token);
  expect(revoke).toHaveBeenCalledWith(firstId, 0);
  await request(app).get("/users/wallet").set("Cookie", "userToken=" + token).expect(401);
  await request(app).get("/users/wallet").expect(401);

  const after = await request(app).get("/users/wallet").set("Cookie", `userToken=${generateUserToken({ id: secondId })}`).expect(200);
  expect(after.body.data).toEqual({ balance: 35, transactions: [] });
  expect(service.mock.calls.map(([id]) => id)).toEqual([firstId, secondId]);
});

test("ending a socket session disconnects its authenticated clients and leaves the other account connected", async () => {
  const http = require("node:http");
  const { once } = require("node:events");
  const WebSocket = require("ws");
  const User = require("../../models/User");
  const initializeSocket = require("../../config/socket");


  const server = http.createServer();
  const io = initializeSocket(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const clients = [];
  async function connect(token) {
    const connected = once(io, "connection");
    const client = new WebSocket(`ws://127.0.0.1:${server.address().port}/socket.io/?EIO=4&transport=websocket`, {
      headers: { Cookie: `userToken=${token}` },
    });
    clients.push(client);
    await once(client, "open");
    client.send("40");
    const [socket] = await connected;
    return { client, socket };
  }

  try {
    const firstToken = generateUserToken({ id: firstId, tokenVersion: (await User.findById(firstId, "+tokenVersion")).tokenVersion });
    const first = await connect(firstToken);
    const second = await connect(generateUserToken({ id: secondId }));
    const closed = once(first.client, "close");
    io.disconnectCustomerSession(firstToken);
    await closed;
    expect(first.socket.connected).toBe(false);
    expect(second.socket.connected).toBe(true);
    await User.updateOne({ _id: secondId }, { $inc: { tokenVersion: 1 } });
    const revoked = once(second.client, "close");
    second.client.send('42["message","test"]');
    await revoked;
    expect(second.socket.connected).toBe(false);
  } finally {
    clients.forEach(client => client.terminate());
    await io.close();
  }
});

require("../setup/mongo").mongoFixture();
beforeAll(() => Promise.all([firstId, secondId].map(require("../setup/customer"))));
