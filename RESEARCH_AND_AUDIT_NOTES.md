# Prob8 — Exhaustive Codebase Audit, Architecture Research & Best Practices Notes

> **Status:** Reference & Engineering Specification Ledger  
> **Scope:** Synthesizes all user requirements, full codebase audit findings, 50-state free probate data ingestion architecture, Karpathy Second Brain / Obsidian plugin stack, 2026–2027 PropTech UI/UX trends, federal/50-state legal compliance, source-code protection, and non-Stripe Merchant of Record billing.

---

## 1. Synthesized Master Requirements Checklist (From User Specifications)

1. **Pure Probate Estates Only (Sheriff/Auction Purged):** Remove all fabricated properties, fake contacts (`555-`), fake Sheriff auction cards/tabs/timers/bidder portals, and auction toggles. Focus strictly on real **Probate Estate** parcels nationwide.
2. **Free Nationwide County Ingestion (Zero Ongoing Paid Data Fees):**
   - Pull probate data nationwide on a staggered **twice-daily schedule split by US time zone** (`ET`, `CT`, `MT`, `PT`).
   - **Zero-Cost Workaround for Fee-Charging State Portals (AL, NE, MS, UT):** Never pay per-search or state subscription fees. Combine mandatory free statutory public-notice/creditor portals (`notice.utah.gov`, `UtahLegals.com`, `NebPublicNotices.com`, `AlabamaPublicNotices.com`, `MississippiPublicNotices.com`), free county-level registers (e.g., Baldwin `iQuery`, Mobile `Landmark WEB`, Coffee `Ingenuity`), and county Tax Assessor / Recorder parcel GIS cross-matching.
   - **Scalable 50-State Adapter Tiers:**
     1. *Statewide Free Portals (~27 states)*: e.g., OK (`OSCN` all 77 counties), WI (`WCCA`), IN (`MyCase`), MO (`Case.net`), PA (`UJS`), MD (`Case Search`), NY (`WebSurrogate`), AK (`CourtView`).
     2. *Major County CMS Families*: Shared adapters for `Tyler Odyssey`, `Pioneer Benchmark`, `Catalis / Civitek`, `Equivant / CourtView` covering hundreds of hybrid/county-by-county jurisdictions (CA, TX, FL, OH, IL, GA, WA, NC).
     3. *Public Notices + County Assessor Parcel Resolver*: Matches estate decedent/case data against county parcel GIS/tax rolls to extract street address, APN, beds/baths/sqft, tax delinquency, and ownership.
3. **Programmatic Ingestion + Cost-Zero OCR First + Minimal AI Fallback:**
   - Programmatically fetch search indexes, open individual case docket pages, fetch uploaded PDF links, and compute `SHA-256` hashes on Clerk Court Minutes + Document lists so unchanged cases are skipped at $0 cost.
   - Extract text from digital PDFs natively (`pdf-parse` / `IBM Docling`) and scanned images using free local OCR (`Docling + Tesseract/PaddleOCR`) + deterministic regex/NER rules first. Invoke a small backend model (`Qwen2.5-VL-3B` / `Llama-3.2`) *only* when PDF layout/handwriting cannot be resolved deterministically.
4. **Autonomous Backend "Second Brain" (Obsidian LLM-Wiki + Open-Source Plugins):**
   - 100% autonomous backend architecture (zero downloads by end users), synced directly with one unified **PostgreSQL (Supabase)** database so nothing lives in ephemeral RAM or fragile `localStorage`.
   - **Two Clean Vaults Inside One Brain System:**
     - **`/vault-system/` (Probate Data Vault):** Organized `Timezone → State → County → Property Note`. Each note holds immutable `/raw` docket HTML + PDFs + saved images/screenshots, YAML frontmatter, auto-tags/labels, chronological Court Minutes/Change History, exact **Per-Property Court Case Docket URL**, and **County Front-Door Search URL** provenance.
     - **`/vault-users/` (Accounts & CRM Vault):** Master User root branching per user (profile, home state compliance profile, Buy-Boxes, Pipeline deals, outreach logs, affiliate stats, billing/support tickets).
   - **Open-Source Obsidian/GitHub Stack to Clone/Integrate:** `Crawl4AI` + `Playwright` (web/docket capture & browser automation), `IBM Docling` (PDF layout/OCR), `Turndown` (HTML-to-Markdown), `Obsidian Dataview` query engine patterns (YAML frontmatter indexing), `Karpathy LLM-Wiki` lint/index compiler (`vault_lint`), `Tag Wrangler` taxonomy schema, and `Graphify` / `react-force-graph-2d` (Admin-only Vault Sitemap Explorer).
