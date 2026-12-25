<p align="center">
  <img src="client/public/nexora.svg" width="205" alt="Nexora logo">
</p>

# Nexora

**AI-Powered E-Commerce Platform**

[![Nexora CI](https://github.com/Abhijth-prakash/Nexora/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/Abhijth-prakash/Nexora/actions/workflows/ci.yml)
[![Nexora CD](https://github.com/Abhijth-prakash/Nexora/actions/workflows/cd.yml/badge.svg?branch=master)](https://github.com/Abhijth-prakash/Nexora/actions/workflows/cd.yml)
![React](https://img.shields.io/badge/React-19-087EA4?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22-397B35?logo=nodedotjs&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-116149?logo=mongodb&logoColor=white)

Nexora connects a customer storefront and an administrative dashboard to one commerce API. Shoppers can find a specific variant through autocomplete or conversation, pay online or on delivery, and manage the order through returns. Administrators manage the same catalogue, inventory, promotions and fulfilment records.

## Live applications

| Application | URL |
|---|---|
| Customer storefront | [https://d19b6qrla4oi9d.cloudfront.net](https://d19b6qrla4oi9d.cloudfront.net) |
| Admin dashboard | [https://dpqesgjs917eh.cloudfront.net/](https://dpqesgjs917eh.cloudfront.net/) |
| Backend server | [https://nexora-server.duckdns.org](https://nexora-server.duckdns.org) |
| API health check | [https://nexora-server.duckdns.org/api/health](https://nexora-server.duckdns.org/api/health) |
| GitHub repository | [Abhijth-prakash/Nexora](https://github.com/Abhijth-prakash/Nexora) |

The backend URL is an API origin. Its root returns 404. Use `GET /api/health` to check readiness. The admin dashboard requires an administrator account.

## Contents

[Overview](#overview) · [Features](#features) · [Technology stack](#technology-stack) · [System architecture](#system-architecture) · [Backend architecture](#backend-architecture) · [Repository layout](#repository-layout) · [Database design](#database-design) · [API reference](#api-reference) · [Security](#security) · [Local development](#local-development) · [Testing](#testing) · [CI and CD](#ci-and-cd) · [Production infrastructure](#production-infrastructure) · [Screenshots](#screenshots) · [Engineering highlights](#engineering-highlights) · [Future improvements](#future-improvements) · [Author](#author) · [License](#license)

## Overview

A search result can be out of date, a payment callback can arrive twice, and an order can be cancelled after a coupon has been redeemed. Nexora handles these cases at different stages. Search proposes candidates, the API checks current catalogue records, and checkout revalidates stock and discounts. Payment verification and reconciliation determine when an order can be confirmed or refunded.

Nexus AI gives shoppers another way to use the store. The assistant can find products and use account tools within a verified customer session. The server controls access to account data and requires confirmation for order cancellation.

## Features

### Customer application

| Area | What shoppers can do |
|---|---|
| Account | Register with email OTP verification, sign in with a password or Google, recover access, edit a profile and manage addresses. |
| Discovery | Browse categories, filter by brand and price, sort and paginate results, choose product variants and save wishlist items. |
| Checkout | Use a guest or customer cart, merge items on sign-in, buy now, inspect available coupons and preview discounts. |
| Payments | Pay with Razorpay or wallet balance, retry eligible failures, or verify cash on delivery (COD) by email OTP. |
| After purchase | Track order status, download PDF invoices, cancel eligible orders or items, request returns, check refunds and wallet activity, and review eligible purchases. |

The responsive storefront includes mobile navigation, loading skeletons and account views. Homepage promotions show up to two eligible offers in expiry order. A personal redemption limit can change the displayed status while global availability determines whether an offer can appear.

### Admin dashboard

- Sign in through a separate admin session, view customers, block or unblock accounts, and respond to customer concerns.
- Manage product inventory, variants, visibility, categories, subcategories, promotional banners and coupons.
- Update fulfilment status, confirm outstanding COD collections, process returns and review refunds.
- Inspect sales and revenue over a date range and export a CSV report.

### Nexus AI

[Socket.IO chat](server/sockets/chatSocket.js) supports guest discovery and authenticated customer conversations. The server applies chat rate limits, passes recent context to [Groq and the tool executor](server/services/aiService.js), and can return product cards. Signed-in customers can reopen, rename and delete conversations. Account actions use the server-side customer identity. AI cancellation needs Redis to consume a one-time confirmation bound to the customer, conversation and socket. If Redis is unavailable, customers can still cancel eligible orders through My Orders. See the [cancellation flow](server/ai/orderCancellationFlow.js).

### Intelligent search

[Catalogue search](server/services/CatalogSearchService.js) supports two selectable providers. Set `CATALOG_SEARCH_PROVIDER=atlas` for MongoDB Atlas Search. The code default is `elasticsearch`. Both remain in the repository.

- Autocomplete ranks product, category and subcategory candidates. Exact SKUs and variant attributes help distinguish similar products.
- The [Atlas query builder](server/src/atlasSearch/query.js) and [candidate reader](server/src/atlasSearch/search.js) handle prefixes, cross-field terms and embedded variants. Matching a colour and size must identify a valid offer.
- The API reloads current MongoDB records, checks parent visibility, removes duplicate suggestions and applies pagination. A provider timeout or an empty set of usable suggestions can trigger [MongoDB fallback](server/services/MongoCatalogSearchService.js). Ranking can differ during fallback.
- Atlas queries use the existing Mongoose connection with a configurable timeout, defaulting to 500 ms. Selecting Atlas does not automatically disable the Elasticsearch sync worker.

## Technology stack

| Layer | Technologies and responsibilities |
|---|---|
| Frontends | React 19, TypeScript, Vite, Redux Toolkit, React Router, Tailwind CSS 4, Axios |
| API | Node.js 22, Express 5, Mongoose 9, Joi validation, Winston logging |
| Database | MongoDB Atlas, transactions and embedded documents |
| Search | MongoDB Atlas Search, Elasticsearch, MongoDB fallback |
| Cache and reservations | Redis catalogue caching and expiry notifications, MongoDB reservation records |
| AI and real time | Groq SDK, server-side tools, Socket.IO |
| Identity and email | JWT cookies, bcrypt, Passport Google OAuth, Nodemailer over SMTP |
| Payments | Razorpay, COD verification, internal wallet |
| Product media | Cloudinary uploads through Multer |
| Testing | Jest, React Testing Library, Supertest, MongoDB Memory Server |
| Hosting | AWS S3, CloudFront, EC2, Nginx, PM2 |
| Delivery | GitHub Actions, npm lockfiles, AWS CLI, SSH |

## System architecture

The two web applications use separate CloudFront distributions. Static files and API traffic have different destinations. The diagram shows both supported search configurations. Public health checks do not identify the selected provider or whether Redis is enabled.

```mermaid
flowchart LR
  Shopper[Customer browser] --> Store[CloudFront storefront]
  Admin[Admin browser] --> Panel[CloudFront admin]
  Store -->|Static assets| S1[(S3 storefront)]
  Panel -->|Static assets| S2[(S3 admin)]
  Store -->|API and Socket.IO| Proxy
  Panel -->|API| Proxy
  subgraph EC2[AWS EC2]
    Proxy[Nginx] --> API[Express REST API]
    Proxy --> Socket[Socket.IO]
    PM[PM2] -. manages .-> Node[Node.js process]
    Node --- API
    Node --- Socket
    Socket --> Tools[Nexus AI tools]
  end
  Tools --> Groq[Groq]
  Tools -. Cancellation confirmations .-> Redis
  Tools --> DB[(MongoDB Atlas)]
  API --> DB
  API -. Atlas mode .-> Search[Atlas Search indexes]
  Search --- DB
  API -. Elasticsearch mode .-> ES[Elasticsearch]
  API -. optional .-> Redis[(Redis)]
  API --> Media[Cloudinary media]
  API --> Mail[SMTP email]
  API --> Pay[Razorpay]
  Pay -->|Signed webhook| Proxy
```

## Backend architecture

[server.js](server/server.js) connects MongoDB, runs seeders, starts reservation and payment jobs, initializes integrations and binds HTTP and Socket.IO. The [shutdown coordinator](server/shutdown/gracefulShutdown.js) drains requests and closes resources on termination.

| Location | Responsibility |
|---|---|
| [Routes](server/routes/index.js) | Mount public, customer and admin endpoints. The [Razorpay webhook](server/routes/razorpayWebhook.js) receives the raw body before JSON parsing. |
| [Middleware](server/middilewares) | Authenticate sessions, enforce limits and translate errors through a central error handler. The directory uses the repository spelling. |
| [Controllers](server/controllers) | Validate request data, call services and return consistent HTTP responses. |
| [Services](server/services) | Implement pricing, inventory, order transitions, payments, refunds, reporting and search. Services query Mongoose models directly. |
| [Models](server/models) | Define schemas, references, indexes and persistence hooks. |
| [Configuration](server/config) and [utilities](server/utils) | Read environment settings, initialize providers, validate inputs, log events and run background work. |
| [Socket handlers](server/sockets) and [AI tools](server/ai) | Manage chat events, conversation context and permitted tool execution. |

## Repository layout

```text
Nexora/
├── .github/
│   ├── workflows/              ci.yml and cd.yml
│   └── scripts/                Backend deployment and rollback
├── client/
│   ├── public/                 Brand assets
│   └── src/                    Store pages, components, Redux, utilities and tests
├── AdminPanel/
│   ├── public/
│   └── src/                    Admin pages, components, Redux, utilities and tests
└── server/
    ├── server.js
    ├── .env.example
    ├── config/
    ├── routes/
    ├── controllers/
    ├── middilewares/
    ├── services/
    ├── models/
    ├── ai/
    ├── sockets/
    ├── src/
    │   ├── atlasSearch/
    │   ├── elasticsearch/
    │   └── redis/
    ├── utils/
    ├── scripts/
    ├── shutdown/
    └── tests/                  Unit, integration, live and setup fixtures
```

## Database design

The diagram uses logical model names. Variants, order items and wallet transactions are embedded subdocuments. Other relationships represent document references.

```mermaid
erDiagram
    USER ||--o{ ADDRESS : saves
    USER ||--o| CART : owns
    USER ||--o{ WISHLIST : saves
    PRODUCT ||--o{ WISHLIST : appears_in
    CATEGORY ||--o{ SUBCATEGORY : contains
    CATEGORY ||--o{ PRODUCT : classifies
    SUBCATEGORY ||--o{ PRODUCT : groups
    PRODUCT ||--o{ VARIANT : embeds
    USER ||--o{ REVIEW : writes
    PRODUCT ||--o{ REVIEW : receives
    USER ||--o{ ORDER : places
    ORDER ||--|{ ORDER_ITEM : embeds
    PRODUCT ||--o{ ORDER_ITEM : identifies
    ORDER ||--o{ RETURN : receives
    ORDER ||--o{ RAZORPAY_REFUND : tracks
    COUPON o|--o{ ORDER : discounts
    COUPON ||--o{ COUPON_REDEMPTION : records
    USER ||--o{ COUPON_REDEMPTION : redeems
    ORDER ||--o| COUPON_REDEMPTION : consumes
    USER ||--o| WALLET : owns
    WALLET ||--o{ WALLET_TRANSACTION : embeds
    USER ||--o{ CONVERSATION : owns
    CONVERSATION ||--o{ MESSAGE : contains
```

- **Catalogue.** The `categories`, `subcategories` and `products` collections determine which offers are visible. Product variants live under [Product](server/models/Product.js). Cart and order lines can identify a selected variant.
- **Purchases.** [Order](server/models/Order.js) stores item details, payment state and provider identifiers. [Stock reservations](server/models/StockReservation.js) hold inventory during checkout. [Razorpay events and refunds](server/models/Razorpay.js) track webhook processing and source refunds separately.
- **Balances and discounts.** [Wallet](server/models/Wallet.js) stores the balance and transaction history. [Coupon and CouponRedemption](server/models/Coupon.js) distinguish global usage from individual redemptions linked to orders.
- **Accounts.** Customer and administrator identities use separate models. Addresses, reviews, conversations and messages retain references used to scope access and display history.

## API reference

Selected routes below include the full prefix. Customer and admin access refer to their respective session cookies. Paths are copied from the [route registrations](server/routes/index.js), including the existing spelling of `veirfyOtp`.

| Area | Method and path | Access | Purpose |
|---|---|---|---|
| Health | `GET /api/health` | Public | Check MongoDB readiness, returning 200 or 503 |
| Registration | `POST /api/auth/register`, `POST /api/auth/verify` | Public | Register and verify an email OTP |
| Session | `POST /api/auth/login`, `GET /api/auth/logout` | Public | Establish or clear a customer session |
| OAuth | `GET /api/auth/google`, `GET /api/auth/google/callback` | Public OAuth flow | Start and complete Google sign-in |
| Profile | `GET /api/auth/user`, `POST /api/auth/editProfile` | Customer | Read or update the current profile |
| Addresses | `GET /api/profile/address`, `POST /api/profile/address` | Customer | List or add addresses |
| Catalogue | `GET /api/users/products`, `GET /api/users/product?id=…` | Public | Filter or search the listing, or read one product |
| Search | `GET /api/users/catalog/suggestions?q=…`, `GET /api/users/catalog/facets` | Public | Request suggestions (2–80 characters) or filter options |
| Promotions | `GET /api/users/coupons/promotions` | Public, optional session | Read homepage offers |
| Cart | `GET /api/users/cart`, `POST /api/users/cart`, `POST /api/users/cart/merge` | Customer | Read, add or merge items |
| Wishlist | `GET /api/users/wishlist`, `POST /api/users/wishlist` | Customer | List or save selections |
| Coupons | `GET /api/users/cart/coupons`, `POST /api/users/cart/coupons` | Customer | List or validate checkout coupons |
| Checkout | `POST /api/users/order/orderSummary`, `POST /api/users/order/GenerateOrder` | Customer | Calculate totals and prepare an order |
| Razorpay | `POST /api/users/order/payment/razorpay`, `POST /api/users/order/razorpay/verifypayment` | Customer | Initiate and verify online payment |
| Webhook | `POST /api/webhooks/razorpay` | Provider signature | Process Razorpay events |
| COD | `POST /api/users/order/cod/sendOtp`, `POST /api/users/order/cod/veirfyOtp` | Customer | Send and verify the COD code |
| Wallet | `GET /api/users/wallet`, `POST /api/users/order/:id/pay-wallet` | Customer | Inspect wallet activity or pay for an order |
| Orders | `GET /api/users/order`, `PATCH /api/users/order/:id/cancel` | Customer | Track orders and cancel eligible purchases |
| Returns | `POST /api/users/order/return`, `GET /api/users/order/return` | Customer | Request and track returns |
| Reviews | `GET /api/users/products/review` | Public | Read product reviews |
| Reviews | `POST /api/users/products/review`, `PATCH /api/users/products/review/:reviewId` | Customer | Submit or edit a review |
| Chat | `GET /api/users/conversations`, `GET /api/users/conversations/:id/messages` | Customer | Load conversation history |
| Admin login | `POST /api/admin/login` | Public, rate limited | Establish an admin session |
| Customers | `GET /api/admin/users/view`, `POST /api/admin/users/block` | Admin | List or block customers |
| Merchandising | `POST /api/admin/products`, `POST /api/admin/category`, `POST /api/admin/banners` | Admin | Create catalogue and promotional content |
| Coupons | `PATCH /api/admin/coupon/:id`, `GET /api/admin/coupon/:id/usage` | Admin | Edit an offer or review redemptions |
| Fulfilment | `PATCH /api/admin/orders/:id/status`, `PATCH /api/admin/orders/:id/cod-collection` | Admin | Update delivery status or confirm collection |
| Reporting | `GET /api/admin/orders/report`, `GET /api/admin/returns` | Admin | Inspect sales and returns |

## Security

- **Sessions.** Customer and admin JWTs use separate secrets and role checks. HTTP-only cookies use SameSite Lax and Secure in production. [Authentication middleware](server/middilewares/auth.js) checks stored session versions and rejects blocked or unverified customers.
- **Account recovery.** Passwords are hashed with bcrypt. Expiring OTPs, attempt limits and route-specific throttles protect verification, password recovery and login, including admin login.
- **Requests.** Server-side validation checks inputs. Credentialed CORS uses the configured frontend origins. Production endpoints use HTTPS. Client route guards complement the API's authorization checks.
- **Payments.** Server-calculated amounts, signature checks, provider status checks and webhook receipts protect payment transitions. Read the [payment transition and recovery notes](server/PAYMENT_SECURITY.md) before changing checkout.
- **Secrets.** Keep credentials in ignored server environment files or deployment secrets. Browser builds expose Vite variables to users. Only put public configuration there.

## Local development

### 1. Prerequisites

Use Node.js 22 and npm, matching CI. Prepare an isolated MongoDB replica set or Atlas development database with transaction support. Development startup runs seeders and background jobs, so never point it at a production database. Redis and external search are optional for basic catalogue reads.

### 2. Clone and install

Each application has its own lockfile. Run these commands from a shell with Git and npm available.

```bash
git clone https://github.com/Abhijth-prakash/Nexora.git
cd Nexora
npm ci --prefix server
npm ci --prefix client
npm ci --prefix AdminPanel
```

### 3. Configure the API

Start with [server/.env.example](server/.env.example). It contains a subset of the settings read by [config.js](server/config/config.js). Copy it once on a fresh checkout.

```bash
cp -n server/.env.example server/.env
```

Add or update these entries in `server/.env`. Replace placeholders with independent local secrets and development credentials. Keep the mixed-case names exactly as shown. Set each key once.

```dotenv
NODE_ENV=development
PORT=8888
MongoUrl=mongodb://127.0.0.1:27017/nexora_dev?replicaSet=rs0
FRONTEND_URL=http://localhost:5173
ADMIN_APP_URL=http://localhost:5174
JWT_USER_SECRET=<random-customer-secret>
JWT_ADMIN_SECRET=<different-random-admin-secret>
OTP_SECRET=<independent-random-secret-at-least-32-bytes>
clientID=<google-development-client-id>
clientSecret=<google-development-client-secret>
GOOGLE_CALLBACK_URL=http://localhost:8888/api/auth/google/callback
RazorPay_api_key=<razorpay-test-key-id>
RazorPay_api_secret=<razorpay-test-key-secret>
RAZORPAY_WEBHOOK_SECRET=<separate-test-webhook-secret>
GROQ_API_KEY=<groq-development-key>
ELASTICSEARCH_URL=
ELASTICSEARCH_SYNC=false
ENABLE_ADMIN_SEED=false
```

The example URI assumes an initialized local replica set named `rs0`. Use your own development URI if different. Google, Razorpay and Groq clients are constructed during module loading. Supply their configuration before startup. End-to-end provider flows require working development accounts.

| Integration | Additional configuration |
|---|---|
| Email | Configure `EMAIL_host`, `EMAIL_port`, `EMAIL_secure`, `EMAIL_user`, `EMAIL_password` and `EMAIL_from` with a development SMTP provider for OTPs and notifications. |
| Media | Set `Cloudinary_cloud_name`, `Cloudinary_api_key` and `Cloudinary_api_secret` for uploads. |
| Admin | For initial provisioning only, set `ENABLE_ADMIN_SEED=true` with a private `ADMIN_EMAIL` and `ADMIN_PASSWORD`. After startup, disable seeding and remove those credentials. |
| Catalogue | Set `UncategorisedId` to the seeded Uncategorised category ID in your development database for catalogue exclusions. |
| Redis | Set `REDIS_URL` for a dedicated development instance. See the [Redis setup notes](server/README.md#redis-for-catalog-reads-and-reservation-expiry) for expiry notifications. |
| Atlas Search | Set `CATALOG_SEARCH_PROVIDER=atlas` and configure `nexora_products_search`, `nexora_categories_search` and `nexora_subcategories_search` on the corresponding collections. Tune `ATLAS_SEARCH_TIMEOUT_MS` only after measuring queries. |
| Elasticsearch | For this provider, configure `ELASTICSEARCH_URL`, authentication, certificates and sync following the [backend search guide](server/README.md#catalog-search-and-autocomplete). With no URL the application can use MongoDB fallback. |

### 4. Configure the web applications

Both [client](client/src/config.ts) and [AdminPanel](AdminPanel/src/config.ts) default to the local API. To override it, put the following line in each application's own `.env.local` file.

```dotenv
VITE_API_URL=http://localhost:8888/api
```

### 5. Start the applications

Run each command in a separate terminal from the repository root. Explicit ports keep the browser origins aligned with CORS and Google OAuth settings.

```bash
npm --prefix server run dev
```

```bash
npm --prefix client run dev -- --port 5173 --strictPort
```

```bash
npm --prefix AdminPanel run dev -- --port 5174 --strictPort
```

Open the [storefront](http://localhost:5173), [admin dashboard](http://localhost:5174) or [API readiness check](http://localhost:8888/api/health). A healthy API confirms MongoDB connectivity. To populate an empty store, create a category, a visible subcategory and a product through the admin dashboard.

## Testing

Run from the repository root after installing dependencies.

```bash
npm --prefix server test
npm --prefix server run test:unit
npm --prefix server run test:integration
npm --prefix server run test:coverage

for app in client AdminPanel; do
  npm --prefix "$app" run lint
  npm --prefix "$app" run typecheck:test
  npm --prefix "$app" run test:ci -- --coverage
  npm --prefix "$app" run build
done
```

| Scope | What the tests establish |
|---|---|
| [Backend units](server/tests/unit) | Search queries, circuit behaviour, cache logic, shutdown and AI tool rules with controlled dependencies |
| [HTTP integration](server/tests/integration) | Supertest requests against Express and temporary MongoDB fixtures, including replica sets for transactions. The first run may download a MongoDB binary. |
| [Checkout](server/tests/integration/checkoutPayments.test.js) | Payment retries, wallet debits, cancellation races, coupon restoration and refund paths. [Razorpay tests](server/tests/integration/razorpaySecurity.test.js) cover provider verification with test doubles. |
| [Storefront](client/src/tests) and [admin](AdminPanel/src/tests) | Jest and React Testing Library exercise user interactions, navigation, state changes and mocked API responses. |
| Optional services | Redis and Elasticsearch suites need disposable services. Follow the [fixture instructions](server/README.md#optional-redis-and-elasticsearch-integration-tests) before enabling them. |

**Live search.** The [Atlas integration suite](server/tests/integration/atlasSearch.test.js) substitutes search results while exercising real MongoDB hydration. The separate [live test](server/tests/live/atlasSearch.test.js) needs a read-only `ATLAS_SEARCH_TEST_URI` and the documented `nexora_search_test` fixture. It is outside the default Jest match. For performance comparisons, measure individual indexes and the combined suggestions API from the same region. Record sample size, concurrency, median, P95, timeouts and fallback counts. Mock timings do not establish live latency.

**Manual regression.** Check mobile and desktop search, variant selection, profile refresh and sign-out. With test accounts and sandbox payments, exercise failed payment → retry → success, COD verification, wallet checkout, cancellation, refund and restored coupon eligibility. Compare the resulting order and sales report. Avoid real charges.

## CI and CD

[CI](.github/workflows/ci.yml) runs on pull requests targeting `master` and pushes to `master`. All three jobs install locked dependencies, run a high-severity npm audit gate, execute Jest with coverage and upload coverage artifacts. The two frontend jobs also lint and build. GitHub reports `master` as protected. Repository settings determine required checks and review rules.

```mermaid
flowchart TD
  PR[Pull request to master] --> CI[Nexora CI]
  Push[Push to master] --> CI
  CI --> Store[Client checks and build]
  CI --> Server[Backend checks]
  CI --> Admin[Admin checks and build]
  Store --> Gate{CI successful?}
  Server --> Gate
  Admin --> Gate
  Gate -->|No| Stop[No deployment]
  Gate -->|Yes| Event{Push to master?}
  Event -->|No| Review[PR checks only]
  Event -->|Yes| CD[Nexora CD checks out tested SHA]
  CD --> Front[Build both frontends with /api]
  Front --> Buckets[Sync S3 and publish index.html]
  Buckets --> CDN[Invalidate CloudFront caches]
  CD --> SSH[Verify SSH host and deployment key]
  SSH --> Check[Check clean EC2 checkout and master tip]
  Check --> Stage[Stage production dependencies]
  Stage --> Restart[Update release and restart PM2]
  Restart --> Ready{Health check passes?}
  Ready -->|Yes| Done[Backend ready]
  Ready -->|No| Undo[Attempt rollback and fail job]
```

[CD](.github/workflows/cd.yml) serializes production runs. The frontend matrix and backend job deploy independently. The [EC2 script](.github/scripts/deploy-backend.sh) checks the tested commit against the current remote tip, stages dependencies with `npm ci --omit=dev`, and checks readiness with bounded retries. A failed switchover triggers an attempt to restore the previous checkout and dependencies. Successful rollback still reports a failed deployment.

## Production infrastructure

| Component | Responsibility |
|---|---|
| S3 and CloudFront | Separate static builds for the storefront and dashboard. Both use same-origin `/api` routing and invalidate cached assets after deployment. |
| DNS, HTTPS and Nginx | The DuckDNS hostname exposes the HTTPS API. The backend and both CloudFront health routes return the same readiness response through Nginx. Proxy and distribution rules are managed outside this repository. |
| EC2 and PM2 | Run the Node.js backend, including HTTP, Socket.IO and background jobs. PM2 handles process restarts during release and rollback. |
| MongoDB Atlas and Redis | MongoDB holds authoritative commerce records. When configured, Redis accelerates catalogue reads and signals reservation expiry. MongoDB cleanup still runs independently. |
| Cloudinary | [Media configuration](server/config/cloudinary.js) for catalogue uploads. S3 deployment of the web applications does not migrate these images. |
| GitHub Actions | Build, test and deliver the tested revision using deployment secrets and verified SSH host identity. |

## Screenshots

No application screenshots are currently tracked. Explore the [live storefront](https://d19b6qrla4oi9d.cloudfront.net) for the responsive shopping experience.

## Engineering highlights

- **Freshness at the point of use.** Search can lag behind a catalogue edit. Rechecking visibility and variant identity against MongoDB prevents stale suggestions from surfacing hidden items.
- **Payment recovery.** A browser failure alone cannot unlock another payment method. The server checks the provider attempt before permitting a switch, reducing the risk of two successful payments for one order.
- **Promotion visibility and eligibility.** [CouponService](server/services/CouponService.js) uses global availability for discovery and checks personal limits separately at checkout. Redemption records allow cancellation to release usage once.
- **Operational visibility.** Structured Winston logging, readiness checks and graceful shutdown help distinguish provider failures from application failures during deployment.

## Future improvements

- Version the Atlas index definitions alongside the query builder and automate isolated tests for indexing delays after catalogue writes.
- Add repeatable regional search benchmarks that report fallback frequency alongside latency.
- Capture desktop and mobile screenshots with synthetic customer data and document the externally managed proxy configuration.

## Author

**Abhijith Prakash**

Software Engineer · [GitHub](https://github.com/Abhijth-prakash)

## License

The [backend package](server/package.json) declares ISC. No repository-wide license file is present. The backend package declaration does not establish licensing terms for the entire project.
