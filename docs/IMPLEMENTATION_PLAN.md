# Implementation Plan — Sophia Weddings Admin Dashboard (`wedding-dash`)

Full phased plan to build the serverless multi-tenant Wedding RSVP Admin & Client Dashboard inside:
`C:\Users\tapse\OneDrive\Desktop\Patrick\Sophia Solutions\Weddings-AdminDashboard\wedding-dash`

Companion documents:
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — system context, RBAC, Contact Picker fallbacks, WhatsApp strategy, serverless design
- [`DATABASE.md`](./DATABASE.md) — ER diagram, complete Supabase SQL schema, RLS policies, encryption format
- [`API_SPEC.md`](./API_SPEC.md) — every REST endpoint, request/response format, and remote RSVP site contract

---

## 1. Dependencies to Install

```bash
npm install postgres @supabase/supabase-js @supabase/ssr zod lucide-react sonner clsx tailwind-merge libphonenumber-js papaparse recharts
npm install -D @types/papaparse
```

Optional (for richer UI primitives, matching the RSVP app):
```bash
npm install @radix-ui/react-dialog @radix-ui/react-tabs @radix-ui/react-select @radix-ui/react-dropdown-menu @radix-ui/react-switch
```

---

## 2. Environment Variables (`.env.local` & Vercel)

```env
# Central Admin Supabase DB (Transaction Pooler, port 6543)
ADMIN_DATABASE_URL=postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres

# Supabase Auth (Client + Server)
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ... # Server-only: used to invite client users

# 32-byte hex key for encrypting remote RSVP site ADMIN_TOKENs (openssl rand -hex 32)
ENCRYPTION_KEY=

# Random secret protecting GET /api/cron/health-check
CRON_SECRET=

# Public URL of wedding-dash
NEXT_PUBLIC_APP_URL=http://localhost:3000

# Optional Phase 2: Meta WhatsApp Business Cloud API
WHATSAPP_TOKEN=
WHATSAPP_PHONE_ID=
WHATSAPP_APP_SECRET=
```

---

## 3. Target Folder Structure

```text
wedding-dash/
├── app/
│   ├── (auth)/
│   │   ├── login/page.tsx                 # Email/password + magic link login
│   │   └── auth/callback/route.ts         # Supabase Auth cookie exchange
│   ├── (dashboard)/
│   │   ├── layout.tsx                     # Sidebar / mobile bottom nav + role guard
│   │   ├── page.tsx                       # Redirects superadmin → /admin, client → /sites/[id]
│   │   ├── admin/
│   │   │   ├── page.tsx                   # All connected sites overview + health badges
│   │   │   ├── sites/new/page.tsx         # Connect a new RSVP site wizard
│   │   │   ├── sites/[siteId]/page.tsx    # Site controls: health, RSVP close/extend, client access
│   │   │   └── audit/page.tsx             # Superadmin audit logs
│   │   └── sites/[siteId]/
│   │       ├── page.tsx                   # Client dashboard overview (KPIs + quick actions)
│   │       ├── guests/page.tsx            # Invite list, contact import (Android / VCF / CSV / Manual)
│   │       ├── rsvps/page.tsx             # Accepted / Declined / Pending + manual match + sync
│   │       ├── whatsapp/page.tsx          # Send queue drawer + templates + pending reminders
│   │       ├── calculator/page.tsx        # Estimated vs Actual guest, table & meal cost calculator
│   │       └── settings/page.tsx          # Modular site settings (Phase 3: date, venue, schedule)
│   ├── api/
│   │   ├── me/route.ts
│   │   ├── auth/logout/route.ts
│   │   ├── admin/sites/
│   │   │   ├── route.ts
│   │   │   └── [siteId]/
│   │   │       ├── route.ts
│   │   │       ├── health-check/route.ts
│   │   │       ├── rsvp-window/route.ts
│   │   │       └── members/
│   │   │           ├── route.ts
│   │   │           └── [memberId]/route.ts
│   │   ├── sites/[siteId]/
│   │   │   ├── overview/route.ts
│   │   │   ├── health-history/route.ts
│   │   │   ├── invitations/
│   │   │   │   ├── route.ts
│   │   │   │   ├── bulk/route.ts
│   │   │   │   └── [invitationId]/route.ts
│   │   │   ├── rsvps/
│   │   │   │   ├── route.ts
│   │   │   │   ├── sync/route.ts
│   │   │   │   └── [snapshotId]/match/route.ts
│   │   │   ├── templates/
│   │   │   │   ├── route.ts
│   │   │   │   └── [templateId]/route.ts
│   │   │   ├── whatsapp/
│   │   │   │   ├── prepare/route.ts
│   │   │   │   └── mark-sent/route.ts
│   │   │   ├── budget/route.ts
│   │   │   ├── export/guests/route.ts
│   │   │   └── config/route.ts
│   │   └── cron/
│   │       └── health-check/route.ts
│   ├── globals.css
│   └── layout.tsx
├── components/
│   ├── layout/                            # Sidebar, MobileNav, TopBar, RoleBadge
│   ├── sites/                             # StatusBadge, HealthCheckButton, RsvpWindowDialog, ConnectSiteForm
│   ├── guests/                            # ContactImportDrawer, VcfParser, CsvMapper, InviteTable
│   ├── whatsapp/                          # WhatsAppQueueDrawer, TemplateEditor
│   ├── calculator/                        # BudgetControls, ComparisonCards, TableVisualizer
│   └── ui/                                # Shared Button, Card, Dialog, Input, Select, Badge
├── lib/
│   ├── db.ts                              # Singleton postgres pool (port 6543, prepare: false)
│   ├── supabase/
│   │   ├── client.ts                      # Browser Supabase client
│   │   ├── server.ts                      # Server RSC/API Supabase client
│   │   └── admin.ts                       # Service-role client (user invites only)
│   ├── auth.ts                            # requireUser, requireSuperAdmin, requireSiteAccess
│   ├── crypto.ts                          # AES-256-GCM encrypt/decrypt for remote admin tokens
│   ├── site-connector.ts                  # SSRF-safe server-side HTTP client for RSVP sites
│   ├── phone.ts                           # libphonenumber-js E.164 normalization
│   ├── contacts.ts                        # Contact Picker API wrapper + vCard (.vcf) parser
│   ├── whatsapp.ts                        # Template interpolation + wa.me link builder
│   ├── rsvp-matcher.ts                    # Deterministic invite_code → phone → email matcher
│   ├── calculations.ts                    # Pure guest, table, meal & variance formulas
│   └── utils.ts
└── docs/
    ├── ARCHITECTURE.md
    ├── DATABASE.md
    ├── API_SPEC.md
    └── IMPLEMENTATION_PLAN.md
```

