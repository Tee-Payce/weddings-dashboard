import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authErrorResponse, logAudit, requireSuperAdmin } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { getDb, type SiteRow } from "@/lib/db";
import { validateRemoteBaseUrl } from "@/lib/site-connector";
import { slugify } from "@/lib/utils";
import {
  DEFAULT_INVITATION_TEMPLATE,
  DEFAULT_REMINDER_TEMPLATE,
} from "@/lib/whatsapp";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore, newMockId, seedMockSiteDefaults } from "@/lib/mock/store";

const createSiteSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z.string().trim().min(2).max(60).optional(),
  coupleNames: z.string().trim().min(2).max(160),
  weddingDate: z.string().trim().optional().nullable(),
  rsvpDeadline: z.string().trim().optional().nullable(),
  baseUrl: z.string().trim().min(8),
  pingPath: z.string().trim().default("/api/ping"),
  keepalivePath: z.string().trim().default("/api/keepalive"),
  rsvpPath: z.string().trim().default("/api/rsvp"),
  configPath: z.string().trim().default("/api/admin/config"),
  adminToken: z.string().trim().min(4, "Admin token is required"),
});

function serializeSite(s: SiteRow) {
  return {
    id: s.id,
    slug: s.slug,
    name: s.name,
    coupleNames: s.couple_names,
    weddingDate: s.wedding_date,
    baseUrl: s.base_url,
    pingPath: s.ping_path,
    keepalivePath: s.keepalive_path,
    rsvpPath: s.rsvp_path,
    configPath: s.config_path,
    rsvpIsOpen: s.rsvp_is_open,
    rsvpDeadline: s.rsvp_deadline,
    isActive: s.is_active,
    siteStatus: s.site_status,
    dbStatus: s.db_status,
    siteLatencyMs: s.site_latency_ms,
    dbLatencyMs: s.db_latency_ms,
    lastCheckedAt: s.last_checked_at,
    lastRsvpSyncAt: s.last_rsvp_sync_at,
    lastError: s.last_error,
    hasToken: Boolean(s.admin_token_encrypted),
    createdAt: s.created_at,
  };
}

