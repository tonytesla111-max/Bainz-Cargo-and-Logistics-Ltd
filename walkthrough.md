# Bainz Cargo & Logistics Ltd — Production Audit & Readiness Walkthrough

## Platform Overview

Bainz Cargo & Logistics Ltd operates as a full-stack multimodal freight forwarding platform built on React 19, Vite, Tailwind CSS v4, Express, Socket.io, and SQLite (`better-sqlite3`), with real Google Maps corridor visualization (`@vis.gl/react-google-maps`) and Leaflet fallback. The application serves eight distinct operational and external partner roles: Super Administrator, Management, Operations Staff, Finance Staff, Clearing Agent, Transporter Admin, Driver, and Customer, plus an unauthenticated public cargo tracking page (`/track`).

---

# Security Summary

**Reviewed Files**: 36
**Issues Resolved**: 11

### Issues Resolved

| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Preview Workspace Isolation | `server/config.ts` | 68 | Preview workspace switching defaulted to enabled outside production even when explicitly disabled via `ALLOW_DEMO_WORKSPACES=false`. | High | Fixed | Evaluated explicit `ALLOW_DEMO_WORKSPACES` configuration strictly before falling back to non-production defaults. |
| Production Admin Bootstrap | `server/db.ts` & `server/routes/auth.ts` | 848 & 96 | A preview workspace row seeded on initialization prevented first-run Super Administrator setup detection on clean production databases. | High | Fixed | Restricted preview persona seeding to preview mode and counted password-initialized accounts for first-run setup detection. |
| Token Storage | `src/lib/api.ts` | 1 | Session bearer tokens were persisted in browser storage, exposing active credentials to client script inspection. | High | Fixed | Moved active session tokens exclusively into JavaScript memory and relied on HttpOnly, SameSite, Partitioned cookies (`bcl_token`) for reload continuity. |
| Socket Authentication & CORS | `server.ts` | 42 | Real-time Socket.io handshakes relied on permissive wildcard origins and client tokens alone. | High | Fixed | Scoped Socket.io CORS to `ALLOWED_ORIGIN` in production and authenticated connections via `bcl_token` HttpOnly cookie alongside session `tokenVersion` verification. |
| Multi-Leg Role Field Scoping | `server/routes/shipments.ts` | 762 | Transporter admins updating transport legs needed explicit field whitelisting and cross-company fleet verification. | High | Fixed | Enforced per-role field whitelists and server-side ownership checks confirming vehicles and drivers belong to the assigned transporter. |
| Digital Signature & Upload Guardrails | `server/routes/shipments.ts` | 1146 | Delivery signature strings lacked image MIME-type format validation, and file upload size/JSON syntax errors fell through to generic 500 responses. | Medium | Fixed | Enforced `data:image/(png\|jpeg\|webp);base64,...` signature validation and structured `413` / `400` upload and JSON parser responses. |
| Ledger Bounds & Currency Consistency | `server/routes/finance.ts` | 165 | Customer credit notes and invoice/supplier settlements needed strict server-side balance caps and currency matching. | High | Fixed | Added server-side overpayment caps, credit-note balance validation, currency parity checks, and approval gating before supplier payout. |
| Atomic Customs Cost Sync | `server/routes/customs.ts` | 274 | Customs clearance updates and synchronized `shipment_expenses` records could diverge if interrupted mid-request. | Medium | Fixed | Wrapped customs case updates and duty/clearing fee expense synchronization inside atomic `db.transaction` blocks. |
| Foreign-Key & Existence Checks | `server/routes/network.ts` & `server/routes/settings.ts` | 279 & 176 | Several secondary lookup/update endpoints omitted explicit parent record checks or left orphaned upload files when parent records were missing. | Medium | Fixed | Added `404`/`422` existence validation across customers, transporters, routes, vehicles, drivers, invoices, and support tickets, cleaning up orphaned uploads immediately. |
| CSV Formula Neutralization | `src/lib/format.ts` | 91 | Exported spreadsheet cells beginning with formula characters (`=`, `+`, `-`, `@`) could execute expressions when opened in Excel/Sheets. | Medium | Fixed | Prefixed spreadsheet formula-triggering cell values safely inside `downloadCsv`. |
| Build-Time Transitive Dependencies | `package.json` (`bun audit`) | — | Two moderate build-time advisories were reported inside `vite-plugin-pwa > workbox-build > glob/minimatch` (`bun audit`). | Low | Needs Follow-Up | Build-only tooling outside the Express runtime; monitor upstream `vite-plugin-pwa` / `workbox-build` releases when major upgrades land. |

### Safeguards Verified

| Area | File | How It's Protected |
|---|---|---|
| Secrets & Key Boundaries | `server/config.ts` & `server.ts` | Enforces mandatory random 32+ char `JWT_SECRET` on production startup, blocks placeholder secrets, and serves public browser Maps config via `/api/public/maps-config` without private keys in `VITE_*` variables. |
| Password Hashing & Brute-Force Protection | `server/utils/security.ts` & `server/routes/auth.ts` | Hashes all user credentials with `bcryptjs` (12 rounds), requires 10+ character mixed-case/number/symbol passwords, enforces 15-minute lockout after 5 failed logins, and revokes old JWTs via `tokenVersion`. |
| Parameterized Database Queries | `server/**/*.ts` | All SQLite statements use bound placeholders (`?`) via `better-sqlite3`, eliminating dynamic SQL string interpolation. |
| Role & Tenant Isolation | `server/middleware/auth.ts` | Enforces 8-role RBAC (`authorize`) and row-level isolation (`canUserAccessShipment`, `canUserAccessLeg`) across Customer, Transporter, Driver, Clearing Agent, and internal roles. |
| File Upload Verification & Path Confinement | `server/utils/security.ts` & `server/routes/settings.ts` | Verifies file magic bytes (JPEG, PNG, WebP, PDF) before persistence, blocks SVG/HTML active uploads, serves files with `X-Content-Type-Options: nosniff`, and resolves paths safely via `path.basename` and directory containment checks. |
| Public Tracking Redaction | `server/routes/shipments.ts` | `/api/public/track/:trackingNumber` strips internal record IDs, commercial pricing, consignee phone numbers, and internal tracking/document notes. |

