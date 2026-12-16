const { MemoryStore } = require("express-rate-limit");
const { run } = require("./client");

const increment = `
local count = redis.call('INCR', KEYS[1])
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  ttl = tonumber(ARGV[1])
  redis.call('PEXPIRE', KEYS[1], ttl)
end
return {count, ttl}
`;

class RedisRateLimitStore {
  constructor(namespace) {
    this.namespace = namespace;
    this.memory = new MemoryStore();
  }

  init(options) {
    this.windowMs = options.windowMs;
    this.memory.init(options);
  }

  key(identity) {
    return `nexora:rate-limit:${this.namespace}:${identity}`;
  }

  async increment(identity) {
    const local = await this.memory.increment(identity);
    const result = await run(`${this.namespace} rate limit`, client => client.eval(increment, {
      keys: [this.key(identity)], arguments: [String(this.windowMs)],
    }));
    if (!result || local.totalHits > result[0]) return local;
    return { totalHits: result[0], resetTime: new Date(Date.now() + result[1]) };
  }

  async decrement(identity) {
    await this.memory.decrement(identity);
    await run(`${this.namespace} rate limit decrement`, client => client.eval(
      "if tonumber(redis.call('GET', KEYS[1]) or '0') > 0 then return redis.call('DECR', KEYS[1]) end",
      { keys: [this.key(identity)], arguments: [] }
    ));
  }

  async resetKey(identity) {
    await this.memory.resetKey(identity);
    await run(`${this.namespace} rate limit reset`, client => client.del(this.key(identity)));
  }

  shutdown() {
    this.memory.shutdown();
  }
}

module.exports = RedisRateLimitStore;
