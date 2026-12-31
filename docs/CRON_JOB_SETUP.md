# Cron Job Setup Guide (cron-job.org)

This guide walks through setting up free automated pings on **[cron-job.org](https://cron-job.org)** for the **Sophia Weddings Admin Dashboard** (`wedding-dash`) so that:

- **`/api/keepalive`** writes a heartbeat row to Supabase (`public.keepalive`) so the free-tier database does not pause after 7 days of inactivity.
- **`/api/ping`** checks that your deployed website is online and keeps the serverless function warm to reduce cold starts.

---

## Prerequisites

1. Run the `public.keepalive` table SQL in your Supabase **SQL Editor** (see [`DATABASE.md`](./DATABASE.md)):

   ```sql
   CREATE TABLE IF NOT EXISTS public.keepalive (
     id        INTEGER     PRIMARY KEY,
     pinged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
   );

   INSERT INTO public.keepalive (id, pinged_at)
   VALUES (1, NOW())
   ON CONFLICT (id) DO UPDATE SET pinged_at = NOW();

   ALTER TABLE public.keepalive ENABLE ROW LEVEL SECURITY;
   ```

2. Ensure your app is **deployed** to a public HTTPS URL (e.g. `https://your-dashboard.vercel.app`) with `ADMIN_DATABASE_URL` configured in your hosting environment (using Supabase's **Transaction pooler** URI on port `6543`).
   - `localhost` URLs cannot be reached by `cron-job.org`.
3. Verify both endpoints work in your browser first:
   - `https://<your-domain>/api/ping` → should return `ok` (`200 OK`)
   - `https://<your-domain>/api/keepalive` → should return `{ "ok": true, "pinged_at": "..." }` (`200 OK`)

---

## 1. Create a Free Account on cron-job.org

1. Go to [https://cron-job.org](https://cron-job.org) and click **Sign up**.
2. Verify your email address and sign in to the dashboard.

---

## 2. Create the Database Keepalive Cron Job (`/api/keepalive`)

1. From the dashboard, click **Cronjobs** → **Create cronjob**.
2. Fill in the **Common** settings:
   - **Title:** `Wedding Dash — DB Keepalive`
   - **URL:** `https://<your-domain>/api/keepalive`
     *(Replace `<your-domain>` with your live domain, with no trailing slash.)*
   - **Execution schedule:** Choose **Every day**
     - Recommended: **Every 1 day** at `08:00` (e.g. `Africa/Harare` or `UTC`) — once a day is plenty to prevent Supabase's 7-day auto-pause without wasting serverless invocations.
     - *(Alternatively, every 2–3 days works too; avoid pinging every few minutes unnecessarily.)*
3. Configure **Notifications** (recommended):
   - Check **Notify me when execution fails** (and optionally **after recovery**).
4. Click **Advanced** (optional):
   - **Request method:** `GET`
   - **Request timeout:** `30` seconds (allows time for cold starts)
5. Click **Create**.

---

## 3. Create the Uptime & Warmth Ping Cron Job (`/api/ping`)

1. Click **Cronjobs** → **Create cronjob**.
2. Fill in the **Common** settings:
   - **Title:** `Wedding Dash — Site Ping`
   - **URL:** `https://<your-domain>/api/ping`
   - **Execution schedule:**
     - Recommended: **Every 15 minutes** (or **Every 1 hour** if you only want uptime alerts).
     - `/api/ping` does **not** touch the database — it runs dynamically and returns `ok` (`200`).
3. Configure **Notifications**:
   - Check **Notify me when execution fails**.
4. Click **Advanced** (optional):
   - **Request method:** `GET`
   - **Request timeout:** `15` seconds
5. Click **Create**.

---

## 4. Test Both Jobs Immediately

1. In **Cronjobs**, find **Wedding Dash — DB Keepalive** and click **Test run**.
2. Confirm the response shows:
   - **Status:** `200 OK`
   - **Body:** `{ "ok": true, "pinged_at": "..." }`
3. Repeat **Test run** for **Wedding Dash — Site Ping**:
   - **Status:** `200 OK`
   - **Body:** `ok`
4. *(Optional)* In Supabase **Table Editor → `keepalive`**, confirm row `id = 1` now shows the updated `pinged_at` timestamp.

---

## Quick Reference

| Job Name | URL | Recommended Schedule | Touches DB? | Auth Required? | Expected Response |
| --- | --- | --- | --- | --- | --- |
| **DB Keepalive** | `https://<your-domain>/api/keepalive` | Once daily (`08:00`) | Yes (`public.keepalive`) | No | `200` `{ "ok": true, "pinged_at": "..." }` |
| **Site Ping** | `https://<your-domain>/api/ping` | Every `15 min` – `1 hour` | No | No | `200` `ok` |
| **Connected Sites Health Check** | `https://<your-domain>/api/cron/health-check` | Optional (existing endpoint) | Yes (`public.sites`, `public.site_health_checks`) | `Authorization: Bearer <CRON_SECRET>` | `200` `{ checked, online, degraded, offline, checkedAt }` |

---

## Troubleshooting

| Status / Error | Cause / Fix |
| --- | --- |
| `503 Service Unavailable` on `/api/keepalive` | `ADMIN_DATABASE_URL` is missing in production environment variables. Add it in Vercel and redeploy. |
| `500 Internal Server Error` on `/api/keepalive` | Check Vercel Runtime Logs — commonly a wrong DB password, direct port `5432` instead of pooler port `6543`, or missing `public.keepalive` table (see [`DATABASE.md`](./DATABASE.md)). |
| `404 Not Found` | Double-check the domain and exact paths (`/api/keepalive` and `/api/ping`, no trailing typo). |
| `301` / `308 Redirect` | Use your canonical `https://` URL (with or without `www.`, matching your primary domain) so cron-job.org hits `200 OK` directly. |
| Timeout on first run | Cold start or paused Supabase project. Resume Supabase if paused, then click **Test run** again. |
