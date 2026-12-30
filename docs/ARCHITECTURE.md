# Architecture — Sophia Weddings Admin Dashboard (`wedding-dash`)

A serverless multi-tenant control plane built on **Next.js 16 (App Router)** and **Vercel**, backed by **Supabase PostgreSQL**, for managing multiple independent wedding RSVP websites from one central dashboard.

---

## 1. High-Level System Context

Each wedding RSVP website (such as `anesu-n-ntando-always-n-forever`) remains an **independent Vercel deployment** with its own domain and Supabase database. This avoids single-point-of-failure coupling and lets each couple keep custom designs/assets while giving the Superadmin and Clients a single management platform.

```mermaid
flowchart TB
    subgraph Users
        SA["Superadmin (Agency / Owner)"]
        CL["Client (Bride / Groom / Planner)"]
        GS["Wedding Guest"]
    end

    subgraph AdminApp["wedding-dash (Vercel Serverless)"]
        UI["Next.js App Router UI (RSC + Client Components)"]
        API["Route Handlers (/api/*)"]
        AUTH["Auth & RBAC Guard"]
        CRYPTO["AES-256-GCM Secret Vault"]
        CALC["Guest, Table & Cost Calculator"]
    end

    subgraph AdminDB["Central Admin Supabase DB"]
        ADB[("PostgreSQL (Pooler :6543)")]
        SAUTH["Supabase Auth"]
    end

    subgraph External["External Services"]
        WA["WhatsApp (wa.me Deep Links / Cloud API)"]
        CRON["cron-job.org / Vercel Cron"]
    end

    subgraph Sites["Connected Wedding RSVP Sites (Independent Deployments)"]
        S1["RSVP Site 1 (e.g. Anesu & Ntando)"]
        S1DB[("Site 1 Supabase DB")]
        S2["RSVP Site 2 (Future Wedding)"]
        S2DB[("Site 2 Supabase DB")]
    end

    SA --> UI
    CL --> UI
    UI --> API
    API --> AUTH
    AUTH --> SAUTH
    API --> ADB
    API --> CRYPTO
    UI --> CALC
    UI --> WA
    API -. "Phase 2 Bulk API" .-> WA
    CRON --> API

    API -- "HTTPS + Admin Token / HMAC" --> S1
    API -- "HTTPS + Admin Token / HMAC" --> S2
    S1 --> S1DB
    S2 --> S2DB
    GS --> S1
    GS --> S2
```

---

## 2. Technology Stack

| Layer | Choice | Rationale |
| --- | --- | --- |
| **Framework** | Next.js `16.5.3` (App Router, Turbopack, `cacheComponents: true`) | Already initialized in `wedding-dash`; native Vercel serverless support |
| **UI / Styling** | React `19.3.1`, TypeScript, Tailwind CSS v4, `lucide-react`, `sonner` | Consistent with existing RSVP sites; clean responsive mobile-first dashboard |
| **Database** | Supabase PostgreSQL (central admin DB) | Serverless-friendly with Transaction Pooler (port `6543`, IPv4) |
| **DB Driver** | `postgres` (`max: 1`, `prepare: false`, SSL) | Proven pattern already used in `anesu-n-ntando-always-n-forever` |
| **Authentication** | Supabase Auth (`@supabase/ssr`) | HttpOnly cookie sessions, email/password + magic links, native RLS support |
| **Validation** | `zod` | Shared request/response and config schemas |
| **Phone Parsing** | `libphonenumber-js` | E.164 normalization across Zimbabwe (`+263`), UK (`+44`), South Africa (`+27`), etc. |
| **Contact Import** | Contact Picker API + `.vcf` (vCard) + `.csv` (`papaparse`) | Works on Android Chrome natively and falls back cleanly on iOS/desktop |
| **Hosting & Cron** | Vercel Serverless Functions + `cron-job.org` (or Vercel Cron) | Zero idle server cost; scheduled health pings across all sites |

---

## 3. Roles & Access Control (RBAC)

Two roles live in `public.profiles`:

