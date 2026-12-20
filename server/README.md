# HTTP rate limits

Limits count requests per client IP. Sensitive routes also have an independent account budget where an identity is available. Email-based budgets use the same normalization as the authentication controllers. COD OTP budgets use the authenticated user ID. The existing admin account lockout, OTP attempt checks, and Socket.IO limiter still apply.

| Policy | Requests per window | Routes |
| --- | --- | --- |
| `CONCERN_REPLY` | 10 per 15 minutes per admin | `POST /api/admin/concerns/:id/reply` |
| `CONTACT` | 5 per 15 minutes | `POST /api/contact` |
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

Contact submissions and admin concern replies use separate atomic Redis counters when the shared Redis client is available. During a Redis outage, each process enforces the same cap using its local counter.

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

The Redis provider tests are documented in [Backend tests](#backend-tests).

## Catalog search and autocomplete

The homepage calls `GET /api/users/catalog/suggestions?q=running&limit=8`.
The endpoint takes a trimmed query of 2–80 characters and a limit of 1–10.
Optional parameters are `page` (1–6), `category` and `subCategory`
(MongoDB IDs), and `sort` (`low`, `high`, or `new`). Pagination and
sorting operate within the 60 best candidates. Sorting changes the order of
products by current offer price or creation date and leaves taxonomy results
in their ranked positions.
Results use the normal success envelope and have a `kind` of `product`,
`category`, or `subcategory`. Exact SKUs rank ahead of prefix matches.
A product contributes its base offer and each variant to search. Suggestions
collapse those offers to the best match per product. The storefront opens the
existing `/product/:id?variant=<id>` and
`/category/products/:id?subCategory=<id>` routes.

Search uses Elasticsearch for ranking and MongoDB for public visibility,
current names and routing relationships, price, stock, and thumbnails. A stale
Elasticsearch hit is filtered out if the product, variant, or its catalog
classification has been hidden or removed. Newly published entries become
discoverable in Elasticsearch after indexing.

On connection failures, timeouts, selected upstream availability responses,
or a missing index, suggestions fall back to MongoDB. An empty or entirely stale Elasticsearch
result also checks MongoDB for description matches and unindexed entries. The backend waits five seconds before
allowing one Elasticsearch recovery probe per process. Elasticsearch requests
have no retries and a 500 ms deadline. If MongoDB is also unavailable, the
endpoint returns the standard `503 SERVICE_UNAVAILABLE` response.

MongoDB uses escaped case-insensitive regex for public names, product brands
and descriptions, category descriptions, and exact product or variant SKUs.
Matching categories and subcategories also contribute their visible products.
Taxonomy matches are capped before using their IDs in the product query. Each
MongoDB operation has a 250 ms budget. Category and subcategory relationship
indexes help when filters can narrow the query. Unfiltered substring regex can
scan documents, so fallback is sized for autocomplete rather than full-catalog
exports or deep pagination.

### Local setup

Use Node 22 or newer, Elasticsearch 9.x, and a MongoDB replica set or sharded cluster. The
backfill and worker need replica-set change-stream history. The app's MongoDB
account also needs read/write access to `catalog_search_checkpoints`.

In the ignored `server/.env`, configure your local endpoint and generated
CA certificate. Choose either a username/password pair or an API key.

```dotenv
ELASTICSEARCH_URL=https://localhost:9200
ELASTICSEARCH_USERNAME=elastic
ELASTICSEARCH_PASSWORD=<your-local-password>
ELASTICSEARCH_CA_PATH=/absolute/path/to/http_ca.crt
# ELASTICSEARCH_API_KEY=<encoded-api-key>
ELASTICSEARCH_SYNC=true
```

The CA file is read by the backend. Keep it outside the repository. The client
verifies the certificate and hostname. For a hosted cluster, change the URL to
the hosted HTTPS endpoint, replace the local credentials with its API key or
service account, and remove `ELASTICSEARCH_CA_PATH` if the provider uses a
publicly trusted CA. Enable `ELASTICSEARCH_SYNC` on a single instance and set
it to `false` on the other API instances. Hosted instances are outside the
scope of local verification. See the [Elastic Node client connection guide](https://www.elastic.co/docs/reference/elasticsearch/clients/javascript/connecting).

### Backfill and sync

Before a backfill, confirm that `MongoUrl` and `ELASTICSEARCH_URL` in
`server/.env` point to your intended local services.

```bash
cd server
npm install
npm run catalog:backfill
npm run dev
```

A backfill builds a new `nexora-catalog-v1-*` index with deterministic IDs,
refreshes it, records a MongoDB change-stream resume token, then atomically
switches the `nexora-catalog` alias. Old indices are retained for inspection.
A failed build leaves the previous alias serving. Run only one backfill at a time.

The worker processes committed catalog changes in order. Each successful
change advances the MongoDB checkpoint. If a write fails, the worker retries
from the last checkpoint. If the relevant MongoDB oplog history has already
expired, run another backfill to rebuild from current MongoDB state. The
worker logs this condition and rechecks for a new index.

### Smoke tests

```bash
curl --get 'http://localhost:8888/api/users/catalog/suggestions' --data-urlencode 'q=run'
curl --get 'http://localhost:8888/api/users/catalog/suggestions' --data-urlencode 'q=YOUR-SKU' --data-urlencode 'limit=3'
curl -i 'http://localhost:8888/api/users/catalog/suggestions?q=x'
```

Use your configured backend port. Try a partial name and an exact SKU in the
homepage search box, then use the arrow keys and Enter to select a suggestion.
Check that selecting a variant opens that option and selecting a subcategory
applies its filter. Hide a fixture product and repeat its query. Stop only
your disposable test Elasticsearch and confirm suggestions still return MongoDB
results with the same response shape. Restart it and verify Elasticsearch
ranking resumes after the recovery window. The feature does not require new
index mappings or a backfill for existing Elasticsearch installations.

## Backend tests

Run from `server/`:

```sh
npm ci
npm test
npm run test:watch
npm run test:unit
npm run test:integration
npm run test:coverage
```

Jest runs CommonJS tests in Node. The npm scripts enable VM module support
because the MongoDB driver imports native Node modules dynamically. Tests live
under `tests/unit/` and `tests/integration/`. Shared test data goes in
`tests/fixtures/`, and test environment and resource lifecycle helpers go in
`tests/setup/`. Coverage is printed in the terminal. The LCOV report is
written to `coverage/lcov.info`, with a browsable report in
`coverage/lcov-report/`.

Tests use dummy settings and bypass `server/.env`. The MongoDB fixture starts a
fresh loopback server with its own data directory. For suites that use
transactions or change streams, it starts a single-member replica set.
MongoDB Memory Server downloads a compatible binary on first use. To use a
compatible installed binary instead, set `MONGOMS_SYSTEM_BINARY` to its
absolute path and `MONGOMS_VERSION` to that binary's version.

When adding a unit test, exercise a single service, middleware, or utility
with `expect` and Jest mocks for its dependencies. Fully mock Mongoose query
chains and assert on the service's return value or error. Use Supertest and
the actual Express routes for new HTTP tests. For database integration tests,
register `mongoFixture()` within the integration suite and seed only the data
each test needs. Await request and teardown promises. Jest clears and
restores spies between tests. The test setup stubs Cloudinary, Razorpay,
email, and Groq so provider calls stay local to the test process.

### Optional Redis and Elasticsearch integration tests

The default suite covers Redis-disabled behavior and the Elasticsearch
unavailable response. To include the Redis cache and stock reservation
scenarios, start a **dedicated disposable** Redis instance in a separate
terminal. The suite uses database 14 and requires expiry notifications.

```sh
redis-server --bind 127.0.0.1 --port 28754 --notify-keyspace-events Ex --save "" --appendonly no
NEXORA_TEST_REDIS_PORT=28754 npm run test:integration
```

For the Elasticsearch ranking, visibility, replay, and alias tests, start a
**dedicated disposable** Elasticsearch 9.x instance with HTTPS on
`127.0.0.1:28751`. Put only that fixture's `elastic` password in
`password` and its HTTP CA at `config/ca.crt` under a local fixture
directory. The tests manage the catalog alias and start their own MongoDB
replica set. Keep the fixture credentials outside the repo.

```sh
CATALOG_TEST_FIXTURE_DIR=/absolute/path/to/fixture npm run test:integration
```

Set both opt-in variables for a complete provider run.


## Customer concerns

The storefront sends `POST /api/contact` with `username`, `email`,
`concernType`, and `message`. Guests can submit. If a user cookie is
present, it must verify successfully and supplies the saved user ID. The
success envelope contains no customer data.

The admin concern inbox uses `GET /api/admin/concerns`,
`GET /api/admin/concerns/:id`, `PATCH /api/admin/concerns/:id/read`, and
`PATCH /api/admin/concerns/:id/status`. Lists accept `page`, `limit`,
`search`, `concernType`, `status`, `read`, and `sort`. Summary counts
cover the entire concern collection. The message preview is returned only to
admins. Admins can send a reply with `POST /api/admin/concerns/:id/reply` using
`email`, `subject`, and `message`. The request email must match the saved
concern recipient. The API confirms SMTP acceptance and leaves the concern
status unchanged. Replies use the existing SMTP settings and set
`nexorastorekerala@gmail.com` as Reply-To.


## Cancelled coupon reconciliation

A whole-order cancellation releases the redemption in the cancellation transaction.
An item cancellation does this only when it removes the last active item.
For historical cancellations, supply an explicit `MongoUrl` for the intended
replica set and run `node scripts/releaseCancelledCoupon.js NEWYEARSMASH` from
the server directory. This defaults to a dry run. Review the matched count
before using `--apply` for that coupon. The operation skips missing and
mismatched orders and stops on counter drift. Repeating it leaves previously
released orders alone. Normal expiry and eligibility rules still apply.

For a historical delivered order with payment method and payment status
both set to COD, verify the collection independently before using **Confirm COD
collection** in Admin order details. This records the admin and confirmation
time while preserving the original delivery date. Orders with refunds or
cancelled items require separate review.

## Homepage coupon promotions

The homepage fetches `GET /api/users/coupons/promotions` without signing in.
Use **Promote on the homepage** in the existing admin coupon form to opt a
coupon into public display. Existing coupons are excluded until opted in.
The endpoint returns up to two active, started, unexpired offers with remaining
global availability, ordered by expiry. It exposes public discount terms and
whether the offer is category-restricted. Checkout still validates the cart,
category, and per-customer eligibility before applying a code.

## Nexus AI order cancellation

Authenticated customers can ask Nexus AI to find their orders by reference,
product, status, or date. The assistant presents an eligible order and its
current refund terms before the customer can cancel. Reply with the exact
confirmation shown in the chat within five minutes, or reply **Keep order**.
Confirmations are bound to the user, conversation, and socket that displayed
the prompt. After reconnecting, request a new confirmation.

Redis stores and atomically consumes pending confirmations. The model can
request a confirmation but does not have access to the cancellation mutation.
The backend reuses manual cancellation's MongoDB transaction, stock handling,
and wallet refund logic. If Redis is unavailable, AI cancellation stays
disabled while manual cancellation continues through My Orders.
