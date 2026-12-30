import { NextRequest, NextResponse } from "next/server";
import { authErrorResponse, requireSiteAccess } from "@/lib/auth";
import { getDb, type SiteRow } from "@/lib/db";
import { getSiteBudgetCalculation } from "@/lib/site-queries";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore } from "@/lib/mock/store";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const { siteId } = await ctx.params;
    await requireSiteAccess(siteId);

    if (isMockMode()) {
      const store = getMockStore();
      const s = store.sites.find((row) => row.id === siteId);
      if (!s) {
        return NextResponse.json({ error: "Site not found" }, { status: 404 });
      }
      const budget = await getSiteBudgetCalculation(siteId);
      const invites = store.invitations.filter(
        (i) => i.site_id === siteId && i.archived_at === null,
      );
      const unmatchedRsvps = store.rsvpSnapshots.filter(
        (r) => r.site_id === siteId && r.invitation_id === null,
      ).length;
      const recentHealth = store.healthChecks
        .filter((h) => h.site_id === siteId)
        .sort((a, b) => b.checked_at.localeCompare(a.checked_at))
        .slice(0, 8)
        .map((h) => ({
          id: h.id,
          check_source: h.check_source,
          site_status: h.site_status,
          site_latency_ms: h.site_latency_ms,
          db_status: h.db_status,
          db_latency_ms: h.db_latency_ms,
          error_message: h.error_message,
          checked_at: h.checked_at,
        }));

      return NextResponse.json({
        site: {
          id: s.id,
          slug: s.slug,
          name: s.name,
          coupleNames: s.couple_names,
          weddingDate: s.wedding_date,
          baseUrl: s.base_url,
          rsvpIsOpen: s.rsvp_is_open,
          rsvpDeadline: s.rsvp_deadline,
          siteStatus: s.site_status,
          dbStatus: s.db_status,
          siteLatencyMs: s.site_latency_ms,
          dbLatencyMs: s.db_latency_ms,
          lastCheckedAt: s.last_checked_at,
          lastRsvpSyncAt: s.last_rsvp_sync_at,
        },
        counts: {
          totalInvitations: invites.length,
          accepted: invites.filter((i) => i.status === "accepted").length,
          declined: invites.filter((i) => i.status === "declined").length,
          pending: invites.filter((i) => i.status === "pending").length,
          notInvited: invites.filter((i) => i.status === "not_invited").length,
          unmatchedRsvps,
        },
        budget,
        recentHealth,
      });
    }

    const sql = getDb();

    const siteRows = await sql<SiteRow[]>`
      SELECT * FROM public.sites WHERE id = ${siteId} LIMIT 1
    `;
    if (siteRows.length === 0) {
      return NextResponse.json({ error: "Site not found" }, { status: 404 });
    }
    const s = siteRows[0];

    const [budget, inviteCounts, unmatchedRows, recentHealth] = await Promise.all([
      getSiteBudgetCalculation(siteId),
      sql<
        {
          total: string;
          accepted: string;
          declined: string;
          pending: string;
          not_invited: string;
        }[]
      >`
        SELECT
          COUNT(*)::text AS total,
          COUNT(*) FILTER (WHERE status = 'accepted')::text AS accepted,
          COUNT(*) FILTER (WHERE status = 'declined')::text AS declined,
          COUNT(*) FILTER (WHERE status = 'pending')::text AS pending,
          COUNT(*) FILTER (WHERE status = 'not_invited')::text AS not_invited
        FROM public.invitations
        WHERE site_id = ${siteId} AND archived_at IS NULL
      `,
      sql<{ count: string }[]>`
        SELECT COUNT(*)::text AS count
        FROM public.rsvp_snapshots
        WHERE site_id = ${siteId} AND invitation_id IS NULL
      `,
      sql`
        SELECT id, check_source, site_status, site_latency_ms, db_status, db_latency_ms, error_message, checked_at
        FROM public.site_health_checks
        WHERE site_id = ${siteId}
        ORDER BY checked_at DESC
        LIMIT 8
      `,
    ]);

    const c = inviteCounts[0];

    return NextResponse.json({
      site: {
        id: s.id,
        slug: s.slug,
        name: s.name,
        coupleNames: s.couple_names,
        weddingDate: s.wedding_date,
        baseUrl: s.base_url,
        rsvpIsOpen: s.rsvp_is_open,
        rsvpDeadline: s.rsvp_deadline,
        siteStatus: s.site_status,
        dbStatus: s.db_status,
        siteLatencyMs: s.site_latency_ms,
        dbLatencyMs: s.db_latency_ms,
        lastCheckedAt: s.last_checked_at,
        lastRsvpSyncAt: s.last_rsvp_sync_at,
      },
      counts: {
        totalInvitations: Number(c?.total ?? 0),
        accepted: Number(c?.accepted ?? 0),
        declined: Number(c?.declined ?? 0),
        pending: Number(c?.pending ?? 0),
        notInvited: Number(c?.not_invited ?? 0),
        unmatchedRsvps: Number(unmatchedRows[0]?.count ?? 0),
      },
      budget,
      recentHealth,
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}