5. **Discover Page UX & Home-State Optimization:**
   - Keep Discover strictly clean: search bar, filters, interactive map, and concise property cards. **No** CSV importer buttons, **no** stray County Portal cards, **no** Dossier clutter or useless "other estates under same attorney" links.
   - Save **Home State** on onboarding/settings and auto-zoom Discover to the user's **Home State** on load (instead of zoomed-out entire US).
   - **Exact Map-to-List Sync:** Every zoom level displays matching search results in the list AND matching pins on the map (no opaque clustering mismatch). Paginated `Load More` batches for large searches.
6. **Dedicated Property Page / Full Dossier & Property Change History:**
   - Clicking a property opens its dedicated full Property View (Assessor data, Zillow/Redfin/AVM/Comps, Multi-Strategy Underwriting, Legal/TCPA contact windows, LOI/Contract Generator, People CRM links, Official County Probate Clerk & Tax Assessor links, Original Docket PDFs + Saved Docket Snapshot Viewer, and a **scrollable Property Change History timeline**).
7. **Real-Time Pipeline Updates & TopBar Notification Bell:**
   - Whenever a twice-daily sync detects changes on a user's saved/pipeline parcel (new court minute, uploaded PDF, estate value update, `no_longer_available` / sold purge, or `reentered_probate`), update in real time AND trigger:
     - TopBar **Notification Bell with unread red badge**.
     - **Dropdown Notification List** describing the exact change + 1-click navigation straight to that property with the change highlighted.
     - **Admin Mass Push & In-App Broadcast** delivery into the same notification bell + Web Push.
8. **Authentication, Source Protection & Database Reality:**
   - Real **Google OAuth** login (no demo email fallback) + Email/Password + MFA/2FA + Session management.
   - **Unified Supabase PostgreSQL** persistence for every operational table (users, properties, minutes, documents, brain nodes, pipeline deals, buy-boxes, people, engagements, promos, affiliates, payouts, ledger, support tickets, audit logs, compliance rules).
   - **App Source Protection:** Keep all scraping, Second Brain files, legal clause generation, underwriting engines, skip-trace matching, RBAC checks, and AI prompts strictly server-side behind authenticated APIs (never bundled to the browser), disable production source maps (`sourcemap: false`), obfuscate/mangle client bundles, and enforce strict CSP/anti-framing headers. (Public SaaS marketing site source remains standard if/when rebuilt separately.)
9. **Complete User Settings, Affiliate Portal & Admin Command Center:**
   - **User Settings:** Profile & **Home State** editor, 2FA/MFA, password & active sessions, default underwriting percentages, company logo for LOIs, 50-state privacy controls (JSON/CSV Data Export, Account Deletion, Opt-Out), AI engine selector, per-user Email/SMTP, Push toggle, notification preferences (probate-only, zero auction toggles).
   - **Affiliate Portal:** Registration, state-localized contract, W-9/W-8BEN, PayPal/ACH payout setup, copyable `?ref=CODE` link, click/signup/conversion metrics, payout history — **plus** missing features: marketing swipe/banner/QR asset kit, `Click → Signup → Trial → Paid` conversion funnel log, IRS $600 1099-NEC meter, and payout support link.
   - **Admin Dashboard:** Real telemetry (remove fabricated `dailySearches` formula!), live error/crash logs, crawler/scheduler/Second Brain Vault monitor & graph inspector, mass push/announcement broadcaster, 50-state compliance & opt-out manager, immutable server audit log, user/RBAC management, promo builder, full affiliate & staged payout manager, support/refund desk, **and a Guided Payment / Merchant of Record Switcher**.
