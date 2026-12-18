# Prob8 Master Production Roadmap

> **Execution Rule:** Steps execute strictly in order from Step 1 to Step 10. Each step must be 100% built, verified, and free of placeholders/mocks before moving to the next step. Payment processor defaults cleanly to **PayPal Business / Commerce** for immediate operation until final **Polar / Creem** Merchant of Record credentials are entered via the Admin Dashboard switcher.

---

## Phase 1: Schema, Pure-Probate Cleanup & Unified Database Persistence
- [ ] **1.1 Purge All Sheriff Sale & Auction Remnants:** Remove `AuctionData`, auction status/badges, `/api/auctions/bid`, `auctionFilterOnly`, auction tabs in `PropertyDossierModal`, `auctionOverbidCountdown` toggle in `SettingsView`, and update all property/court types strictly to **Probate Estates**.
- [ ] **1.2 Complete Unified PostgreSQL (Supabase) Schema Migration (`004_production_core.sql`):**
  - Core & Probate Ingestion Tables: `properties` (with court case docket URL, county front-door URL, estate type, fiduciary authority, court minute SHA-256 hash, document SHA-256 hash), `court_minutes`, `docket_documents`, `county_portals` (all 3,143 US counties + state portals + adapter type + sync status), `property_change_history` (full diff timeline per parcel).
  - Second Brain & Vault Tables: `brain_vault_nodes` (`system` & `users` vaults, YAML frontmatter, tags, backlinks, raw file paths), `brain_vault_edges`, `brain_raw_artifacts` (archived HTML snapshots, docket PDFs, saved photos/images).
  - Security, Notifications & Compliance Tables: `user_notifications` (real-time pipeline diffs + admin broadcasts), `system_audit_logs` (immutable server log), `system_error_telemetry`, `compliance_state_rules` (all 50 states + DC), `privacy_opt_out_requests` (CCPA/state deletion & DNC suppression registry).
  - User Profile Extensions: `home_state`, `company_name`, `company_logo_url`, `mfa_enabled`, `default_underwriting_assumptions`, `privacy_preferences`, `accepted_state_terms_at`.
- [ ] **1.3 Eliminate Ephemeral RAM & Unbacked `localStorage` Fallbacks:** Wire every `server.ts` endpoint (`/api/probate/*`, `/api/county-sync`, `/api/support/*`, `/api/admin/*`, `/api/affiliates/*`, `/api/checkout/*`, `/api/integrations/*`) to read/write persistently to Supabase PostgreSQL (with IndexedDB reserved strictly for client offline caching of saved pipeline assets).

---

## Phase 2: Authentication, RBAC Security & Source-Code Protection
- [ ] **2.1 Real Google OAuth & Full Account Security:** Wire live Google OAuth sign-in via Supabase Auth (remove the `google.investor@prob8.app` demo fallback), enforce mandatory **Home State** selection during onboarding/signup, add 2FA/MFA TOTP enrollment, active session tracking/revocation, and password reset flows.
- [ ] **2.2 Lock Down Every Backend Route (SOC 2 / ISO 27001 Alignment):** Enforce JWT verification + `isVerifiedFounderAdmin` server guards on all admin and mutation routes (fixing open `POST /api/county-sync` and `DELETE /api/probate/import`), strict tenant RLS checks, input sanitization, and per-route rate limiting.
- [ ] **2.3 Immutable Server Audit Logging:** Automatically record every admin mutation (tier changes, refunds, promo creation, affiliate payouts, broadcast pushes, compliance overrides) and sensitive user actions (login, export, deletion) in `system_audit_logs`.
- [ ] **2.4 App Source-Code Visibility Protection:** Move all proprietary algorithms (county adapters, Second Brain engine, underwriting math, state legal clause templates, skip-trace matching, comp valuation) exclusively server-side behind authenticated APIs; configure Vite production build with `sourcemap: false`, identifier mangling/obfuscation on app bundles, and strict CSP/anti-framing headers.

---

## Phase 3: Free Nationwide 50-State Probate Crawler & Diff Engine
- [ ] **3.1 Build Multi-Tier Free County & State Adapter Framework:**
  - *Statewide Open Portal Adapters:* `OSCN` (all 77 OK counties), `WCCA` (WI), `MyCase` (IN), `Case.net` (MO), `UJS` (PA), `Case Search` (MD), `WebSurrogate` (NY), plus extensible adapter registry.
  - *Major Commercial Clerk CMS Adapters:* Shared Playwright/Crawl4AI adapters for `Tyler Odyssey`, `Pioneer Benchmark`, `Catalis / Civitek`, and `Equivant / CourtView`.
  - *Fee-State Free Workaround Engine (AL, NE, MS, UT):* Scheduled parsers for mandatory public notice portals (`notice.utah.gov`, `UtahLegals.com`, `NebPublicNotices.com`, `AlabamaPublicNotices.com`, `MississippiPublicNotices.com`) + free county register/assessor GIS cross-matching to resolve street addresses, APNs, and property specs at **$0 portal fees**.