| Capability | `superadmin` | `client` |
| --- | :---: | :---: |
| View all connected RSVP sites | Yes | No (assigned sites only) |
| Connect / edit / disconnect RSVP sites | Yes | No |
| Run manual & scheduled site/DB health checks | Yes | Read-only status on own site |
| Open, close, or extend RSVP deadlines | Yes | No (optional toggle later) |
| Add / revoke client access to a site | Yes | No |
| Edit modular site config (date, venue, schedule, etc.) | Yes | Configurable per permission |
| Import phone contacts & manage invite list | Yes | Yes (own site) |
| Send WhatsApp invitations & pending reminders | Yes | Yes (own site) |
| View accepted / declined / pending RSVPs | Yes | Yes (own site) |
| Use guest, table & meal cost calculator | Yes | Yes (own site) |
| View audit logs & encrypted credentials metadata | Yes | No |

### Enforcement Layers (Defense in Depth)
1. **Next.js Middleware / Proxy (`proxy.ts` or session check in layouts):** Redirects unauthenticated visitors to `/login`.
2. **Server-Side Route Guards (`lib/auth.ts`):**
   - `requireUser()` — verifies Supabase Auth session cookie.
   - `requireSuperAdmin()` — verifies `profile.role === 'superadmin'`.
   - `requireSiteAccess(siteId)` — allows `superadmin` OR verifies a row exists in `site_members` for `(site_id, user_id)`.
3. **PostgreSQL Row Level Security (RLS):** Enabled on every table in the central Admin DB so accidental direct queries can never leak cross-tenant data.

---

## 4. Connecting RSVP Sites Securely

The Admin Dashboard communicates with each connected RSVP site over **signed HTTPS server-to-server requests** — never directly from the browser, and without requiring raw database passwords for every client site.

### Connection Model
1. Superadmin enters in **Connect Site**:
   - Site name & slug (e.g. `anesu-ntando`)
   - Base URL (e.g. `https://anesu-n-ntando.vercel.app`)
   - Ping path (default `/api/ping`)
   - Keepalive path (default `/api/keepalive`)
   - Remote Admin Token (`ADMIN_TOKEN` configured on that RSVP site)
   - Optional: custom RSVP endpoint path (default `/api/rsvp`)
2. `wedding-dash` encrypts `ADMIN_TOKEN` with **AES-256-GCM** using `ENCRYPTION_KEY` (stored only in Vercel env vars) before inserting into `sites.admin_token_encrypted`.
3. Every outbound request to an RSVP site is made from a **server-side API route** (`lib/site-connector.ts`) which:
   - Decrypts the token in memory for the single request.
   - Validates the target URL (`https://` in production; blocks private/loopback IP ranges to prevent SSRF).
   - Enforces a timeout (`AbortSignal.timeout(8000)`).
   - Never returns raw tokens to the client UI.

### Compatibility with Existing Sites
`anesu-n-ntando-always-n-forever` already exposes:
- `GET /api/ping` → site alive check (`200 ok`)
- `GET /api/keepalive` → DB alive check (`200 { ok: true, pinged_at }`)
- `GET /api/rsvp?token=<ADMIN_TOKEN>` → returns all guest RSVP submissions

