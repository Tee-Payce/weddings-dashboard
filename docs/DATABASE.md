# Database Schema — Sophia Weddings Admin Dashboard (`wedding-dash`)

Designed for **Supabase PostgreSQL**, accessed server-side via `postgres` (Transaction Pooler port `6543`, `max: 1`, `prepare: false`, SSL) with **Row Level Security (RLS)** enabled on every table.

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    PROFILES ||--o{ SITE_MEMBERS : "assigned to"
    SITES ||--o{ SITE_MEMBERS : "has access"
    SITES ||--o{ SITE_HEALTH_CHECKS : "monitored by"
    SITES ||--o{ INVITATIONS : "contains"
    SITES ||--o{ RSVP_SNAPSHOTS : "syncs"
    INVITATIONS ||--o| RSVP_SNAPSHOTS : "matches"
    INVITATIONS ||--o{ WHATSAPP_MESSAGES : "logs"
    SITES ||--o{ MESSAGE_TEMPLATES : "defines"
    SITES ||--|| SITE_BUDGETS : "calculates"
    SITES ||--|| SITE_CONFIGS : "configures"
    SITES ||--o{ AUDIT_LOGS : "records"
    PROFILES ||--o{ AUDIT_LOGS : "performs"

    PROFILES {
        uuid id PK
        text email
        text full_name
        user_role role
        timestamptz created_at
    }

    SITES {
        uuid id PK
        text slug UK
        text name
        text couple_names
        text base_url
        text admin_token_encrypted
        boolean rsvp_is_open
        timestamptz rsvp_deadline
        text site_status
        text db_status
        timestamptz last_checked_at
    }

    SITE_MEMBERS {
        uuid id PK
        uuid site_id FK
        uuid user_id FK
        text member_role
    }

    INVITATIONS {
        uuid id PK
        uuid site_id FK
        text invite_code UK
        text full_name
        text phone_e164
        text email
        int party_size
        boolean plus_one_allowed
        invite_status status
        timestamptz invite_sent_at
        int reminder_count
    }

    RSVP_SNAPSHOTS {
        uuid id PK
        uuid site_id FK
        text remote_rsvp_id
        uuid invitation_id FK
        text full_name
        text attendance
        text contact
        text partner_name
        text dietary
        text song
        timestamptz submitted_at
    }

    WHATSAPP_MESSAGES {
        uuid id PK
        uuid site_id FK
        uuid invitation_id FK
        text message_type
        text dispatch_mode
        text delivery_status
        timestamptz sent_at
    }

    SITE_BUDGETS {
        uuid id PK
        uuid site_id FK UK
        int seats_per_table
        numeric meal_cost_per_plate
        text currency
        numeric estimated_attendance_pct
        numeric decor_cost_per_table
        numeric contingency_pct
        int venue_capacity
    }

    SITE_CONFIGS {
        uuid id PK
        uuid site_id FK UK
        int version
        jsonb config_json
        timestamptz published_at
    }
```

---

## 2. Central Admin Supabase SQL Schema

Run this entire script in **Supabase → SQL Editor** for the `wedding-dash` project.

```sql
-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Enums
CREATE TYPE public.user_role AS ENUM ('superadmin', 'client');
CREATE TYPE public.health_status AS ENUM ('online', 'degraded', 'offline', 'unknown');
CREATE TYPE public.invite_status AS ENUM ('not_invited', 'pending', 'accepted', 'declined');
CREATE TYPE public.invite_source AS ENUM ('contact_picker', 'vcard', 'csv', 'manual');
CREATE TYPE public.message_type AS ENUM ('invitation', 'reminder', 'update');
CREATE TYPE public.dispatch_mode AS ENUM ('deep_link', 'cloud_api');
CREATE TYPE public.delivery_status AS ENUM ('queued', 'sent', 'delivered', 'read', 'failed');

-- Updated-at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- =========================================================
-- 1. PROFILES (1:1 with auth.users)
-- =========================================================
CREATE TABLE public.profiles (
  id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email       TEXT NOT NULL UNIQUE,
  full_name   TEXT,
  role        public.user_role NOT NULL DEFAULT 'client',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-create profile row when a Supabase Auth user signs up / is invited
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    'client'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- =========================================================
-- 2. CONNECTED RSVP SITES
-- =========================================================
CREATE TABLE public.sites (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                  TEXT NOT NULL UNIQUE,
  name                  TEXT NOT NULL,
  couple_names          TEXT NOT NULL,
  wedding_date          TIMESTAMPTZ,
  base_url              TEXT NOT NULL,
  ping_path             TEXT NOT NULL DEFAULT '/api/ping',
  keepalive_path        TEXT NOT NULL DEFAULT '/api/keepalive',
  rsvp_path             TEXT NOT NULL DEFAULT '/api/rsvp',
  config_path           TEXT NOT NULL DEFAULT '/api/admin/config',
  admin_token_encrypted TEXT NOT NULL, -- AES-256-GCM ciphertext (iv:tag:data)
  rsvp_is_open          BOOLEAN NOT NULL DEFAULT TRUE,
  rsvp_deadline         TIMESTAMPTZ,
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,

  -- Denormalized latest health state for fast dashboard rendering
  site_status           public.health_status NOT NULL DEFAULT 'unknown',
  db_status             public.health_status NOT NULL DEFAULT 'unknown',
  site_latency_ms       INTEGER,
  db_latency_ms         INTEGER,
  last_checked_at       TIMESTAMPTZ,
  last_rsvp_sync_at     TIMESTAMPTZ,
  last_error            TEXT,

  created_by            UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_sites_updated_at
  BEFORE UPDATE ON public.sites
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =========================================================
-- 3. SITE MEMBERS (Client Access Assignments)
-- =========================================================
CREATE TABLE public.site_members (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id           UUID NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  user_id           UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  member_role       TEXT NOT NULL DEFAULT 'owner' CHECK (member_role IN ('owner', 'planner', 'viewer')),
  can_edit_config   BOOLEAN NOT NULL DEFAULT FALSE,
  invited_by        UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (site_id, user_id)
);

CREATE INDEX idx_site_members_user_id ON public.site_members(user_id);

-- =========================================================
-- 4. SITE HEALTH CHECK HISTORY
-- =========================================================
CREATE TABLE public.site_health_checks (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id           UUID NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  check_source      TEXT NOT NULL DEFAULT 'manual' CHECK (check_source IN ('manual', 'cron')),
  site_status       public.health_status NOT NULL,
  site_http_code    INTEGER,
  site_latency_ms   INTEGER,
  db_status         public.health_status NOT NULL,
  db_http_code      INTEGER,
  db_latency_ms     INTEGER,
  error_message     TEXT,
  checked_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_health_checks_site_time
  ON public.site_health_checks(site_id, checked_at DESC);

-- =========================================================
-- 5. INVITATIONS (Client Invite List from Phone Contacts)
-- =========================================================
CREATE TABLE public.invitations (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id           UUID NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  invite_code       TEXT NOT NULL UNIQUE, -- Short code e.g. AN-7K2M
  full_name         TEXT NOT NULL,
  phone_e164        TEXT,                 -- Normalized e.g. +263778481985
  phone_raw         TEXT,
  email             TEXT,                 -- Lowercased
  party_size        INTEGER NOT NULL DEFAULT 1 CHECK (party_size BETWEEN 1 AND 20),
  plus_one_allowed  BOOLEAN NOT NULL DEFAULT FALSE,
  group_tag         TEXT,                 -- e.g. 'Family', 'Friends', 'Work'
  source            public.invite_source NOT NULL DEFAULT 'manual',
  status            public.invite_status NOT NULL DEFAULT 'not_invited',
  confirmed_guests  INTEGER NOT NULL DEFAULT 0 CHECK (confirmed_guests >= 0),
  notes             TEXT,
  invite_sent_at    TIMESTAMPTZ,
  last_reminder_at  TIMESTAMPTZ,
  reminder_count    INTEGER NOT NULL DEFAULT 0,
  archived_at       TIMESTAMPTZ,
  created_by        UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Deduplicate phones & emails per site (ignoring NULLs and archived rows)
CREATE UNIQUE INDEX idx_invitations_site_phone_unique
  ON public.invitations(site_id, phone_e164)
  WHERE phone_e164 IS NOT NULL AND archived_at IS NULL;

CREATE UNIQUE INDEX idx_invitations_site_email_unique
  ON public.invitations(site_id, lower(email))
  WHERE email IS NOT NULL AND archived_at IS NULL;

CREATE INDEX idx_invitations_site_status
  ON public.invitations(site_id, status)
  WHERE archived_at IS NULL;

CREATE TRIGGER trg_invitations_updated_at
  BEFORE UPDATE ON public.invitations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =========================================================
-- 6. RSVP SNAPSHOTS (Synced from Connected RSVP Sites)
-- =========================================================
CREATE TABLE public.rsvp_snapshots (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id           UUID NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  remote_rsvp_id    TEXT NOT NULL,
  invitation_id     UUID REFERENCES public.invitations(id) ON DELETE SET NULL,
  match_method      TEXT CHECK (match_method IN ('invite_code', 'phone', 'email', 'manual')),
  full_name         TEXT NOT NULL,
  attendance        TEXT NOT NULL CHECK (attendance IN ('accept', 'decline')),
  partner_name      TEXT,
  contact           TEXT NOT NULL,
  contact_phone_e164 TEXT,
  contact_email     TEXT,
  dietary           TEXT,
  song              TEXT,
  submitted_at      TIMESTAMPTZ NOT NULL,
  synced_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (site_id, remote_rsvp_id)
);

CREATE INDEX idx_rsvp_snapshots_site_attendance
  ON public.rsvp_snapshots(site_id, attendance);
CREATE INDEX idx_rsvp_snapshots_invitation
  ON public.rsvp_snapshots(invitation_id);

-- =========================================================
-- 7. WHATSAPP MESSAGE TEMPLATES
-- =========================================================
CREATE TABLE public.message_templates (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id           UUID NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  type              public.message_type NOT NULL,
  name              TEXT NOT NULL,
  body              TEXT NOT NULL, -- Supports {guest_name}, {couple_names}, {wedding_date}, {rsvp_deadline}, {rsvp_link}
  is_default        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_templates_site_type ON public.message_templates(site_id, type);

CREATE TRIGGER trg_templates_updated_at
  BEFORE UPDATE ON public.message_templates
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =========================================================
-- 8. WHATSAPP DISPATCH LOG
-- =========================================================
CREATE TABLE public.whatsapp_messages (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id           UUID NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  invitation_id     UUID NOT NULL REFERENCES public.invitations(id) ON DELETE CASCADE,
  message_type      public.message_type NOT NULL,
  dispatch_mode     public.dispatch_mode NOT NULL DEFAULT 'deep_link',
  delivery_status   public.delivery_status NOT NULL DEFAULT 'sent',
  recipient_phone   TEXT NOT NULL,
  message_body      TEXT NOT NULL,
  provider_msg_id   TEXT, -- Meta Cloud API message id (Phase 2)
  error_message     TEXT,
  sent_by           UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  sent_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_wa_messages_site_time
  ON public.whatsapp_messages(site_id, sent_at DESC);
CREATE INDEX idx_wa_messages_invitation
  ON public.whatsapp_messages(invitation_id);

-- =========================================================
-- 9. GUEST, TABLE & MEAL COST CALCULATOR SETTINGS
-- =========================================================
CREATE TABLE public.site_budgets (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id                  UUID NOT NULL UNIQUE REFERENCES public.sites(id) ON DELETE CASCADE,
  seats_per_table          INTEGER NOT NULL DEFAULT 8 CHECK (seats_per_table BETWEEN 2 AND 30),
  meal_cost_per_plate      NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (meal_cost_per_plate >= 0),
  kids_meal_cost           NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (kids_meal_cost >= 0),
  decor_cost_per_table     NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (decor_cost_per_table >= 0),
  currency                 TEXT NOT NULL DEFAULT 'USD',
  estimated_attendance_pct NUMERIC(5, 2) NOT NULL DEFAULT 85 CHECK (estimated_attendance_pct BETWEEN 0 AND 100),
  estimated_guests_override INTEGER CHECK (estimated_guests_override >= 0),
  contingency_pct          NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (contingency_pct BETWEEN 0 AND 100),
  venue_capacity           INTEGER CHECK (venue_capacity > 0),
  notes                    TEXT,
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_site_budgets_updated_at
  BEFORE UPDATE ON public.site_budgets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =========================================================
-- 10. MODULAR SITE CONFIG (Future-Proof Remote CMS)
-- =========================================================
CREATE TABLE public.site_configs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id           UUID NOT NULL UNIQUE REFERENCES public.sites(id) ON DELETE CASCADE,
  version           INTEGER NOT NULL DEFAULT 1,
  config_json       JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_pushed_ver   INTEGER,
  published_at      TIMESTAMPTZ,
  updated_by        UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_site_configs_updated_at
  BEFORE UPDATE ON public.site_configs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =========================================================
-- 11. AUDIT LOGS (Superadmin Actions & Security Events)
-- =========================================================
CREATE TABLE public.audit_logs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id           UUID REFERENCES public.sites(id) ON DELETE SET NULL,
  actor_id          UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action            TEXT NOT NULL, -- e.g. 'site.connect', 'rsvp.close', 'rsvp.extend', 'member.add'
  metadata          JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_site_time
  ON public.audit_logs(site_id, created_at DESC);

-- =========================================================
-- 12. KEEPALIVE (Pinged by GET /api/keepalive)
-- =========================================================
CREATE TABLE IF NOT EXISTS public.keepalive (
  id                INTEGER PRIMARY KEY,
  pinged_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.keepalive (id, pinged_at)
VALUES (1, NOW())
ON CONFLICT (id) DO UPDATE SET pinged_at = NOW();
```

---

## 3. Row Level Security (RLS) Policies

Helper functions + policies enforce tenant isolation at the database level:

```sql
-- Helper: is current user a superadmin?
CREATE OR REPLACE FUNCTION public.is_superadmin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'superadmin'
  );
$$;

-- Helper: can current user access this site?
CREATE OR REPLACE FUNCTION public.has_site_access(target_site_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_superadmin() OR EXISTS (
    SELECT 1 FROM public.site_members
    WHERE site_id = target_site_id AND user_id = auth.uid()
  );
$$;

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_health_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rsvp_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.keepalive ENABLE ROW LEVEL SECURITY;

-- Profiles
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT USING (id = auth.uid() OR public.is_superadmin());
CREATE POLICY profiles_update_admin ON public.profiles
  FOR ALL USING (public.is_superadmin());

-- Sites (clients can only read sites assigned to them; writes are superadmin-only)
CREATE POLICY sites_select ON public.sites
  FOR SELECT USING (public.has_site_access(id));
CREATE POLICY sites_write_admin ON public.sites
  FOR ALL USING (public.is_superadmin());

-- Site members
CREATE POLICY site_members_select ON public.site_members
  FOR SELECT USING (user_id = auth.uid() OR public.is_superadmin());
CREATE POLICY site_members_write_admin ON public.site_members
  FOR ALL USING (public.is_superadmin());

-- Tenant-scoped tables (full CRUD for assigned clients & superadmin)
CREATE POLICY invitations_all ON public.invitations
  FOR ALL USING (public.has_site_access(site_id))
  WITH CHECK (public.has_site_access(site_id));

CREATE POLICY rsvp_snapshots_select ON public.rsvp_snapshots
  FOR SELECT USING (public.has_site_access(site_id));

CREATE POLICY templates_all ON public.message_templates
  FOR ALL USING (public.has_site_access(site_id))
  WITH CHECK (public.has_site_access(site_id));

CREATE POLICY wa_messages_all ON public.whatsapp_messages
  FOR ALL USING (public.has_site_access(site_id))
  WITH CHECK (public.has_site_access(site_id));

CREATE POLICY site_budgets_all ON public.site_budgets
  FOR ALL USING (public.has_site_access(site_id))
  WITH CHECK (public.has_site_access(site_id));

CREATE POLICY health_checks_select ON public.site_health_checks
  FOR SELECT USING (public.has_site_access(site_id));

CREATE POLICY site_configs_select ON public.site_configs
  FOR SELECT USING (public.has_site_access(site_id));
CREATE POLICY site_configs_write_admin ON public.site_configs
  FOR ALL USING (public.is_superadmin());

CREATE POLICY audit_logs_admin ON public.audit_logs
  FOR SELECT USING (public.is_superadmin());
```

> **Note:** When your Next.js API routes connect via `ADMIN_DATABASE_URL` (the `postgres` role), they bypass RLS — **always** call `requireAuth()`, `requireSuperAdmin()`, or `requireSiteAccess(siteId)` in every Route Handler before querying.

---

## 4. Promoting the First Superadmin

1. Sign up (or invite yourself) once via Supabase Auth (**Authentication → Users**).
2. Run in **SQL Editor**:

```sql
UPDATE public.profiles
SET role = 'superadmin'
WHERE email = 'your-email@example.com';
```

---

## 5. Companion Schema Upgrade for Connected RSVP Sites (Phase 2)

Add these optional columns/tables to each RSVP site (e.g. `anesu-n-ntando-always-n-forever`) when enabling remote RSVP close/extend and modular site editing:

```sql
-- Track which invite link code submitted an RSVP (enables 100% accurate matching)
ALTER TABLE public.rsvps
  ADD COLUMN IF NOT EXISTS invite_code TEXT;

-- Stores live modular site settings pushed from wedding-dash
CREATE TABLE IF NOT EXISTS public.site_settings (
  id             INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  rsvp_is_open   BOOLEAN     NOT NULL DEFAULT TRUE,
  rsvp_deadline  TIMESTAMPTZ,
  config_json    JSONB       NOT NULL DEFAULT '{}'::jsonb,
  version        INTEGER     NOT NULL DEFAULT 1,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.site_settings (id, rsvp_is_open)
VALUES (1, TRUE)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
```

---

## 6. Encrypting `sites.admin_token_encrypted`

Format stored in `sites.admin_token_encrypted`:

```text
<base64-iv>:<base64-auth-tag>:<base64-ciphertext>
```

- Algorithm: **AES-256-GCM** using Node's built-in `crypto` module.
- Key: `ENCRYPTION_KEY` (32-byte hex string in `.env.local` / Vercel, generated via `openssl rand -hex 32`).
- Never send `admin_token_encrypted` or the decrypted token to the browser. Return `hasToken: true` and `tokenLast4: "9f3a"` in API responses instead.