- [ ] **3.2 Twice-Daily Timezone-Staggered Worker Queue (`ET` → `CT` → `MT` → `PT`):** Execute automated crawling, store raw docket HTML/screenshots + programmatic PDF downloads into `/raw`, and maintain per-county rate/politeness backoff so no county clerk IP blocks occur.
- [ ] **3.3 Programmatic SHA-256 Change Detection & Deduplication Engine:** Compare current court minutes and uploaded docket PDF lists against stored `SHA-256` hashes to skip unchanged dockets instantly and emit structured change events (*new filing*, *new court minute*, *new PDF*, *appraisal/price change*, *closed/sold → `no_longer_available`*, *reopened → `reentered_probate`*), deduplicating multiple filings for the same APN/parcel.

---

## Phase 4: Cost-Zero OCR First, Minimal AI Fallback & Autonomous Backend Second Brain
- [ ] **4.1 Deterministic PDF & Scanned Document Extractor:** Parse digital court PDFs natively and run free local OCR (`IBM Docling` + `Tesseract/PaddleOCR`) + strict regex/NER rules to extract property street address, legal description/APN, decedent/executor/attorney names, and estate inventory values at $0 inference cost—falling back to a small backend model (`Qwen2.5-VL-3B`) under strict JSON-schema guardrails *only* on unreadable scans.
- [ ] **4.2 Unified Autonomous Backend Second Brain (2 Vaults + Open-Source Obsidian Stack):**
  - *Probate System Vault (`/vault-system/`):* Auto-compile Markdown notes organized `Timezone → State → County → Property Note` with YAML frontmatter, auto-tags, saved property/docket images, raw webpage view references, exact Per-Property Court Docket URL, County Search URL, and Change History log—using open-source **Dataview** query indexing, **Karpathy LLM-Wiki** lint/index scripts (`vault_lint`), and **Turndown** archival.
  - *User CRM Vault (`/vault-users/`):* Root User Index branching cleanly per user to mirror profiles, Buy-Boxes, saved pipelines, outreach history, and compliance states.
- [ ] **4.3 Real-Time Subscriber Diff Push & Client Sync:** Dispatch live changes detected by the Second Brain straight to affected users' `user_notifications` feed, IndexedDB device cache, and Web Push subscriptions.

---

## Phase 5: Discover UX, Home-State Auto-Zoom, Notifications & Dedicated Property View
- [ ] **5.1 Home-State Auto-Zoom & Exact Map-to-List Parity:** Auto-center Discover on the signed-in user's **Home State** on initial load; ensure every search and zoom/pan level renders exact matching pins on the map and exact matching results in the list (with clean `Load More` pagination for large queries and zero stray cards or unsolicited buttons).
- [ ] **5.2 TopBar Notification Bell, Unread Red Dot & Click-to-Highlight:** Add an interactive notification bell with live unread red badge in `TopBar.tsx`, dropdown feed detailing exact property diffs and admin announcements, and 1-click navigation straight to the updated property with changed fields visually highlighted.
- [ ] **5.3 Dedicated Full Property Page / Dossier & Scrollable Change History:** Upgrade property selection into a clean, responsive full Property Workspace featuring: Header + Deal Quick-Actions, **Scrollable Property Change History** log, **Court Minutes Timeline & Original Docket PDF/Webpage Archive Viewer**, Official County Probate Clerk & Assessor Links, Assessor/Comps specs, Multi-Strategy Underwriter, People CRM Links, Legal/TCPA Contact Windows, and State-Localized LOI/Contract Generator.
- [ ] **5.4 PropTech Productivity & Mobile-First Polish:** Add global `Cmd+K`/`Ctrl+K` quick-jump search, 30-day soft-delete Trash recovery for Pipeline/People, bulk pipeline actions + CSV export, 3-step new-user onboarding checklist, skeleton loaders, and `44px+` thumb-friendly mobile responsiveness across every view.

---