10. **Non-Stripe Payment Solution (Merchant of Record):**
    - Exclude Stripe permanently.
    - **Recommended Long-Term MoRs:** **Polar (`polar.sh`)** (5% → 3.4% volume-tiered MoR, full global VAT/sales tax/chargeback liability coverage, clean REST + webhooks) or **Creem (`creem.io`)** (flat 3.9% + $0.40 MoR). Alternatives also supported: **Paddle**, **FastSpring**, **Dodo Payments**.
    - **Immediate Operational Starter:** **PayPal Business / PayPal Commerce** wired cleanly for day-1 processing, paired with an Admin Dashboard **Guided Payment Solution Switcher** that provides exact setup instructions, webhook URL copy buttons, and credential tests for whichever MoR you select.

---

## 2. Brutally Honest Current Codebase Audit (Verified Gaps)

| Area | Current State in Repo | Critical Production Gap |
| :--- | :--- | :--- |
| **Database & Persistence** | `server.ts` stores imported properties & sync logs in RAM; `dataService.ts` falls back to browser `localStorage`; `.prob8-support-tickets.json` on disk. | Server restarts wipe properties/sync history; users/promos/affiliates aren't stored in real Postgres unless Supabase env vars are configured and all routes read/write Postgres directly. |
| **Sheriff/Auction Remnants** | Present in `PropertyCard.tsx` (lines 94-101), `NationalSearchMap.tsx`, `PropertyDossierModal.tsx`, `SettingsView.tsx`, `src/App.tsx` (`/api/auctions/bid`, `auctionFilterOnly`), `src/types.ts`. | User requested 100% removal for pure Probate Estates. |
| **Data Ingestion Engine** | Only timezone schedule constants (`courthouseSync.ts`) and `/api/county-sync` counter shell exist. | No real Playwright/Crawl4AI county portal adapters, no SHA-256 docket minute/PDF diffing, no public-notice + county assessor fallback for paid states, no Docling/OCR pipeline. |
| **Second Brain / Vault** | Does not exist in backend or migrations. | Need `/vault-system` & `/vault-users` schemas, raw docket/image storage, Markdown + YAML frontmatter sync, Obsidian-compatible plugins/linters, and Admin Vault Graph inspector. |
| **Auth & Google Login** | `AuthGateModal.tsx` falls back to `google.investor@prob8.app` demo user when Supabase isn't configured. | Real Google OAuth, MFA/2FA, encrypted session rotation, and `POST /api/county-sync` + `DELETE /api/probate/import` server-side `isVerifiedFounderAdmin` guards are missing. |
| **Discover & Notifications** | Map defaults to zoomed-out full US; `TopBar.tsx` has zero notification bell/dropdown; property cards have no change-history badge. | Need user Home State auto-zoom, real-time TopBar notification bell + red unread dot + click-to-highlight property, and scrollable Change History inside Property Dossier. |
| **User Settings** | Missing profile/Home State editor, 2FA/sessions, default underwriting inputs, LOI logo upload, GDPR/CCPA data export & account deletion. | Still shows legacy Auction notification toggle. |
| **Affiliate Portal** | Has signup, agreement, referral link, basic KPIs, payout history. | Missing promo banner/QR/email swipe kit, conversion funnel log, 1099-NEC $600 threshold tracker, mobile responsiveness tweaks on agreement box. |
| **Admin Dashboard** | `dailySearches` uses fake math (`380 + users*14`); missing error logs, mass broadcast push, crawler/Brain monitor, immutable audit logs, 50-state compliance toggles, guided MoR instructions. | Security routes & admin observability incomplete. |
| **50-State Compliance** | Static `LegalDisclosuresView.tsx` + static Dossier guidance text. | Missing dynamic state-by-state enforcement at user signup + outreach time (DNC scrub flag, FL/OK/WA/PA mini-TCPA curfews/call caps/Sunday blocks, SMS `STOP` global suppression, CA/TX/CO/CT/VA opt-out/deletion queue, state-specific contract rescission clauses). |

---

## 3. 2026–2027 PropTech UI/UX & Mobile-First Best Practices Research Summary

