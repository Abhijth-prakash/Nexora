# Payment transitions

Only payment_pending orders with pending or failed payment may enter checkout actions.
Pending becomes failed only after provider verification for the active attempt.
Retry keeps the provider order and advances the attempt version and failed-payment baseline.
A verified capture or wallet debit moves the order to confirmed/paid. A valid COD code moves
it to confirmed/cod. Switching away from Razorpay requires all attempts to have failed,
including a new failure since the last retry. Expiry cancels an unpaid order.

Existing fulfillment progresses through confirmed, shipped, out_for_delivery and delivered.
COD collection changes cod to paid. Existing cancellation and returns use cancelled,
return_requested and returned. Paid may become partially_refunded or refunded through
those separate workflows. No checkout transition starts from these finalized states.
A later independent capture is a source refund obligation, never a new order confirmation.

## Deployment

* Run MongoDB as a replica set or sharded cluster supporting transactions. Keep clocks synchronized.
* Before enabling writes, check orders for duplicate or empty string values separately in
  `razorpayOrderId` and `razorpay_payment_id`. Resolve conflicting mappings through financial review.
  Verify historical paid Razorpay orders retain their winning payment ID, especially where
  cancellation or returns credited the wallet. Ambiguous prepaid records without a winning ID are held for manual review.
* Create the indexes defined by Order, RazorpayEvent and RazorpayRefund using the deployment's
  normal index migration tooling before enabling traffic. Order uses partial unique indexes for
  each provider ID when it is a string and a scheduling index on reconcileAt. The event and
  refund collections use string _id values for event and payment IDs respectively. Refunds
  also index nextCheck and enforce unique string refundId values. Keep these records durable.
* No bulk rewrite is needed for ordinary pending orders. Existing payment_pending orders
  with provider IDs and missing reconcileAt are picked up automatically. Historical finalized
  orders without a schedule need a separate provider settlement review for missed captures.
* Configure the existing RazorPay_api_key and RazorPay_api_secret for the correct environment.
  Set RAZORPAY_WEBHOOK_SECRET independently in the secret manager on every instance. It is
  required in production. Set RAZORPAY_TIMEOUT_MS (default 5000, range 1–15000) and
  RAZORPAY_RECONCILE_BATCH (default 10, range 1–50) if needed. Ensure the shutdown
  timeout covers an in-flight provider request and its database writes.
* In the matching Razorpay Dashboard mode, configure an active webhook pointing to
  `https://<public-api-host>/api/webhooks/razorpay`. Enter the same webhook secret.
  Enable payment.captured, payment.failed, refund.processed and refund.failed.
  Use a dedicated merchant account or ensure the endpoint receives only relevant events.
  Unknown orders or refunds cause a retryable response. Monitor provider delivery failures.
* Forward the original JSON bytes and X-Razorpay-Signature and X-Razorpay-Event-Id headers.
  Disable proxy body transformations and sensitive request logging. The POST route runs before
  JSON parsing, accepts up to 256 KiB and uses a separate 1200 requests/minute/IP limit.
  Configure trusted proxy addresses correctly. No customer or admin session is needed.
  Plan secret rotations around outstanding retries because only one secret is accepted at a time.

## Processing and operations

HMAC-SHA256 covers the exact request bytes. The server compares equal-length signatures in
constant time. Provider lookups verify the reported payment or refund against the local mapping.
A completed event ID is stored only after the durable business action. Racing deliveries may
perform duplicate reads. MongoDB conditional writes, transactions and unique indexes protect
the business action independently of delivery order. A crash before the receipt write permits replay.

Confirmation consumes the matching, unexpired MongoDB hold in the same transaction as the order,
coupon, cart and any wallet debit. Redis mirrors are removed after commit. Expiration and payment
compete for the same hold. The expiry worker restores stock only if it wins the conditional delete.
A rejected late or extra capture creates a durable full original-source refund obligation.
The original winning payment ID remains associated with the order through normal wallet refunds.

Every minute a non-overlapping job claims up to one configured batch each of payments and
refunds. Two-minute database leases coordinate instances. Pending orders, unresolved provider
attempts and failed payment lookups are rechecked after the lease. Recently finalized orders
are checked hourly for up to seven days from creation. Webhooks continue after that window.
Monitor oldest due times, overdue queued refunds, repeated warnings and review records.
The scheduler stops claiming work on shutdown and waits for the current operation.

Refund requests use the SDK's authenticated HTTP transport to send X-Refund-Idempotency and
a stable receipt. An ambiguous transport failure retries the same amount, receipt and key
after exponential delays of 2–60 minutes. Before resubmission, the worker checks payment refund history for the same receipt and defers unmatched active refunds. Confirmed pending refunds are polled every two minutes.
Only provider status processed closes the obligation. A definitive failed status retains the
failed ID and schedules a new operation after ten minutes. Three definitive failures move
the record to review. Check the provider payment, all refund IDs, settlement records and the
wallet ledger before any manual action. Never issue a second credit on an ambiguous timeout.

## Test mode

Run `npm test -- razorpaySecurity checkoutPayments` from server with the existing Jest
fixtures. The SDK and outbound refund transport are mocked. For staging, use an isolated
replica set, Redis namespace, Razorpay test-mode account and disposable test customer.
Expose the webhook route through a temporary HTTPS test endpoint. Register the four events
and test secret in test mode. Complete a test checkout, close the browser before verification,
and check for one confirmation and one consumed reservation. Replay the event from the
dashboard. Repeat with a test hold past its deadline and verify a single source refund and
no wallet credit. Temporarily disable test delivery to check reconciliation, then re-enable it.
Verify proxy forwarding, shutdown drain, refund failure alerts and stock/cache refresh before rollout.

Provider references include [payment payloads](https://razorpay.com/docs/webhooks/payments/),
[refund payloads](https://razorpay.com/docs/webhooks/refunds/),
[signature verification and delivery order](https://razorpay.com/docs/webhooks/validate-test/)
and [operation-specific idempotency](https://razorpay.com/blog/payment-gateway-webhooks-india).