## Phase 6: All-50-State Dynamic Compliance & Outreach Guardrails
- [ ] **6.1 Dynamic 50-State Rules Engine:** Enforce state-specific rules automatically based on *both* the **User's Home State** (account privacy/terms) and each **Property's State**:
  - *State Privacy (20+ States incl. CA, TX, CO, CT, VA):* Self-serve Data Export (JSON/CSV), Account Deletion, and Property/Owner Opt-Out suppression workflow.
  - *TCPA & Mini-TCPAs (FL, OK, WA, MD, CT, PA, TX):* Automatic recipient-timezone curfew guardrails (blocking off-hours/Sunday calls in restricted states like PA, 24h call-frequency warnings in FL/OK), DNC scrub confirmation gate, and instant SMS `STOP`/verbal opt-out suppression across all outreach channels.
  - *Probate & Contract Disclosures:* Auto-inject state-specific equity-purchase rescission/cancellation periods, wholesale/assignment disclosures, bereavement alerts (`<14d`), and FinCEN LLC/trust cash-transfer closing checklists into generated LOIs/Contracts and Property Views.

---

## Phase 7: Complete User Settings & Full-Featured Affiliate Portal
- [ ] **7.1 Complete User Settings (`SettingsView.tsx`):** Add Profile & **Home State** editor, 2FA/MFA setup + active sessions management, default underwriting percentages, company branding/logo upload for LOIs/Contracts, Data Privacy self-serve controls (Export/Delete/Opt-Out), remove auction toggles, and polish mobile layout.
- [ ] **7.2 Complete Affiliate Portal (`AffiliatePortalView.tsx`):** Retain W-9/W-8BEN, state-localized contracts, and PayPal/ACH payout setup; add Promotional Asset Kit (email swipes, ad copy, social banners, scannable QR code generator), `Click → Signup → Trial → Paid` conversion funnel log, IRS **$600 1099-NEC threshold meter**, UTM sub-ID link builder, payout dispute/support link, and responsive agreement reader.

---

## Phase 8: Merchant of Record (Non-Stripe) Payments & Admin Switcher
- [ ] **8.1 Operational PayPal Starter Integration:** Wire clean **PayPal Business / Commerce** checkout + webhook signature verification so paid Pro ($79/mo) & Lifetime ($699) plans and promo codes operate immediately without Stripe.
- [ ] **8.2 Guided Merchant of Record (MoR) Switcher in Admin Dashboard:** Support seamless switching to **Polar (`polar.sh`)**, **Creem (`creem.io`)**, **Paddle**, **FastSpring**, or **Dodo Payments**—complete with live step-by-step setup instructions per selected MoR, one-click Webhook URL copier, credential validation tester, and automated ledger/refund webhook handlers.

---

## Phase 9: Complete Enterprise Admin Command Center (`/admin`)
- [ ] **9.1 Real Telemetry & Error Observability:** Replace fabricated `dailySearches` math with true database search/API counters; add live Server Error Log, Client `ErrorBoundary` crash capture, API latency/DB health monitor, and failure alerts.
- [ ] **9.2 Admin Mass Push & Broadcast Center:** Compose targeted announcements (maintenance windows, feature releases, urgent notices) delivered to All Users, by Subscription Tier, or by State via **TopBar Notification Bell + Web Push**.
- [ ] **9.3 Crawler, Queue & Second Brain Graph Explorer:** Monitor live twice-daily timezone runs across all 50 states, inspect county adapter failures & retry queues, view Vault lint health (`vault_lint`), and visually inspect the backend **Second Brain Knowledge Graph / Vault Sitemap** (`react-force-graph-2d`).
- [ ] **9.4 Complete Operations & Compliance Controls:** User/RBAC management, Promo codes, Affiliate & Staged Payout batch approval, Support/Refund inbox, 50-state compliance/opt-out queue, and filterable/exportable **Immutable Audit Log** viewer.

---

## Phase 10: End-to-End Test Suite, Full Browser Audit & Production Verification
- [ ] **10.1 Automated Unit & Integration Tests (`node:test`):** Expand coverage to every utility, compliance state rule, SHA-256 diff engine, crawler parser, Second Brain linker, auth guard, affiliate commission calculator, and payment webhook verifier.
- [ ] **10.2 Full Build, Lint & Real Browser Verification:** Verify `npm run lint` (`tsc --noEmit`), `npm run build` (`vite build` with zero source maps and obfuscation active), and automated Playwright desktop + mobile (390px) tests covering Sign-In/Google OAuth, Home-State Discover zoom, Notification Bell click-through, full Property Dossier & Change History, Affiliate Portal, User Settings, and Admin Dashboard with **0 console or network errors**.