1. **Unified "Zero-Tab-Sprawl" Split Workspace (PropStream / BatchLeads / DealMachine Standard):** Keep Discover split-screen (search/filters + synchronized list + live map) on desktop, and clean list/map toggle with large thumb-friendly touch targets (`44px+`) on mobile. Zero sideways scroll clipping or tiny buried actions.
2. **Speed-to-Lead Actionable Notifications:** High-performing PropTech apps pair instant Web Push with an in-app **Notification Bell Tray** showing *exactly what changed* (`+1 New Court Minute`, `Order Confirming Sale Filed`, `Admin Alert`) with 1-click jump straight to the property and visual highlight of the diff.
3. **Inline Slide/Full Property Workspace with Progressive Disclosure:** Keep list cards focused on fast qualification (thumbnail, address, county, case #, urgency, equity/value, quick Save/Open). Keep deep intelligence—**Court Minutes Timeline**, **Original PDF/Webpage Archive**, **Change History**, **Underwriting**, **Outreach**, and **County Clerk Links**—cleanly tabbed inside the dedicated Property View.
4. **Mobile-First Field Continuity:** Driving-for-Dollars (`FieldRouteView`) needs instant GPS lock, single-tap condition tagging, offline IndexedDB queuing when cell service drops, and automatic sync when back online.
5. **Responsive Density & Theme Polish:** Preserve Prob8's crisp **Pure White / Midnight Navy / Mint-Emerald** palette, tabular monospace figures (`tabular-nums`) for all financial/parcel stats, skeleton loaders during viewport fetches, and strict zero-overlap sticky headers on 360px–430px mobile viewports.

---

## 4. US Federal & All-50-State Legal Compliance Matrix Highlights

- **Comprehensive State Data Privacy (~20+ States: CA CCPA/CPRA, TX TDPSA, CO CPA, CT CTDPA, VA VCDPA, FL, IN, KY, TN, etc.):** Users & property owners must have automated **Access/Export**, **Correction**, **Deletion**, and **Do Not Sell/Share** workflows localized to their state, logged in an auditable compliance table.
- **Federal TCPA + State Mini-TCPAs (FL, OK, WA, MD, CT, PA, TX):**
  - National & State DNC scrubbing check before automated/outbound calls or SMS.
  - Strict local time-zone calling windows (8 AM–9 PM federal baseline, tightened state curfews + **Pennsylvania Sunday ban** + **24-hour call frequency caps** in FL/OK).
  - Global opt-out/revocation tracking (`STOP` / verbal DNC) suppressing all channels within 10 business days (instant enforcement in Prob8).
- **Probate Solicitation & Distressed Equity Purchase Statutes:**
  - Bereavement caution flags on filings `< 14 days` old + clear principal-investor disclosure (not estate counsel/court representative).
  - Dynamic **State Statutory Rescission / Cancellation Notices** (3–5+ days depending on state) and **Wholesale/Novation Assignment Disclosures** injected into LOIs & Purchase Contracts automatically by property state.
  - **FinCEN Residential Real Estate Rule** checklist flag on non-financed LLC/trust cash closings.

---

## 5. Additional Missing Common-Sense Features Identified Across Top PropTech Apps

- **Bulk Actions & CSV Export on Pipeline / Saved Lists:** Multi-select pipeline deals to change stages, tag, or export clean campaign sheets.
- **Duplicate Case / Parcel Deduplication Engine:** Prevents the same estate with multiple hearings or multiple heirs from spawning duplicate property cards.
- **Global Quick-Search (`Cmd+K` / `Ctrl+K`):** Jump instantly from anywhere in the app to any property address, case number, executor name, or page.
- **In-App Saved Search Criteria Alerts:** Instant banner when a user modifies filters offering 1-click "Save as Buy-Box Alert".
- **Undo / Soft-Delete Trash Bin (30-Day Recovery):** Protects users from accidentally deleting pipeline deals, contacts, or portfolio assets.
- **Guided Onboarding Checklist for New Signups:** 3-step setup (Pick Home State → Set 1st Buy-Box → Connect Email/Push Alerts) so new investors immediately see value in their market.
