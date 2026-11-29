# Distinct storefront public-copy transfer

2026-11-29. Live hetzner-2 loopback showroom requests used explicit Host for demo,boyce-auto,mikes-used-cars,southern-ohio-auto-sales.autodealership.si. Each returned a distinct correct title and public HTML. Original captures and generated per-site packages remain outside Git: no private/customer database, inventory export, session or credential is committed.

|Tenant|Original HTML bytes|Original SHA256|Packaged file count|
|---|---:|---|---:|
|demo|17763|5671f9835019b96d09cbcb474f1202bb1f3be6915ce477541a00dfcff639907c|10|
|boyce-auto|7947|49b5dc93f8cea8094c844d741d8063eb7b3fa7d5dfb1353f132e7fbd3775ff75|10|
|mikes-used-cars|7671|923a044e6f939ba49626e6d23f47b53a4bb70748858ef835e1475b88914bc2f3|10|
|southern-ohio-auto-sales|9994|7f36c0a4ec07875178273d104d94746b08dc8370bd33574ede5e11352ecfbe16|13|

Transformations explicitly remove every script, omit generic catalogs, disable external images, add visible captured-copy/not-functional notice and remap the captured public hero image to a non-API local path. Only CSS and directly referenced public same-origin images captured; each response capped5MB. These changes prevent hydration from replacing tenant content with default demo data. They intentionally do not claim interactive parity. No source API forwarding or DB/provider credentials in tenant packages.

The fixed tenant literal and exact hostname allowlist are embedded at package build time; no slug/query/header-derived customer selector exists. Unknown hosts return421; API/login503; missing captured routes404. Four fixture tests cover tenant identity,host spoofing,method denial and404. Actual deployed root/CSS hashes match package manifests; Southern Ohio hero and vehicle image hashes match too. Browser checks untested.

Preview pattern: `https://public-copy--autodealership-si-<tenant>.netlify.app`. Detailed IDs,deployment manifests,source hashes and HTTP checks are held in the local migration application report. These are **public captured-page drafts**, not completed functional tenant/backend transfers.
