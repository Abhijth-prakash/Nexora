# HTTP rate limits

Limits count requests per client IP. Sensitive routes also have an independent account budget where an identity is available. Email-based budgets use the same normalization as the authentication controllers. COD OTP budgets use the authenticated user ID. The existing admin account lockout, OTP attempt checks, and Socket.IO limiter still apply.

| Policy | Requests per window | Routes |
| --- | --- | --- |
| `GENERAL` | 200 per minute | `/api/auth`, `/api/profile`, `/api/users`, and `/api/admin` |
| `USER_LOGIN` | 10 per 15 minutes | `POST /api/auth/login` |
| `ADMIN_LOGIN` | 5 per 15 minutes | `POST /api/admin/login` |
| `REGISTRATION` | 5 per 15 minutes | `POST /api/auth/register` |
| `PASSWORD_RECOVERY` | 5 per 15 minutes | User `forgetpassword` and `resetpassword`, admin `forgetpass` and `resetpass` |
| `OTP_GENERATION` | 3 per 10 minutes | `/api/auth/resendOtp` and `/api/users/order/cod/sendOtp` |
| `OTP_VERIFICATION` | 5 per 10 minutes | `/api/auth/verify` and `/api/users/order/cod/veirfyOtp` |

Each listed endpoint has its own counters even when several endpoints share configuration. Override defaults with `RATE_LIMIT_<POLICY>_MAX` and `RATE_LIMIT_<POLICY>_WINDOW_MS` in the backend environment. Values must be positive integers. A blocked request returns the standard Nexora error envelope with status `429`, code `RATE_LIMIT_EXCEEDED`, and a `Retry-After` header in seconds. `RateLimit` and `RateLimit-Policy` describe the applicable budgets.

## Reverse proxies

Leave `TRUST_PROXY_ADDRESSES` unset for direct traffic. Behind a reverse proxy, set it to the exact trusted proxy IP addresses or dedicated proxy CIDRs, separated by commas. For example, use `TRUST_PROXY_ADDRESSES=127.0.0.1,::1` only if the reverse proxy is the sole client reaching the backend from those addresses. Verify the addresses against the actual deployment. The public ingress must overwrite client-supplied forwarding headers with trusted values. In multi-hop setups each downstream proxy must append its peer address, and only the named proxies should be able to reach the backend on those trusted addresses.

Express uses the nearest untrusted address when walking `X-Forwarded-For` from a trusted peer. Requests arriving directly from an untrusted peer use the socket address. See [Express behind proxies](https://expressjs.com/en/guide/behind-proxies/).

## Store

The default in-memory store resets when the server process restarts. Counters are local to each process and are not shared across workers, containers, or backend instances. For a shared store, supply a separate store instance and namespace per policy through the `createStore` argument of `createRateLimiters`.

## Redis for catalog reads and reservation expiry

In local development, add `REDIS_URL=redis://localhost:6379` to the ignored
`server/.env`. Omit it to disable Redis. Keep hosted connection URLs in the
deployment secrets configuration or the ignored environment file. For expiry
notifications, enable the Redis server's `notify-keyspace-events` setting with
the `E` and `x` flags. For a disposable local server, use
`redis-server --notify-keyspace-events Ex`. Managed Redis may require enabling
this through the provider. The app subscribes to the database in `REDIS_URL`
and does not change the Redis server's settings.

### Design and tradeoffs

- **Cache-aside.** The public product list and detail controllers serve a Redis
  hit and call their original MongoDB code on a miss. Keys include every
  accepted list query field in a stable order. Lists expire in 5 minutes and
  details in 10 minutes. The API sends the same JSON on either path. Checkout
  checks MongoDB for price and stock. Cart, orders, authenticated user data,
  sessions, and rate limits have no Redis cache.
- **Invalidation.** Catalog and stock writes invalidate after the MongoDB write
  or transaction commits. A product change deletes its detail key and rotates
  the lists by removing their version. A change to a populated category name
  invalidates all catalog entries. Old list versions expire naturally.
  Version checks make late fills from older generations invisible. An app
  process that encounters an invalidation failure goes to MongoDB and rotates
  the global product epoch once Redis is reachable. A different API replica can
  still see cached data until that recovery or the entry's TTL if only the
  writer loses Redis connectivity. Writes made directly to MongoDB outside
  Nexora's services are reflected when entries expire.
- **Reservation copy.** `reservation:<productId>:<userId>` contains an advisory
  reservation ID and deadline. It is written after the checkout transaction
  commits and expires at the MongoDB deadline, up to 600 seconds later. The
  advisory lookup falls back to MongoDB on a miss. A Redis expiry event calls
  the same MongoDB release job as cron, scoped to the product and buyer. MongoDB
  rechecks status and deadline before restoring stock. Duplicate or missed
  notifications leave the minute-based cron job in place.
- **Failure and stampedes.** Redis starts in the background. Cache commands have
  a short timeout and failure falls back to MongoDB. A Redis outage costs cache
  hits and prompt expiry notifications. Simultaneous misses for the same key
  share a single load per Node.js process. TTLs cap cache lifetime, and targeted
  detail invalidation limits the number of details that go cold. Short bursts of
  MongoDB reads can still occur across replicas after a list invalidation or
  simultaneous expiry.

### Manual verification

1. With Redis Insight connected to the database selected in `REDIS_URL`, open
   Browser and filter for `products:list:*` or `products:detail:*`. Request
   `GET /api/users/products?limit=12&page=1` and a detail at
   `GET /api/users/product?id=<productId>`. The first requests create JSON
   entries with TTLs near 300 and 600 seconds. Repeat both requests and check
   that the keys are reused and TTLs count down. In an isolated Redis instance,
   compare `INFO stats` and the server's product-fetch logs to confirm the hit.
2. Change the product price in the admin panel. Repeat the same requests and
   verify the new price appears. The prior detail entry is deleted and the next
   list read uses a new generation.
3. Set stock to 1 on a test product and attempt checkout from two test accounts.
   Confirm one reservation succeeds and Redis Insight shows the reservation key
   and deadline. Leave it unpaid for 10 minutes. Confirm the key expires,
   MongoDB restores stock once, and another buyer can reserve it. The MongoDB
   deadline must also pass for stock to return. Removing a key early is
   insufficient to release stock.
4. Stop the disposable Redis server. Repeat both product reads and run checkout
   on a test item. Verify MongoDB still serves products, grants the hold, and
   releases an expired unpaid hold on the existing minute schedule. Restart
   Redis and check that later catalog requests can fill the cache again.

The new integration suite can run alongside the regular tests with local ports.
Use a disposable Redis instance with `Ex` notifications and a disposable
MongoDB replica set. The suite uses Redis DB 14 and a generated MongoDB database.

```sh
NEXORA_TEST_REDIS_PORT=6379 NEXORA_TEST_MONGO_PORT=27017 npm test
```