---

## PoC Verification

### 1. Preview Workspace Bypass & First-Run Admin Bootstrap Protection

#### Summary
| Field | Value |
|---|---|
| Issue Type | Environment Mode & Authentication Initialization Boundary |
| Impact | High |
| Affected File | `server/config.ts:68`, `server/db.ts:849`, `server/routes/auth.ts:100` |
| Test Scenario | Boot Express server with `ALLOW_DEMO_WORKSPACES=false` and query `/api/auth/workspaces`, `POST /api/auth/switch-workspace`, `GET /api/auth/status`, and `POST /api/auth/setup` twice. |

#### How It Was Fixed
`server/config.ts` now honors an explicit `ALLOW_DEMO_WORKSPACES=false` override regardless of `NODE_ENV`, `server/db.ts` skips seeding preview workspace rows when preview switching is disabled, and `server/routes/auth.ts` counts password-initialized accounts so initial Super Administrator registration succeeds once and permanently locks afterward.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `GET /api/auth/workspaces` and `POST /api/auth/switch-workspace` arrive in `server/routes/auth.ts` | Requests reach route handler |
| 2 | `if (!config.allowDemoWorkspaces)` evaluates `false` from `server/config.ts:68` | Rejected with `403` |
| 3 | `GET /api/auth/status` returns `needsSetup: true`, allowing one `POST /api/auth/setup`, after which `userCount > 0` triggers `403` on repeat calls | Initialized safely once |

#### Conclusion
**Fix Verified** — Production deployments block preview workspace switching (`403`) and support clean one-time Super Administrator setup without lockouts or hardcoded credentials.

---

### 2. Cross-Tenant Shipment Access & Fleet Ownership Guard

#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Tenant Access & Unverified Partner Dispatch Guard |
| Impact | High |
| Affected File | `server/middleware/auth.ts:104`, `server/routes/shipments.ts:733`, `server/routes/procurement.ts:364` |
| Test Scenario | Customer B requests Customer A's shipment (`/api/shipments/:id`), Transporter 1 attempts to dispatch Transporter 2's vehicle on an awarded assignment/leg, and Operations attempts to invite an unverified transporter to an RFQ. |

#### How It Was Fixed
Row-level ownership checks (`canUserAccessShipment`, `canUserAccessLeg`), verification status gates (`verificationStatus === 'VERIFIED'`), and foreign-key ownership checks confirm every requested resource and dispatched vehicle/driver strictly belongs to the caller's tenant and assigned partner.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Authenticated requests enter `/api/shipments/:id`, `/api/shipments/:id/legs/:legId`, `/api/procurement/rfqs`, and `/api/procurement/assignments/:id/dispatch` | Authenticated role extracted from verified JWT |
| 2 | Ownership, tenant linkage, and `VERIFIED` checks run on the server against SQLite records | Mismatches rejected (`400` / `403` / `422`) |

#### Conclusion
**Fix Verified** — Cross-customer reads, cross-transporter asset assignments, and unverified transporter RFQs are blocked on the server.

---

### 3. AR Credit-Note, Payment Currency, and Digital Signature Image Validation

#### Summary
| Field | Value |
|---|---|
| Issue Type | Financial Integrity & Payload Validation |
| Impact | High |
| Affected File | `server/routes/finance.ts:165,249,255`, `server/routes/shipments.ts:1146` |
| Test Scenario | Submit an AR credit note larger than remaining balance, submit a USD payment against a UGX invoice, submit an overpayment, settle an unapproved transporter invoice, and post a `data:text/html` signature payload to `/deliver`. |

#### How It Was Fixed
Server-side handlers verify invoice currency parity, cap credit notes and payments strictly at `balanceDue`, require `APPROVED` status before transporter payouts, and validate delivery signatures against PNG/JPEG/WebP data URLs.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Invalid financial and POD requests arrive at `server/routes/finance.ts` and `server/routes/shipments.ts` | Zod parses payload shape |
| 2 | Domain rules verify currency match, balance bounds, approval status, and image MIME regex | Rejected with `422` / `400`; valid payloads committed atomically |

#### Conclusion
**Fix Verified** — Ledger balances cannot be driven negative or across mismatched currencies, unapproved payables cannot be settled, and non-image POD signatures are rejected.

---

## Automated Verification Results

- **API & Security Integration Suite (`npx tsx --test tests/api.test.ts`)**: 9/9 test cases passed in an isolated temporary database/upload environment with `ALLOW_DEMO_WORKSPACES=false`.
- **Production Bundle Build (`npm run build`)**: Client Vite bundle (`dist/`, 41 PWA precache entries) and server bundle (`dist-server/server.mjs`, 270.2 KB) built cleanly.
- **Production Runtime Smoke Test (`NODE_ENV=production ALLOW_DEMO_WORKSPACES=false node dist-server/server.mjs`)**: Verified `GET /api/health` (`200`), `GET /api/auth/workspaces` (`403`), and `GET /api/auth/status` (`200`, `needsSetup: true`).
- **Dependency Audit (`bun audit`)**: 0 critical/high advisories; 2 moderate build-time advisories inside `vite-plugin-pwa > workbox-build > glob/minimatch`.