So **alive status, DB alive status, and RSVP syncing work immediately** with zero breaking changes to the existing RSVP site. RSVP close/extend and modular content editing use a small opt-in extension documented in [`API_SPEC.md`](./API_SPEC.md#10-contract-required-on-connected-rsvp-sites).

---

## 5. Phone Contact Import & Normalization

### Browser Compatibility Reality
The Web **Contact Picker API** (`navigator.contacts.select`) is only supported on **Chrome, Edge, and Opera on Android** over HTTPS. It is **not** available on iOS Safari or desktop browsers.

To make sure every client can build their invite list seamlessly, the Invite List UI uses a **progressive 4-method importer**:

1. **Phone Contacts (Android Chrome/Edge — Primary):** Feature-detected via `'contacts' in navigator && 'select' in navigator.contacts`. Multi-selects `name`, `tel`, and `email` directly from the phone address book.
2. **vCard Import (`.vcf` — iPhone & macOS/Google Contacts):** One-tap file picker parsing standard vCard 2.1/3.0/4.0 files entirely in the browser.
3. **CSV Upload (`.csv` — Excel / Google Contacts export):** Browser-side parsing with column preview (`Name`, `Phone`, `Email`, `Party Size`, `Plus-One`).
4. **Manual Quick Add:** Inline form (or paste multiple lines) to add individual guests or edit entries.

### Normalization & Deduplication
- All phone numbers are parsed with `libphonenumber-js` into **E.164 format** (e.g. `0778481985` with default region `ZW` → `+263778481985`).
- Emails are trimmed and lowercased.
- Duplicates within the same `site_id` are detected client-side in the preview drawer and enforced server-side via unique partial indexes on `(site_id, phone_e164)`.
- Nothing is persisted until the client reviews the selected contacts and clicks **Save to Invite List**.

---

## 6. WhatsApp Invitation & Reminder Dispatch

### Two-Phase Strategy

| Aspect | Phase 1: `wa.me` Deep-Link Queue (MVP) | Phase 2: Meta WhatsApp Cloud API (Optional) |
| --- | --- | --- |
| **Cost** | Free | Per-conversation Meta pricing |
| **Setup time** | Zero — works immediately | Requires Meta Business verification & approved templates |
| **Sender identity** | Client's own personal WhatsApp number | Verified business phone number |
| **Best for** | Personal warm wedding invites (50–400 guests) | Fully automated one-click bulk sends |
| **User experience** | Select guests → step through queue → tap opens WhatsApp pre-filled → mark sent | Select guests → server sends asynchronously |

### Message Flow (Phase 1)
1. Client selects one or more invitees (or clicks **Select all pending**).
2. Chooses a template:
   - **Invitation template:** includes `{guest_name}`, `{couple_names}`, `{wedding_date}`, `{rsvp_link}` (with unique `?invite={invite_code}` parameter).
   - **Reminder template:** includes `{guest_name}`, `{rsvp_deadline}`, and `{rsvp_link}`.
3. Dashboard generates sanitized `https://wa.me/<digits_only>?text=<url_encoded_message>` links and opens a sequential **Send Queue Drawer** so mobile clients can tap **Open WhatsApp → Send → Next Guest**, automatically recording each send event in `whatsapp_messages` and transitioning `invitation.status` from `not_invited` → `pending`.

---

## 7. RSVP Sync & Status Matching

When the dashboard syncs `GET /api/rsvp` from a connected RSVP site, it upserts rows into `rsvp_snapshots` (cached locally in the Admin DB for fast filtering and calculations) and links each RSVP to an invitee using this priority order:

1. **Exact `invite_code` match** *(recommended Phase 2 upgrade on RSVP sites)* — guest opened `/?invite=AN-7K2M` and the form sent `inviteCode`.
2. **Normalized E.164 phone match** — compares `rsvp.contact` (normalized) with `invitations.phone_e164`.
3. **Lowercased email match** — compares `rsvp.contact` with `invitations.email`.
4. **Manual link** — client can match any unlinked RSVP row (e.g. guest used a spouse's phone) in one click.

Status derivation:
- `not_invited` — on invite list, invite never sent
- `pending` — invite sent (`invite_sent_at IS NOT NULL`), no RSVP matched yet
- `accepted` — matched RSVP with `attendance = 'accept'`
- `declined` — matched RSVP with `attendance = 'decline'`

---

## 8. Guest List, Table & Catering Cost Calculator

Pure deterministic formulas live in `lib/calculations.ts` (shared between UI and CSV export):

### Inputs (stored in `site_budgets`)
- `seats_per_table` (default `8`, adjustable e.g. `4–16`)
- `meal_cost_per_plate` (numeric, e.g. `35.00`)
- `currency` (`USD`, `GBP`, `ZAR`, `EUR`, etc.)
- `estimated_attendance_pct` (default `85`)
- `kids_meal_cost` (optional, default `0`)
- `decor_cost_per_table` (optional, default `0`)
- `contingency_pct` (optional, default `0`)
- `venue_capacity` (optional cap for warning badge)

### Formulas
- **Total Invited Headcount:** $\sum \text{party\_size}$ across all non-archived invitations.
- **Estimated Guests:** `estimated_guests_override ?? Math.round(totalInvited * (estimated_attendance_pct / 100))`
- **Actual Confirmed Guests:** $\sum$ confirmed headcount for `accepted` invitations (including accepted plus-ones).
- **Max Projected Guests:** `actualConfirmed + pendingHeadcount` (worst-case if everyone pending accepts).
- **Tables Needed:**
  - `estimatedTables = Math.ceil(estimatedGuests / seatsPerTable)`
  - `actualTables = Math.ceil(actualConfirmed / seatsPerTable)`
  - `emptySeatsLastTable = (actualTables * seatsPerTable) - actualConfirmed`
- **Costs:**
  - `mealCost = guests * mealCostPerPlate`
  - `decorCost = tables * decorCostPerTable`
  - `subtotal = mealCost + decorCost`
  - `total = subtotal * (1 + contingencyPct / 100)`
- **Variance:** `actualTotal - estimatedTotal` (and percentage delta).

---

## 9. Serverless Design & Health Monitoring (Vercel)

- **Zero persistent state:** No local files, background workers, or long-lived TCP pools.
- **DB pooling:** Single `postgres` client per warm Lambda (`max: 1`, `prepare: false`) pointing to Supabase Transaction Pooler (port `6543`).
- **Timeouts:** Every remote site fetch uses `AbortSignal.timeout(8000)` and `Promise.allSettled()` so one slow/offline RSVP site never breaks the entire health check batch.
- **Scheduled Health Checks:** `cron-job.org` (or Vercel Cron) sends `GET /api/cron/health-check` with header `Authorization: Bearer <CRON_SECRET>`. The endpoint pings both `ping_path` (site alive) and `keepalive_path` (DB alive) for all active sites, stores history in `site_health_checks`, and updates denormalized status columns on `sites` for instant dashboard loads.
- **Caching & Dynamic Routes:** With Next.js 16 `cacheComponents: true`, do not export `dynamic = "force-dynamic"` or deprecated `runtime = "edge"` in Route Handlers — standard Node.js Route Handlers execute on demand by default.

---

## 10. Modular RSVP Site Roadmap (Future-Proofing)

To support editing **venue, wedding date, countdown target, RSVP deadline, schedule, dress code, gifts, and FAQs** from `wedding-dash`:

```mermaid
sequenceDiagram
    participant Admin as wedding-dash
    participant AdminDB as Admin DB (site_configs)
    participant RSVP as Connected RSVP Site
    participant Guest as Guest Browser

    Admin->>AdminDB: Save draft & validate with Zod
    Admin->>RSVP: PATCH /api/admin/config (signed token)
    RSVP->>RSVP: Persist to site_settings & revalidateTag('site-config')
    RSVP-->>Admin: 200 OK (updated version)
    Guest->>RSVP: Opens wedding URL
    RSVP-->>Guest: Renders latest modular config
```

1. Today, `anesu-n-ntando-always-n-forever` reads static defaults from `lib/wedding-config.ts`.
2. Next step: convert the RSVP site to load `weddingConfig` from a `site_settings` table (falling back to `lib/wedding-config.ts`) and expose `GET /api/config` + `PATCH /api/admin/config`.
3. Because `wedding-dash` stores config in a versioned `JSONB` column (`site_configs.config_json`) validated by Zod, adding new modular sections requires **no database migration**.

---

## 11. Security Checklist

- Encrypt all remote `admin_token` values with AES-256-GCM; rotate via `ENCRYPTION_KEY`.
- Strict SSRF guard when validating user-supplied `site_url` values (allow `https://` only in prod; reject `localhost`, `127.0.0.1`, `10.x`, `169.254.x`, `192.168.x`, `172.16-31.x`).
- Protect cron route with constant-time comparison (`crypto.timingSafeEqual`) against `CRON_SECRET`.
- Enable RLS on all central Supabase tables.
- Escape CSV exports against spreadsheet formula injection (`=`, `+`, `-`, `@` prefix handling).
- Never log `ADMIN_TOKEN`, `ENCRYPTION_KEY`, `DATABASE_URL`, or full guest PII stacks in production logs.
- Keep audit trails for sensitive Superadmin actions (`site.connect`, `rsvp.close`, `rsvp.extend`, `member.add`, `member.remove`, `config.publish`).
