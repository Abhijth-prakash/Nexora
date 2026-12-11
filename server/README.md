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
