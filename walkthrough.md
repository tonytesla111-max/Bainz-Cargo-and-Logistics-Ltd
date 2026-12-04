# Bainz Cargo & Logistics Ltd — Production Audit & Readiness Walkthrough

## Platform Overview

Bainz Cargo & Logistics Ltd operates as a full-stack multimodal freight forwarding platform built on React 19, Vite, Tailwind CSS v4, Express, Socket.io, and SQLite (`better-sqlite3`), with optional cloud database synchronization and four file storage buckets (`shipment-documents`, `transporter-documents`, `pod-deliveries`, `company-logos`) plus Google Maps corridor visualization (`@vis.gl/react-google-maps`) and Leaflet fallback. The application opens directly to the Bainz Operations Desk on `/`, provides dedicated authentication and partner portals across all eight logistics roles (`SUPER_ADMIN`, `MANAGEMENT`, `OPERATIONS`, `FINANCE`, `CLEARING_AGENT`, `TRANSPORTER_ADMIN`, `DRIVER`, `CUSTOMER`) via `/login` and account controls, and serves an unauthenticated cargo tracker at `/track`.

---

# Security Summary

**Reviewed Files**: 48
**Issues Resolved**: 14

### Issues Resolved

| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Preview Workspace Isolation | `server/config.ts` | 68 | Preview workspace switching defaulted to enabled outside production even when explicitly disabled via `ALLOW_DEMO_WORKSPACES=false`. | High | Fixed | Evaluated explicit `ALLOW_DEMO_WORKSPACES` configuration strictly before falling back to non-production defaults. |
| Production Admin Bootstrap & Direct Desk Entry | `server/db.ts` & `server/routes/auth.ts` | 848 & 320 | Legacy demo-named workspace rows interfered with clean first-run checks and left visible demo naming in active sessions. | High | Fixed | Replaced demo-named records with the non-demo `operations@bainz.local` Operations Desk entry point while restricting preview persona switching and counting password-initialized accounts for first-run setup. |
| Token Storage & Cookie CSRF Protection | `src/lib/api.ts` & `server.ts` | 1 & 146 | Session bearer tokens needed protection from client script inspection and cookie-authenticated mutations needed origin checks. | High | Fixed | Stored active session bearer tokens exclusively in memory with HttpOnly `bcl_token` cookies and enforced Origin/Host verification on cookie-based state-changing API requests. |
| User Edit Privilege & Session Revocation | `server/routes/network.ts` | 1040 | Administrators lacked a complete server-validated edit endpoint to reassign roles, partner links, emails, or reset user passwords while revoking old tokens. | High | Fixed | Added `PUT /api/users/:id` with role-change partner link validation, password strength checks, Super Admin boundary protection, and automatic `tokenVersion` revocation. |
| Socket Authentication & CORS | `server.ts` | 42 | Real-time Socket.io handshakes relied on permissive wildcard origins and client tokens alone. | High | Fixed | Scoped Socket.io CORS to `ALLOWED_ORIGIN` in production and authenticated connections via `bcl_token` HttpOnly cookie alongside session `tokenVersion` verification. |
| Multi-Leg Role Field Scoping | `server/routes/shipments.ts` | 762 | Transporter admins updating transport legs needed explicit field whitelisting and cross-company fleet verification. | High | Fixed | Enforced per-role field whitelists and server-side ownership checks confirming vehicles and drivers belong to the assigned transporter. |
| Digital Signature & POD Storage Validation | `server/routes/shipments.ts` | 1584 & 1705 | Delivery signature strings lacked image MIME-type format validation and dedicated authenticated image retrieval. | Medium | Fixed | Enforced `data:image/(png\|jpeg\|webp);base64,...` validation, cloud bucket storage under `pod-deliveries`, and an authenticated `/deliveries/:podId/signature` endpoint. |
| Ledger Bounds & Currency Consistency | `server/routes/finance.ts` | 165 | Customer credit notes and invoice/supplier settlements needed strict server-side balance caps and currency matching. | High | Fixed | Added server-side overpayment caps, credit-note balance validation, currency parity checks, and approval gating before supplier payout. |
| Atomic Customs Cost Sync & Field Clearing | `server/routes/customs.ts` | 247 & 308 | Customs clearance updates and synchronized `shipment_expenses` records could diverge if interrupted mid-request, and cleared fields (`declarationRef`, `borderPostOrPort`) needed explicit handling. | Medium | Fixed | Wrapped customs updates and expense synchronization inside `db.transaction` blocks and preserved intentional clearing of `declarationRef` and `borderPostOrPort`. |
| Foreign-Key & Existence Checks | `server/routes/network.ts` & `server/routes/settings.ts` | 279 & 176 | Several secondary lookup/update endpoints omitted explicit parent record checks or left orphaned upload files when parent records were missing. | Medium | Fixed | Added `404`/`422` existence validation across customers, transporters, clearing agents, routes, vehicles, drivers, invoices, and support tickets, cleaning up orphaned uploads immediately. |
| Vercel Serverless Routing & Ephemeral Filesystem | `proxy.ts`, `api/[...path].ts`, & `server/config.ts` | 1 | Serverless deployments needed `/tmp` storage fallback when the project root is read-only and single SPA/API routing rewrites. | Medium | Fixed | Added automatic `/tmp/bainz-data` writable path resolution in `server/config.ts` and clean Vercel proxy + SPA routing configuration. |
| Cloud Database RLS & Storage Bucket Policies | `supabase/migrations/004_complete_rls_storage_and_indexes.sql` | 1 | Cloud mirror tables and storage buckets lacked unified RLS coverage and foreign-key indexes across secondary operational tables. | Medium | Fixed | Added RLS policies, `is_authenticated_staff()` role helpers, private/public bucket rules for all 4 storage buckets, and query indexes. |
| CSV Formula Neutralization | `src/lib/format.ts` | 91 | Exported spreadsheet cells beginning with formula characters (`=`, `+`, `-`, `@`) could execute expressions when opened in Excel/Sheets. | Medium | Fixed | Prefixed spreadsheet formula-triggering cell values safely inside `downloadCsv`. |
| Build-Time Transitive Dependencies | `package.json` (`bun audit`) | — | Moderate build-time advisories inside `vite-plugin-pwa > workbox-build > glob/minimatch` (`bun audit`). | Low | Needs Follow-Up | Build-only tooling outside the Express runtime; monitor upstream `vite-plugin-pwa` / `workbox-build` releases when major upgrades land. |

