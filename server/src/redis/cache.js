const { run } = require("./client");

function get(key) {
  return run("get", async client => {
    const value = await client.get(key);
    return value === null ? null : JSON.parse(value);
  });
}

function set(key, value, ttlSeconds) {
  return run("set", client => client.set(key, JSON.stringify(value), { EX: ttlSeconds }));
}

function del(key) {
  return run("del", client => client.del(key));
}

function delByPrefix(prefix) {
  if (!prefix) return;
  const match = prefix.replace(/[\\*?\[\]]/g, "\\$&") + "*";
  return run("delete by prefix", async client => {
    for await (const keys of client.scanIterator({ MATCH: match, COUNT: 100 })) {
      if (keys.length) await client.del(keys);
    }
  });
}

module.exports = { get, set, del, delByPrefix };
