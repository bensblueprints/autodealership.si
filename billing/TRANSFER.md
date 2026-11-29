# Bounded billing backend transfer

`account-readonly.mjs` ports authoritative `server.py` lines253–267 (`GET /billing/account`) to a Netlify Node function. All other billing endpoints remain disabled. No source Python module is imported: it executes startup DDL, creates a local data directory and its ordinary transaction performs an annual-cycle UPDATE even for GET.

## Preserved behavior
- SHA256 lookup of `dealer_billing` session cookie, session expiry check and dealer-scoped notices/receipts.
- Exact public response fields/plan included-minute values; PostgreSQL bigint strings converted only when safely representable.
- Annual cycle rollover reflected using a SELECT in the response, never by changing restored records.
- No customer-controlled dealer/site/database selector. Billing is apex-only; tenant storefront hosts and forwarded-host spoofing rejected.

## Intentional transfer restrictions
- Checkout availability always false, even for configured merchants. No payment/email/VIN/provider calls, session writes, signup/login/webhooks/refills or workers.
- Missing/invalid cookies produce the source-compatible signed-out response without a DB connection. A valid-format cookie requires actual DB verification; absent target configuration returns503, never fabricated account data.
- Target DSN must be Neon PostgreSQL with `sslmode=verify-full`; central owner supplies a separate SELECT-only role via protected configuration. Reads run `REPEATABLE READ READ ONLY`, statement timeout4seconds, poolmax2. No startup migrations or source fallback.
- Use only immutable DEPLOY_URL or explicit protected `BILLING_TRANSFER_ALLOWED_HOSTS`; never trust forwarded headers. No real source cookies/customer sessions should be used for preview testing.

## Central owner handoff request
For initial secure probe, provision/deliver a restricted SELECT-only billing role on the restored target, default_transaction_read_only enabled, TLS verified. Set `BILLING_TRANSFER_READONLY_DATABASE_URL` securely and `BILLING_TRANSFER_READONLY_ENABLED=true` only after validating target identity and permissions. Do not put values in Git/reports. Application owner has not requested synthetic writes against customer restores.

For authenticated integration tests, request a separate synthetic-only database/schema with source-compatible dealers,sessions,cycles,notices,payments and two fake dealers. Never insert fixture accounts/sessions into customer restores. Eight mock tests cover scoping,hashing,expiry,host denial,disabled writes,read-only cycle calculation,safe numeric conversion and sanitized failure. Real PG privilege/cross-dealer denial tests remain pending.