---

## 4. Phased Delivery Roadmap

### Phase 0 — Infrastructure & Foundation (Day 1)
- [ ] Create a **new** Supabase project for `wedding-dash` (separate from individual wedding site DBs).
- [ ] Run the SQL schema & RLS script from [`DATABASE.md`](./DATABASE.md).
- [ ] Enable Email Auth in Supabase; create your first user and promote to `role = 'superadmin'`.
- [ ] Install npm packages and configure `.env.local`.
- [ ] Build core helpers: `lib/db.ts`, `lib/supabase/*`, `lib/auth.ts`, `lib/crypto.ts`, `lib/site-connector.ts`.
- [ ] Add login page (`/login`), auth callback, and dashboard shell with responsive sidebar + mobile bottom navigation.

**Exit Criteria:** Superadmin can sign in, unauthenticated requests redirect to `/login`, unauthorized API calls return `401`/`403`.

---

### Phase 1 — Superadmin Site Management & Health Monitoring (Days 2–3)
- [ ] Build `/admin` sites list with live status pills (`Site: Online`, `DB: Online`, latency, RSVP window).
- [ ] Build **Connect Site** form (`/admin/sites/new`) validating URLs (SSRF guard) and encrypting `ADMIN_TOKEN`.
- [ ] Connect `anesu-n-ntando-always-n-forever` as the first live site.
- [ ] Implement `POST /api/admin/sites/:siteId/health-check` (manual ping + DB keepalive check).
- [ ] Implement `GET /api/cron/health-check` and configure **cron-job.org** to ping it daily/hourly with `Authorization: Bearer <CRON_SECRET>`.
- [ ] Build Client Access management (`/admin/sites/:siteId`): invite client by email, view assigned members, revoke access.
- [ ] Build RSVP Close / Extend modal (`PATCH /api/admin/sites/:siteId/rsvp-window`) and audit log recording.

**Exit Criteria:** Superadmin can connect `anesu-n-ntando`, verify live site & DB status, view history, grant a test client email access, and verify the client can only see their assigned site.

---

### Phase 2 — Client Guest List & Phone Contact Import (Days 4–5)
- [ ] Build `lib/phone.ts` (E.164 normalization with default country selector: `ZW`, `UK`, `ZA`, `US`, etc.).
- [ ] Build `lib/contacts.ts`:
  - **Android Chrome/Edge:** Contact Picker API (`navigator.contacts.select`).
  - **iPhone / Desktop:** `.vcf` (vCard) parser.
  - **Spreadsheet:** `.csv` parser with column mapping preview.
- [ ] Build **Contact Import Drawer** with search/multi-select, duplicate detection, and party-size defaults before saving.
- [ ] Implement `POST /api/sites/:siteId/invitations/bulk` and CRUD routes.
- [ ] Build mobile-first **Invite List** (`/sites/[siteId]/guests`) with search, status chips, group filters, inline edit, and CSV export.

**Exit Criteria:** Client can select contacts from phone (or upload `.vcf`/`.csv`), preview duplicates, and save a clean deduplicated invite list to Supabase.

---

