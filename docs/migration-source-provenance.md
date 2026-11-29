# Live-source capture, 2026-11-29

Authoritative source: hetzner-2 `/var/www/autodealership-si`, `/opt/apex-showroom/{server,showroom,booking-database}.mjs`, `/opt/autodealership-{billing,onboarding}`. Pre-sync repository commit: `6a82505621b42d7c808f0653ae6c97b97cf6b7f2`.

Protected off-server source archive SHA256 `eea8a8f0f6a1dd37eefd3655635a98e0100c1337ca9a2c46ef955fb2f0c37fb4`; 23,984,117bytes,165files, including protected original source bundle. Archive is not in Git. Reviewed code contains no credential literals matching the migration secret checks; private datasets, runtime env, database contents and local backups excluded.

The live compiled showroom's code tail matches the repository build exactly. Its205embedded packaged assets were decoded to recover the live web tree (49byte-level differences, predominantly newline normalization). Do not confuse compressed ordering/newline differences with source changes. Live Node adapter and Python source copied; unrelated repository files preserved.

No source database/schema, DNS, production env, billing provider or email configuration changed. The separate guarded Netlify transfer adapter does not start the source Node server (which performs startup DDL), does not connect to source databases, and does not configure provider credentials or scheduled jobs. Tenant operations are deliberately unavailable pending isolated restore/integration.