export async function GET() {
  try {
    await requireSuperAdmin();

    if (isMockMode()) {
      const store = getMockStore();
      const sites = [...store.sites].sort((a, b) =>
        b.created_at.localeCompare(a.created_at),
      );
      return NextResponse.json({
        sites: sites.map((s) => {
          const siteInvites = store.invitations.filter(
            (i) => i.site_id === s.id && i.archived_at === null,
          );
          return {
            ...serializeSite(s),
            counts: {
              invited: siteInvites.length,
              accepted: siteInvites.filter((i) => i.status === "accepted").length,
              declined: siteInvites.filter((i) => i.status === "declined").length,
              pending: siteInvites.filter((i) => i.status === "pending").length,
              notInvited: siteInvites.filter((i) => i.status === "not_invited").length,
            },
          };
        }),
      });
    }

    const sql = getDb();

    const sites = await sql<SiteRow[]>`
      SELECT * FROM public.sites ORDER BY created_at DESC
    `;

    const countsRows = await sql<
      {
        site_id: string;
        invited: string;
        accepted: string;
        declined: string;
        pending: string;
        not_invited: string;
      }[]
    >`
      SELECT
        site_id,
        COUNT(*)::text AS invited,
        COUNT(*) FILTER (WHERE status = 'accepted')::text AS accepted,
        COUNT(*) FILTER (WHERE status = 'declined')::text AS declined,
        COUNT(*) FILTER (WHERE status = 'pending')::text AS pending,
        COUNT(*) FILTER (WHERE status = 'not_invited')::text AS not_invited
      FROM public.invitations
      WHERE archived_at IS NULL
      GROUP BY site_id
    `;

    const countMap = new Map(countsRows.map((c) => [c.site_id, c]));

    return NextResponse.json({
      sites: sites.map((s) => {
        const c = countMap.get(s.id);
        return {
          ...serializeSite(s),
          counts: {
            invited: Number(c?.invited ?? 0),
            accepted: Number(c?.accepted ?? 0),
            declined: Number(c?.declined ?? 0),
            pending: Number(c?.pending ?? 0),
            notInvited: Number(c?.not_invited ?? 0),
          },
        };
      }),
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireSuperAdmin();
    const body = await req.json().catch(() => null);
    const parsed = createSiteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", issues: parsed.error.issues },
        { status: 422 },
      );
    }

    const d = parsed.data;
    let baseUrl: string;
    try {
      baseUrl = validateRemoteBaseUrl(d.baseUrl);
    } catch (e) {
      return NextResponse.json(
        { error: e instanceof Error ? e.message : "Invalid site URL" },
        { status: 422 },
      );
    }

    const slug = slugify(d.slug || d.name);
    if (!slug) {
      return NextResponse.json({ error: "Could not derive a valid slug" }, { status: 422 });
    }

    let encryptedToken: string;
    try {
      encryptedToken = encryptSecret(d.adminToken);
    } catch (e) {
      return NextResponse.json(
        { error: e instanceof Error ? e.message : "Encryption configuration error" },
        { status: 503 },
      );
    }

    const weddingDate = d.weddingDate ? new Date(d.weddingDate).toISOString() : null;
    const rsvpDeadline = d.rsvpDeadline ? new Date(d.rsvpDeadline).toISOString() : null;

    if (isMockMode()) {
      const store = getMockStore();
      if (store.sites.some((s) => s.slug === slug)) {
        return NextResponse.json(
          { error: `A site with slug "${slug}" already exists` },
          { status: 409 },
        );
      }
      const now = new Date().toISOString();
      const site: SiteRow = {
        id: newMockId(),
        slug,
        name: d.name,
        couple_names: d.coupleNames,
        wedding_date: weddingDate,
        base_url: baseUrl,
        ping_path: d.pingPath,
        keepalive_path: d.keepalivePath,
        rsvp_path: d.rsvpPath,
        config_path: d.configPath,
        admin_token_encrypted: encryptedToken,
        rsvp_is_open: true,
        rsvp_deadline: rsvpDeadline,
        is_active: true,
        site_status: "unknown",
        db_status: "unknown",
        site_latency_ms: null,
        db_latency_ms: null,
        last_checked_at: null,
        last_rsvp_sync_at: null,
        last_error: null,
        created_by: user.userId,
        created_at: now,
        updated_at: now,
      };
      store.sites.push(site);
      seedMockSiteDefaults(site.id);
      await logAudit(user.userId, site.id, "site.connect", { slug, baseUrl });
      return NextResponse.json({ site: serializeSite(site) }, { status: 201 });
    }

    const sql = getDb();
    const existing = await sql<{ id: string }[]>`
      SELECT id FROM public.sites WHERE slug = ${slug} LIMIT 1
    `;
    if (existing.length > 0) {
      return NextResponse.json(
        { error: `A site with slug "${slug}" already exists` },
        { status: 409 },
      );
    }

    const inserted = await sql<SiteRow[]>`
      INSERT INTO public.sites (
        slug, name, couple_names, wedding_date, rsvp_deadline,
        base_url, ping_path, keepalive_path, rsvp_path, config_path,
        admin_token_encrypted, created_by
      )
      VALUES (
        ${slug}, ${d.name}, ${d.coupleNames}, ${weddingDate}, ${rsvpDeadline},
        ${baseUrl}, ${d.pingPath}, ${d.keepalivePath}, ${d.rsvpPath}, ${d.configPath},
        ${encryptedToken}, ${user.userId}
      )
      RETURNING *
    `;

    const site = inserted[0];

    // Seed default budget, config, and WhatsApp templates for this site
    await Promise.all([
      sql`
        INSERT INTO public.site_budgets (site_id) VALUES (${site.id})
        ON CONFLICT (site_id) DO NOTHING
      `,
      sql`
        INSERT INTO public.site_configs (site_id, config_json)
        VALUES (${site.id}, '{}'::jsonb)
        ON CONFLICT (site_id) DO NOTHING
      `,
      sql`
        INSERT INTO public.message_templates (site_id, type, name, body, is_default)
        VALUES
          (${site.id}, 'invitation', 'Default Invitation', ${DEFAULT_INVITATION_TEMPLATE}, TRUE),
          (${site.id}, 'reminder', 'Default Pending Reminder', ${DEFAULT_REMINDER_TEMPLATE}, TRUE)
      `,
    ]);

    await logAudit(user.userId, site.id, "site.connect", { slug, baseUrl });

    return NextResponse.json({ site: serializeSite(site) }, { status: 201 });
  } catch (err) {
    return authErrorResponse(err);
  }
}
