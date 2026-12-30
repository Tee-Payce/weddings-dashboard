# API Specification — Sophia Weddings Admin Dashboard (`wedding-dash`)

All API routes are implemented as Next.js 16 App Router **Route Handlers** (`app/api/**/route.ts`) running serverless on Vercel (Node.js runtime — do not export deprecated `runtime = "edge"` or `dynamic = "force-dynamic"` with `cacheComponents: true`).

---

## 1. Conventions & Error Envelope

- **Base URL:** `https://<admin-domain>/api`
- **Content-Type:** `application/json`
- **Auth:** HttpOnly Supabase Auth session cookies for all dashboard routes; `Authorization: Bearer <CRON_SECRET>` for scheduled cron endpoints.
- **Validation:** Every request body is validated with `zod`.

Standard error format:

```json
{
  "error": "Validation failed",
  "code": "VALIDATION_ERROR",
  "issues": [
    { "path": ["phone"], "message": "Invalid phone number format" }
  ]
}
```

| HTTP Status | Meaning |
| --- | --- |
| `200` / `201` | Success / Created |
| `400` | Invalid JSON or malformed parameter |
| `401` | Unauthenticated (missing/expired session or invalid cron secret) |
| `403` | Authenticated, lacking role or site access |
| `404` | Resource not found |
| `409` | Conflict (e.g. duplicate slug or phone number) |
| `422` | Zod validation error |
| `502` | Connected RSVP site unreachable or returned unexpected error |
| `503` | Required environment variable missing |

---

## 2. Authentication & Profile

### `GET /api/me`
- **Auth:** Authenticated user
- **Response (`200`):**
```json
{
  "id": "uuid",
  "email": "admin@sophiasolutions.co",
  "fullName": "Patrick",
  "role": "superadmin",
  "assignedSites": [
    { "id": "site-uuid", "slug": "anesu-ntando", "name": "Anesu & Ntando", "memberRole": "owner" }
  ]
}
```

### `POST /api/auth/logout`
- **Auth:** Authenticated user
- Clears Supabase session cookies. Returns `{ "ok": true }`.

*(Login & password reset use Supabase Auth `@supabase/ssr` helpers in Server Actions / client form.)*

---

## 3. Superadmin — Connected Sites Management

All routes in this section require **`superadmin`**.

### `GET /api/admin/sites`
Lists all connected RSVP sites with latest health status and summary counts.
- **Response (`200`):**
```json
{
  "sites": [
    {
      "id": "site-uuid",
      "slug": "anesu-ntando",
      "name": "Anesu & Ntando",
      "coupleNames": "Anesu Mare & Ntandoyenkosi Shumba",
      "weddingDate": "2027-09-18T10:00:00+02:00",
      "baseUrl": "https://anesu-n-ntando.vercel.app",
      "siteStatus": "online",
      "dbStatus": "online",
      "siteLatencyMs": 142,
      "dbLatencyMs": 318,
      "lastCheckedAt": "2026-12-29T08:00:00Z",
      "rsvpIsOpen": true,
      "rsvpDeadline": "2027-08-08T23:59:59+02:00",
      "hasToken": true,
      "counts": {
        "invited": 120,
        "accepted": 48,
        "declined": 6,
        "pending": 54,
        "notInvited": 12
      }
    }
  ]
}
```

### `POST /api/admin/sites`
Connects a new RSVP site. Encrypts `adminToken` with AES-256-GCM and creates default `site_budgets`, `site_configs`, and WhatsApp `message_templates` rows.
- **Request:**
```json
{
  "slug": "anesu-ntando",
  "name": "Anesu & Ntando",
  "coupleNames": "Anesu Mare & Ntandoyenkosi Shumba",
  "weddingDate": "2027-09-18T10:00:00+02:00",
  "rsvpDeadline": "2027-08-08T23:59:59+02:00",
  "baseUrl": "https://anesu-n-ntando.vercel.app",
  "pingPath": "/api/ping",
  "keepalivePath": "/api/keepalive",
  "rsvpPath": "/api/rsvp",
  "adminToken": "secret-matching-rsvp-site-env"
}
```
- **Response (`201`):** Returns created site object (never returns `adminToken`).

