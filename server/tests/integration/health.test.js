const express = require("express");
const mongoose = require("mongoose");
const request = require("supertest");
const setupRoutes = require("../../routes");
const { mongoFixture } = require("../setup/mongo");

mongoFixture();
const app = express();
setupRoutes(app);

test("public readiness checks MongoDB and prevents cached responses", async () => {
  const command = jest.spyOn(mongoose.connection.db, "command");
  const { body } = await request(app).get("/api/health").expect(200).expect("Cache-Control", "no-store");
  expect(body).toMatchObject({ success: true, message: "Ready" });
  expect(command).toHaveBeenCalledWith({ ping: 1 }, { timeoutMS: 1000 });
});

test("a failed ping returns a sanitized 503 and the next probe can recover", async () => {
  jest.spyOn(mongoose.connection.db, "command").mockRejectedValueOnce(new Error("private provider detail"));
  const response = await request(app).get("/api/health").expect(503).expect("Cache-Control", "no-store");
  expect(response.body.error.code).toBe("SERVICE_UNAVAILABLE");
  expect(response.text).not.toContain("private provider detail");
  await request(app).get("/api/health").expect(200);
});

test("disconnected MongoDB returns 503 without queueing a ping", async () => {
  await mongoose.disconnect();
  const command = jest.spyOn(mongoose.connection.db, "command");
  await request(app).get("/api/health").expect(503);
  expect(command).not.toHaveBeenCalled();
});
