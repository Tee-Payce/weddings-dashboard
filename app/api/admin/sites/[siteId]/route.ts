import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authErrorResponse, logAudit, requireSuperAdmin } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { getDb, type SiteRow } from "@/lib/db";
import { validateRemoteBaseUrl } from "@/lib/site-connector";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore } from "@/lib/mock/store";

const updateSiteSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  coupleNames: z.string().trim().min(2).max(160).optional(),
  weddingDate: z.string().trim().nullable().optional(),
  baseUrl: z.string().trim().min(8).optional(),
  pingPath: z.string().trim().optional(),
  keepalivePath: z.string().trim().optional(),
  rsvpPath: z.string().trim().optional(),
  configPath: z.string().trim().optional(),
  adminToken: z.string().trim().min(4).optional(),
  isActive: z.boolean().optional(),
});

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    await requireSuperAdmin();
    const { siteId } = await ctx.params;

    if (isMockMode()) {
      const store = getMockStore();
      const s = store.sites.find((row) => row.id === siteId);
      if (!s) {
        return NextResponse.json({ error: "Site not found" }, { status: 404 });
      }
      const healthChecks = store.healthChecks
        .filter((h) => h.site_id === siteId)
        .sort((a, b) => b.checked_at.localeCompare(a.checked_at))
        .slice(0, 20)
        .map((h) => ({
          id: h.id,
          check_source: h.check_source,
          site_status: h.site_status,
          site_http_code: h.site_http_code,
          site_latency_ms: h.site_latency_ms,
          db_status: h.db_status,
          db_http_code: h.db_http_code,
          db_latency_ms: h.db_latency_ms,
          error_message: h.error_message,
          checked_at: h.checked_at,
        }));
      const members = store.siteMembers
        .filter((m) => m.site_id === siteId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((m) => {
          const p = store.profiles.find((pr) => pr.id === m.user_id);
          return {
            id: m.id,
            member_role: m.member_role,
            can_edit_config: m.can_edit_config,
            created_at: m.created_at,
            user_id: p?.id ?? m.user_id,
            email: p?.email ?? "",
            full_name: p?.full_name ?? null,
          };
        });

      return NextResponse.json({
        site: {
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
        },
        healthChecks,
        members,
      });
    }

    const sql = getDb();

    const rows = await sql<SiteRow[]>`
      SELECT * FROM public.sites WHERE id = ${siteId} LIMIT 1
    `;
    if (rows.length === 0) {
      return NextResponse.json({ error: "Site not found" }, { status: 404 });
    }
    const s = rows[0];

    const [healthChecks, members] = await Promise.all([
      sql`
        SELECT id, check_source, site_status, site_http_code, site_latency_ms,
               db_status, db_http_code, db_latency_ms, error_message, checked_at
        FROM public.site_health_checks
        WHERE site_id = ${siteId}
        ORDER BY checked_at DESC
        LIMIT 20
      `,
      sql`
        SELECT m.id, m.member_role, m.can_edit_config, m.created_at,
               p.id AS user_id, p.email, p.full_name
        FROM public.site_members m
        JOIN public.profiles p ON p.id = m.user_id
        WHERE m.site_id = ${siteId}
        ORDER BY m.created_at DESC
      `,
    ]);

    return NextResponse.json({
      site: {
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
      },
      healthChecks,
      members,
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const user = await requireSuperAdmin();
    const { siteId } = await ctx.params;
    const body = await req.json().catch(() => null);
    const parsed = updateSiteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", issues: parsed.error.issues },
        { status: 422 },
      );
    }

    const d = parsed.data;

    if (isMockMode()) {
      const store = getMockStore();
      const cur = store.sites.find((row) => row.id === siteId);
      if (!cur) {
        return NextResponse.json({ error: "Site not found" }, { status: 404 });
      }
      if (d.baseUrl) {
        try {
          cur.base_url = validateRemoteBaseUrl(d.baseUrl);
        } catch (e) {
          return NextResponse.json(
            { error: e instanceof Error ? e.message : "Invalid site URL" },
            { status: 422 },
          );
        }
      }
      if (d.name !== undefined) cur.name = d.name;
      if (d.coupleNames !== undefined) cur.couple_names = d.coupleNames;
      if (d.weddingDate !== undefined) {
        cur.wedding_date = d.weddingDate ? new Date(d.weddingDate).toISOString() : null;
      }
      if (d.pingPath !== undefined) cur.ping_path = d.pingPath;
      if (d.keepalivePath !== undefined) cur.keepalive_path = d.keepalivePath;
      if (d.rsvpPath !== undefined) cur.rsvp_path = d.rsvpPath;
      if (d.configPath !== undefined) cur.config_path = d.configPath;
      if (d.adminToken) cur.admin_token_encrypted = encryptSecret(d.adminToken);
      if (d.isActive !== undefined) cur.is_active = d.isActive;
      cur.updated_at = new Date().toISOString();

      await logAudit(user.userId, siteId, "site.update", {
        rotatedToken: Boolean(d.adminToken),
      });
      return NextResponse.json({ ok: true, id: cur.id });
    }

    const sql = getDb();
    const existing = await sql<SiteRow[]>`
      SELECT * FROM public.sites WHERE id = ${siteId} LIMIT 1
    `;
    if (existing.length === 0) {
      return NextResponse.json({ error: "Site not found" }, { status: 404 });
    }
    const cur = existing[0];

    let nextBaseUrl = cur.base_url;
    if (d.baseUrl) {
      try {
        nextBaseUrl = validateRemoteBaseUrl(d.baseUrl);
      } catch (e) {
        return NextResponse.json(
          { error: e instanceof Error ? e.message : "Invalid site URL" },
          { status: 422 },
        );
      }
    }

    const nextToken = d.adminToken ? encryptSecret(d.adminToken) : cur.admin_token_encrypted;
    const nextWeddingDate =
      d.weddingDate === undefined
        ? cur.wedding_date
        : d.weddingDate
          ? new Date(d.weddingDate).toISOString()
          : null;

    const updated = await sql<SiteRow[]>`
      UPDATE public.sites
      SET
        name = ${d.name ?? cur.name},
        couple_names = ${d.coupleNames ?? cur.couple_names},
        wedding_date = ${nextWeddingDate},
        base_url = ${nextBaseUrl},
        ping_path = ${d.pingPath ?? cur.ping_path},
        keepalive_path = ${d.keepalivePath ?? cur.keepalive_path},
        rsvp_path = ${d.rsvpPath ?? cur.rsvp_path},
        config_path = ${d.configPath ?? cur.config_path},
        admin_token_encrypted = ${nextToken},
        is_active = ${d.isActive ?? cur.is_active}
      WHERE id = ${siteId}
      RETURNING *
    `;

    await logAudit(user.userId, siteId, "site.update", {
      rotatedToken: Boolean(d.adminToken),
    });

    return NextResponse.json({ ok: true, id: updated[0].id });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function DELETE(
  req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const user = await requireSuperAdmin();
    const { siteId } = await ctx.params;
    const hard = req.nextUrl.searchParams.get("hard") === "true";

    if (isMockMode()) {
      const store = getMockStore();
      if (hard) {
        store.sites = store.sites.filter((s) => s.id !== siteId);
        await logAudit(user.userId, null, "site.delete_hard", { siteId });
      } else {
        const s = store.sites.find((row) => row.id === siteId);
        if (s) s.is_active = false;
        await logAudit(user.userId, siteId, "site.deactivate", {});
      }
      return NextResponse.json({ ok: true });
    }

    const sql = getDb();

    if (hard) {
      await sql`DELETE FROM public.sites WHERE id = ${siteId}`;
      await logAudit(user.userId, null, "site.delete_hard", { siteId });
    } else {
      await sql`UPDATE public.sites SET is_active = FALSE WHERE id = ${siteId}`;
      await logAudit(user.userId, siteId, "site.deactivate", {});
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return authErrorResponse(err);
  }
}
