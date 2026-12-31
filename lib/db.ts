import postgres from "postgres";

const globalForDb = globalThis as typeof globalThis & {
  __weddingDashSql?: ReturnType<typeof postgres>;
};

export function hasAdminDbConfig(): boolean {
  return Boolean((process.env.ADMIN_DATABASE_URL ?? "").trim());
}

export function getDb() {
  if (!globalForDb.__weddingDashSql) {
    const raw = process.env.ADMIN_DATABASE_URL ?? "";
    const url = raw
      .replace(/^ADMIN_DATABASE_URL=/, "")
      .replace(/^"|"$/g, "")
      .replace(/^'|'$/g, "")
      .trim();

    if (!url) {
      throw new Error("ADMIN_DATABASE_URL is not configured.");
    }

    globalForDb.__weddingDashSql = postgres(url, {
      ssl: { rejectUnauthorized: false },
      max: 3,
      prepare: false,
      // Disable extended-query pipelining: Supabase Transaction Pooler (Supavisor)
      // hangs concurrent Promise.all queries when pipelining is enabled (postgres v4 defaults to 100).
      max_pipeline: 1,
      connect_timeout: 10,
      idle_timeout: 20,
    });
  }
  return globalForDb.__weddingDashSql;
}

export async function keepAlive(): Promise<void> {
  const sql = getDb();
  await sql`
    INSERT INTO public.keepalive (id, pinged_at)
    VALUES (1, NOW())
    ON CONFLICT (id) DO UPDATE SET pinged_at = NOW()
  `;
}

export type UserRole = "superadmin" | "client";
export type HealthStatus = "online" | "degraded" | "offline" | "unknown";
export type InviteStatus = "not_invited" | "pending" | "accepted" | "declined";
export type InviteSource = "contact_picker" | "vcard" | "csv" | "manual";
export type MessageType = "invitation" | "reminder" | "update";

export interface ProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  created_at: string;
}

export interface SiteRow {
  id: string;
  slug: string;
  name: string;
  couple_names: string;
  wedding_date: string | null;
  base_url: string;
  ping_path: string;
  keepalive_path: string;
  rsvp_path: string;
  config_path: string;
  admin_token_encrypted: string;
  rsvp_is_open: boolean;
  rsvp_deadline: string | null;
  is_active: boolean;
  site_status: HealthStatus;
  db_status: HealthStatus;
  site_latency_ms: number | null;
  db_latency_ms: number | null;
  last_checked_at: string | null;
  last_rsvp_sync_at: string | null;
  last_error: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface InvitationRow {
  id: string;
  site_id: string;
  invite_code: string;
  full_name: string;
  phone_e164: string | null;
  phone_raw: string | null;
  email: string | null;
  party_size: number;
  plus_one_allowed: boolean;
  group_tag: string | null;
  source: InviteSource;
  status: InviteStatus;
  confirmed_guests: number;
  notes: string | null;
  invite_sent_at: string | null;
  last_reminder_at: string | null;
  reminder_count: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SiteBudgetRow {
  id: string;
  site_id: string;
  seats_per_table: number;
  meal_cost_per_plate: string;
  kids_meal_cost: string;
  decor_cost_per_table: string;
  currency: string;
  estimated_attendance_pct: string;
  estimated_guests_override: number | null;
  contingency_pct: string;
  venue_capacity: number | null;
  notes: string | null;
  updated_at: string;
}