### `GET /api/admin/sites/:siteId`
- Returns single site metadata, recent health checks, and assigned members.

### `PATCH /api/admin/sites/:siteId`
- Updates site metadata, URLs, or rotates `adminToken` (re-encrypted server-side).

### `DELETE /api/admin/sites/:siteId`
- Soft-disables (`is_active = false`) or permanently deletes (with `?hard=true`) a connected site. Logs `site.delete` in `audit_logs`.

### `POST /api/admin/sites/:siteId/health-check`
Triggers an immediate live check of both the RSVP site (`ping_path`) and its database (`keepalive_path`).
- **Response (`200`):**
```json
{
  "siteStatus": "online",
  "siteHttpCode": 200,
  "siteLatencyMs": 128,
  "dbStatus": "online",
  "dbHttpCode": 200,
  "dbLatencyMs": 294,
  "checkedAt": "2026-12-29T09:42:10Z"
}
```

### `PATCH /api/admin/sites/:siteId/rsvp-window`
Opens, closes, or extends the RSVP deadline on the Admin DB and pushes the update to the connected RSVP site (`PATCH /api/admin/config`).
- **Request:**
```json
{
  "rsvpIsOpen": true,
  "rsvpDeadline": "2027-08-22T23:59:59+02:00",
  "closedMessage": "RSVPs are now closed. Thank you for your warm wishes!"
}
```
- **Response (`200`):**
```json
{
  "rsvpIsOpen": true,
  "rsvpDeadline": "2027-08-22T23:59:59+02:00",
  "pushedToRemote": true
}
```
*(If the remote site doesn't yet implement `/api/admin/config`, returns `pushedToRemote: false` with a warning message while saving the state in the Admin DB.)*

---

## 4. Superadmin — Client Access Management

All routes require **`superadmin`**.

### `GET /api/admin/sites/:siteId/members`
Lists users with access to this site.

### `POST /api/admin/sites/:siteId/members`
Grants a client access. If the email does not exist in Supabase Auth, calls `supabaseAdmin.auth.admin.inviteUserByEmail()` to send an invite email automatically.
- **Request:**
```json
{
  "email": "anesu@example.com",
  "fullName": "Anesu Mare",
  "memberRole": "owner",
  "canEditConfig": false
}
```
- **Response (`201`):** Created `site_members` record + `{ "invitedNewUser": true }`.

### `DELETE /api/admin/sites/:siteId/members/:memberId`
Revokes a client's access to the site immediately.

---

## 5. Site Dashboard — Overview & Health (Client + Superadmin)

All `/api/sites/:siteId/**` routes require **`requireSiteAccess(siteId)`**.

### `GET /api/sites/:siteId/overview`
Returns aggregated dashboard KPIs: site alive status, DB alive status, RSVP window status, invitation breakdown (`notInvited`, `pending`, `accepted`, `declined`), headcount totals, and quick budget summary.

### `GET /api/sites/:siteId/health-history?limit=30`
Returns the latest `site_health_checks` entries for uptime charts/history.

---

## 6. Invitations & Phone Contact Import

### `GET /api/sites/:siteId/invitations`
Query parameters:
- `status` = `all | not_invited | pending | accepted | declined`
- `search` = name, phone, or email substring
- `group` = group tag filter
- `page`, `limit`

Returns paginated `invitations` joined with matched `rsvp_snapshots` (dietary, song, partner).

### `POST /api/sites/:siteId/invitations`
Adds a single manual invitee.
- **Request:**
```json
{
  "fullName": "Tatenda Moyo",
  "phone": "0771234567",
  "defaultCountry": "ZW",
  "email": "tatenda@example.com",
  "partySize": 2,
  "plusOneAllowed": true,
  "groupTag": "Friends",
  "notes": "College friend"
}
```

### `POST /api/sites/:siteId/invitations/bulk`
Saves contacts selected from the **Contact Picker API**, **`.vcf` upload**, or **`.csv` upload**. Normalizes every phone to E.164, generates unique `invite_code`s, and skips/reports duplicates.
- **Request:**
```json
{
  "source": "contact_picker",
  "defaultCountry": "ZW",
  "contacts": [
    { "fullName": "Tatenda Moyo", "phone": "077 123 4567", "email": "" },
    { "fullName": "Rudo Chikwanda", "phone": "+44 7496 000111", "email": "rudo@example.com" }
  ]
}
```
- **Response (`201`):**
```json
{
  "insertedCount": 2,
  "skippedDuplicates": [],
  "invalid": [],
  "invitations": [
    { "id": "inv-1", "inviteCode": "AN-4F9K", "fullName": "Tatenda Moyo", "phoneE164": "+263771234567", "status": "not_invited" }
  ]
}
```

### `PATCH /api/sites/:siteId/invitations/:invitationId`
Updates name, phone, email, `partySize`, `plusOneAllowed`, `groupTag`, `notes`, or manual status override.

### `DELETE /api/sites/:siteId/invitations/:invitationId`
Soft-archives (`archived_at = NOW()`) or permanently removes (`?hard=true`) an invitee.

---

## 7. RSVP Sync & Matching

### `POST /api/sites/:siteId/rsvps/sync`
Fetches live RSVPs from the connected site (`GET <baseUrl><rsvpPath>?token=<decryptedToken>`), upserts into `rsvp_snapshots`, auto-matches to `invitations` (`invite_code` → `phone_e164` → `email`), and updates `status` + `confirmed_guests`.
- **Response (`200`):**
```json
{
  "fetchedCount": 54,
  "newlyMatched": 6,
  "unmatchedCount": 2,
  "syncedAt": "2026-12-29T10:15:00Z"
}
```

### `GET /api/sites/:siteId/rsvps?matched=all|true|false`
Lists synced RSVP submissions, including dietary requirements, song requests, and match status.

### `POST /api/sites/:siteId/rsvps/:snapshotId/match`
Manually links an unmatched RSVP snapshot to an invitee row.
- **Request:** `{ "invitationId": "inv-uuid" }`

---

## 8. WhatsApp Invitations & Pending Reminders

### `GET /api/sites/:siteId/templates`
Lists invitation and reminder message templates for the site.

### `POST /api/sites/:siteId/templates` / `PATCH /api/sites/:siteId/templates/:templateId`
Creates or updates message templates. Supported placeholders:
- `{guest_name}`
- `{couple_names}`
- `{wedding_date}`
- `{rsvp_deadline}`
- `{rsvp_link}` (automatically appends `?invite=<invite_code>`)

### `POST /api/sites/:siteId/whatsapp/prepare`
Generates personalized `https://wa.me/...` deep links for selected invitees (or all `pending` invitees when `filter: "pending"`).
- **Request:**
```json
{
  "messageType": "invitation",
  "templateId": "tpl-uuid",
  "invitationIds": ["inv-1", "inv-2"]
}
```
- **Response (`200`):**
```json
{
  "queue": [
    {
      "invitationId": "inv-1",
      "fullName": "Tatenda Moyo",
      "phoneE164": "+263771234567",
      "messageBody": "Hi Tatenda! You are cordially invited to celebrate Anesu & Ntando...",
      "waUrl": "https://wa.me/263771234567?text=Hi%20Tatenda%21..."
    }
  ]
}
```

### `POST /api/sites/:siteId/whatsapp/mark-sent`
Records that the client dispatched a message via WhatsApp. Updates:
- Inserts row in `whatsapp_messages` (`dispatch_mode: 'deep_link'`, `delivery_status: 'sent'`).
- If `messageType === 'invitation'` and status is `not_invited` → transitions to `pending` and sets `invite_sent_at`.
- If `messageType === 'reminder'` → increments `reminder_count` and sets `last_reminder_at`.
- **Request:**
```json
{
  "invitationId": "inv-1",
  "messageType": "invitation",
  "messageBody": "Hi Tatenda! You are cordially invited..."
}
```

### `POST /api/sites/:siteId/whatsapp/send-cloud` *(Phase 2 — Optional)*
Sends approved WhatsApp Business Cloud API template messages asynchronously for selected invitees. Requires Meta credentials (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`).

### `POST /api/webhooks/whatsapp` *(Phase 2 — Optional)*
Receives Meta delivery status webhooks (`sent`, `delivered`, `read`, `failed`) verified with `X-Hub-Signature-256`.

---

## 9. Guest List, Table & Cost Calculator

### `GET /api/sites/:siteId/budget`
Returns saved calculator parameters plus live computed **estimated** and **actual** breakdowns from `lib/calculations.ts`.
- **Response (`200`):**
```json
{
  "settings": {
    "seatsPerTable": 8,
    "mealCostPerPlate": 35,
    "kidsMealCost": 0,
    "decorCostPerTable": 40,
    "currency": "USD",
    "estimatedAttendancePct": 85,
    "estimatedGuestsOverride": null,
    "contingencyPct": 10,
    "venueCapacity": 150
  },
  "headcount": {
    "totalInvited": 120,
    "accepted": 48,
    "declined": 6,
    "pending": 54,
    "notInvited": 12,
    "maxProjected": 102
  },
  "estimated": {
    "guests": 102,
    "tablesNeeded": 13,
    "emptySeatsLastTable": 2,
    "mealCost": 3570,
    "decorCost": 520,
    "contingency": 409,
    "totalCost": 4499
  },
  "actual": {
    "guests": 48,
    "tablesNeeded": 6,
    "emptySeatsLastTable": 0,
    "mealCost": 1680,
    "decorCost": 240,
    "contingency": 192,
    "totalCost": 2112
  },
  "variance": {
    "guestsDelta": -54,
    "costDelta": -2387
  },
  "overCapacity": false
}
```

### `PUT /api/sites/:siteId/budget`
Updates calculator parameters and returns the newly computed summary.

### `GET /api/sites/:siteId/export/guests?format=csv`
Exports formula-safe CSV of invite list, RSVP status, dietary notes, song requests, and table estimate.

---

## 10. Modular Site Config (Future Phase)

### `GET /api/sites/:siteId/config`
Returns current `site_configs` JSON document (`couple`, `date`, `venue`, `schedule`, `attire`, `story`, `gifts`, `faq`, `theme`) and version number.

### `PATCH /api/sites/:siteId/config`
Validates and saves updated modular sections; optionally publishes immediately to the connected RSVP site (`publish: true`). Requires `superadmin` (or `site_members.can_edit_config = true`).

---

## 11. Scheduled Cron Endpoints

### `GET /api/cron/health-check`
- **Auth:** `Authorization: Bearer <CRON_SECRET>` (constant-time check)
- Loops over all `sites WHERE is_active = true` in parallel (`Promise.allSettled`), pings both `ping_path` and `keepalive_path` with `8s` timeout, logs rows in `site_health_checks`, and updates denormalized status on `sites`.
- **Response (`200`):**
```json
{
  "checked": 3,
  "online": 3,
  "degraded": 0,
  "offline": 0,
  "checkedAt": "2026-12-29T08:00:02Z"
}
```

---

## 12. Contract Required on Connected RSVP Sites

| Endpoint | Status in `anesu-n-ntando` | Purpose |
| --- | :---: | --- |
| `GET /api/ping` | Ready | Site alive check (`200 ok`) |
| `GET /api/keepalive` | Ready | DB alive check (`200 { ok: true, pinged_at }`) |
| `GET /api/rsvp?token=<ADMIN_TOKEN>` | Ready | Returns JSON array of guest RSVPs |
| `POST /api/rsvp` (add optional `inviteCode`) | Phase 2 | Enables exact link-based matching |
| `GET /api/config` | Phase 2 | Returns live `site_settings` (`rsvpIsOpen`, `rsvpDeadline`, `config_json`) |
| `PATCH /api/admin/config` | Phase 2 | Authenticated (`Authorization: Bearer <ADMIN_TOKEN>`) endpoint to update RSVP close/extend and modular content |