### Phase 3 — WhatsApp Invitations, RSVP Sync & Pending Reminders (Days 6–7)
- [ ] Build default **Invitation** and **Pending Reminder** templates with live message preview and placeholder chips (`{guest_name}`, `{rsvp_link}`, `{rsvp_deadline}`).
- [ ] Build `POST /api/sites/:siteId/whatsapp/prepare` and `POST /api/sites/:siteId/whatsapp/mark-sent`.
- [ ] Build the sequential **WhatsApp Send Queue Drawer** (one-tap open WhatsApp pre-filled → confirm **Mark Sent** → auto-advance to next selected guest).
- [ ] Add dedicated **Remind Pending** quick action targeting all `status = 'pending'` invitees.
- [ ] Implement `POST /api/sites/:siteId/rsvps/sync` calling connected RSVP site's `GET /api/rsvp?token=...`, persisting `rsvp_snapshots`, and auto-matching invitees by `invite_code` → `phone_e164` → `email`.
- [ ] Build **RSVPs view** (`/sites/[siteId]/rsvps`) with tabs: **All**, **Accepted**, **Declined**, **Pending**, **Unmatched**, plus dietary/song columns and one-click manual match.

**Exit Criteria:** Client can send personalized WhatsApp invites with the RSVP link, sync live submissions from `anesu-n-ntando`, see Accepted/Declined/Pending lists accurately, and nudge Pending guests via WhatsApp.

---

### Phase 4 — Guest List, Table & Meal Cost Calculator (Day 8)
- [ ] Build pure `lib/calculations.ts` module + unit checks for edge cases (`0` guests, exact multiples of `seats_per_table`, over venue capacity, plus-ones).
- [ ] Implement `GET` / `PUT /api/sites/:siteId/budget`.
- [ ] Build `/sites/[siteId]/calculator`:
  - Adjustable controls: **Seats per table**, **Cost per plate**, **Currency**, **Estimated attendance %** (or manual override), **Decor cost per table**, **Contingency %**, **Venue capacity**.
  - Side-by-side **Estimated** vs **Actual** vs **Max Projected (if all pending accept)** cards.
  - Variance indicator & visual table fill breakdown (including open seats on the last table).
  - Clean printable summary / CSV export.

**Exit Criteria:** Changing seats per table or cost per plate updates Estimated vs Actual tables and total meal cost instantaneously and persists in Supabase.

---

### Phase 5 — Modular RSVP Site Upgrade & Optional Cloud WhatsApp (Weeks 2–3)
- [ ] Add `site_settings` table, `invite_code` column on `rsvps`, `GET /api/config`, and `PATCH /api/admin/config` to `anesu-n-ntando-always-n-forever` (with static fallback to `lib/wedding-config.ts`).
- [ ] Wire `HomePage.tsx` on the RSVP site to honor `rsvp_is_open` and `rsvp_deadline` (enabling live **Close / Extend RSVP** from `wedding-dash`).
- [ ] Read `?invite=<code>` query param on the RSVP site and pass it in `POST /api/rsvp` for exact 100% RSVP matching.
- [ ] Build `/sites/[siteId]/settings` in `wedding-dash` for live editing of **wedding date, countdown, venue name/address/maps URL, schedule, dress code, gifts, and FAQs**.
- [ ] *(Optional)* Add Meta **WhatsApp Business Cloud API** sending + delivery status webhooks (`/api/webhooks/whatsapp`) for fully automated bulk sends.

---

## 5. Deployment Checklist (Vercel Serverless)

1. Push `wedding-dash` to a GitHub repository and import it into Vercel.
2. Add all environment variables from Section 2 (**Production** + **Preview**).
3. Ensure `ADMIN_DATABASE_URL` uses Supabase **Transaction Pooler (port `6543`)**.
4. Deploy and run smoke tests:
   - Log in as `superadmin`.
   - Connect `anesu-n-ntando` and click **Run Health Check**.
   - Invite a test client email and verify tenant isolation.
   - Test Contact Picker on Android Chrome (HTTPS required) and `.vcf` import on iPhone/desktop.
   - Test WhatsApp deep-link generation and **Mark Sent**.
   - Configure `cron-job.org` to call `GET https://<admin-domain>/api/cron/health-check` with header `Authorization: Bearer <CRON_SECRET>`.
5. Run `npm run build` and `tsc --noEmit` cleanly before each release.

---

## 6. Key Design Decisions Confirmed Before Coding

Before starting Phase 0 implementation, confirm:
1. **Authentication:** Proceed with **Supabase Auth** (recommended — native RLS, built-in client email invites, zero password-hashing boilerplate)?
2. **WhatsApp Delivery:** Start with **Phase 1 (`wa.me` deep-link queue)** for zero-cost instant launch from each couple's own WhatsApp? *(Meta Cloud API can be added later in Phase 5.)*
3. **Default Currency & Country Code:** Default phone region `ZW` (`+263`) and currency `USD` (per-site adjustable)?
4. **Admin UI Design Theme:** Clean modern SaaS aesthetic (slate/white + subtle sage/lavender brand accents) or match the wedding ivory/gold theme?
