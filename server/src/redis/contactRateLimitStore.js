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

class ContactRateLimitStore {
  constructor() {
    this.memory = new MemoryStore();
  }

  init(options) {
    this.windowMs = options.windowMs;
    this.memory.init(options);
  }

  key(ip) {
    return `nexora:rate-limit:contact:${ip}`;
  }

  async increment(ip) {
    const local = await this.memory.increment(ip);
    const result = await run("contact rate limit", client => client.eval(increment, {
      keys: [this.key(ip)], arguments: [String(this.windowMs)],
    }));
    if (!result || local.totalHits > result[0]) return local;
    return { totalHits: result[0], resetTime: new Date(Date.now() + result[1]) };
  }

  async decrement(ip) {
    await this.memory.decrement(ip);
    await run("contact rate limit decrement", client => client.eval(
      "if tonumber(redis.call('GET', KEYS[1]) or '0') > 0 then return redis.call('DECR', KEYS[1]) end",
      { keys: [this.key(ip)], arguments: [] }
    ));
  }

  async resetKey(ip) {
    await this.memory.resetKey(ip);
    await run("contact rate limit reset", client => client.del(this.key(ip)));
  }

  shutdown() {
    this.memory.shutdown();
  }
}

module.exports = ContactRateLimitStore;
