const mongoose = require("mongoose");
const { MongoMemoryServer, MongoMemoryReplSet } = require("mongodb-memory-server");

function mongoFixture({ replicaSet = false } = {}) {
  let instance;
  beforeAll(async () => {
    instance = replicaSet
      ? await MongoMemoryReplSet.create({ replSet: { count: 1 } })
      : await MongoMemoryServer.create();
    await mongoose.connect(instance.getUri(), { dbName: "nexora_test" });
    for (const model of Object.values(mongoose.models)) {
      await model.createCollection();
      await model.createIndexes();
    }
  }, 120000);

  afterAll(async () => {
    try {
      await mongoose.disconnect();
    } finally {
      await instance?.stop();
    }
  });
}

module.exports = { mongoFixture };