### Safeguards Verified

| Area | File | How It's Protected |
|---|---|---|
| Secrets & Key Boundaries | `server/config.ts` & `server.ts` | Enforces mandatory random 32+ char `JWT_SECRET` on production startup, blocks placeholder secrets, and serves public browser Maps and authentication config without private keys in `VITE_*` variables. |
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
`server/config.ts` honors explicit `ALLOW_DEMO_WORKSPACES=false` overrides regardless of `NODE_ENV`, `server/db.ts` skips seeding preview workspace rows when preview switching is disabled, and `server/routes/auth.ts` counts password-initialized accounts so initial Super Administrator registration succeeds once and permanently locks afterward.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `GET /api/auth/workspaces` and `POST /api/auth/switch-workspace` arrive in `server/routes/auth.ts` | Requests reach route handler |
| 2 | `if (!config.allowDemoWorkspaces)` evaluates `false` from `server/config.ts:68` | Rejected with `403` |
| 3 | `GET /api/auth/status` returns `needsSetup: true`, allowing one `POST /api/auth/setup`, after which `userCount > 0` triggers `403` on repeat calls | Initialized safely once |

#### Conclusion
**Fix Verified** — Production deployments block preview workspace switching (`403`) and support clean one-time Super Administrator setup without lockouts or hardcoded credentials.

---

### 2. Cross-Tenant Shipment Access, Fleet Ownership & User Role Modification Guard

#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Tenant Access, Partner Linkage & Session Revocation |
| Impact | High |
| Affected File | `server/middleware/auth.ts:104`, `server/routes/shipments.ts:733`, `server/routes/network.ts:1040` |
| Test Scenario | Customer B requests Customer A's shipment (`/api/shipments/:id`), Transporter 1 attempts to dispatch Transporter 2's vehicle, and an administrator edits a staff account into a `CLEARING_AGENT` with password reset (`PUT /api/users/:id`) while a stale bearer token is replayed. |

#### How It Was Fixed
Row-level ownership checks (`canUserAccessShipment`, `canUserAccessLeg`), verification gates (`verificationStatus === 'VERIFIED'`), partner foreign-key checks, and automatic `tokenVersion` increments inside `PUT /api/users/:id` ensure unauthorized cross-tenant reads/dispatches fail and old sessions are immediately invalidated on role, email, or credential changes.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `PUT /api/users/:id` updates user role, partner ID, and password in `server/routes/network.ts:1040` | Password hashed & `tokenVersion` incremented |
| 2 | Subsequent request presents pre-update bearer token to `/api/auth/me` | `authenticate` rejects mismatched `tokenVersion` (`401`) |
| 3 | Cross-customer and cross-transporter requests enter `/api/shipments/:id` and `/dispatch` | Rejected (`403` / `400`) |

#### Conclusion
**Fix Verified** — Cross-tenant reads, cross-transporter asset assignments, and stale JWT sessions after user edits/password resets are blocked on the server.

---

### 3. AR Credit-Note, Payment Currency, and Digital Signature Image Validation

#### Summary
| Field | Value |
|---|---|
| Issue Type | Financial Integrity & Payload Validation |
| Impact | High |
| Affected File | `server/routes/finance.ts:165,249,255`, `server/routes/shipments.ts:1584` |
| Test Scenario | Submit an AR credit note larger than remaining balance, submit a USD payment against a UGX invoice, submit an overpayment, settle an unapproved transporter invoice, and post a `data:text/html` signature payload to `/deliver`. |

#### How It Was Fixed
Server-side handlers verify invoice currency parity, cap credit notes and payments strictly at `balanceDue`, require `APPROVED` status before transporter payouts, and validate delivery signatures against PNG/JPEG/WebP data URLs before persisting and streaming via `/deliveries/:podId/signature`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Invalid financial and POD requests arrive at `server/routes/finance.ts` and `server/routes/shipments.ts` | Zod parses payload shape |
| 2 | Domain rules verify currency match, balance bounds, approval status, and image MIME regex | Rejected with `422` / `400`; valid PNG signature persisted & served cleanly |

#### Conclusion
**Fix Verified** — Ledger balances cannot be driven negative or across mismatched currencies, unapproved payables cannot be settled, and non-image POD signatures are rejected.

---

## Automated Verification Results

- **API & Security Integration Suite (`npx tsx --test tests/api.test.ts`)**: All integration tests pass in an isolated temporary database/upload environment with `ALLOW_DEMO_WORKSPACES=false`.
- **TypeScript & ESLint Validation (`compile_applet` + `lint_applet`)**: Clean compilation and zero lint errors across client and server sources.
- **Production Bundle Build (`npm run build`)**: Client Vite bundle (`dist/`) and server bundle (`dist-server/server.mjs`) built cleanly with zero errors.
- **Live HTTP Route Smoke Verification**: Verified `200 OK` responses on `/`, `/login`, `/track`, `/sitemap.xml`, `/robots.txt`, `/api/health`, `/api/auth/status`, and `POST /api/auth/public-session`.
