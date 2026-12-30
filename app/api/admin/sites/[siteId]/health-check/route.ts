import { NextRequest, NextResponse } from "next/server";
import { authErrorResponse, requireSuperAdmin } from "@/lib/auth";
import { getDb, type SiteRow } from "@/lib/db";
import { checkRemoteSiteHealth } from "@/lib/site-connector";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore, newMockId } from "@/lib/mock/store";

export async function POST(
  _req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    await requireSuperAdmin();
    const { siteId } = await ctx.params;

    if (isMockMode()) {
      const store = getMockStore();
      const site = store.sites.find((s) => s.id === siteId);
      if (!site) {
        return NextResponse.json({ error: "Site not found" }, { status: 404 });
      }
      const result = await checkRemoteSiteHealth(site);
      const checkedAt = new Date().toISOString();
      store.healthChecks.unshift({
        id: newMockId(),
        site_id: siteId,
        check_source: "manual",
        site_status: result.siteStatus,
        site_http_code: result.siteHttpCode,
        site_latency_ms: result.siteLatencyMs,
        db_status: result.dbStatus,
        db_http_code: result.dbHttpCode,
        db_latency_ms: result.dbLatencyMs,
        error_message: result.errorMessage,
        checked_at: checkedAt,
      });
      site.site_status = result.siteStatus;
      site.db_status = result.dbStatus;
      site.site_latency_ms = result.siteLatencyMs;
      site.db_latency_ms = result.dbLatencyMs;
      site.last_checked_at = checkedAt;
      site.last_error = result.errorMessage;
      site.updated_at = checkedAt;
      return NextResponse.json({ ...result, checkedAt });
    }

    const sql = getDb();

    const rows = await sql<SiteRow[]>`
      SELECT * FROM public.sites WHERE id = ${siteId} LIMIT 1
    `;
    if (rows.length === 0) {
      return NextResponse.json({ error: "Site not found" }, { status: 404 });
    }

    const result = await checkRemoteSiteHealth(rows[0]);
    const checkedAt = new Date().toISOString();

    await Promise.all([
      sql`
        INSERT INTO public.site_health_checks (
          site_id, check_source, site_status, site_http_code, site_latency_ms,
          db_status, db_http_code, db_latency_ms, error_message, checked_at
        )
        VALUES (
          ${siteId}, 'manual', ${result.siteStatus}, ${result.siteHttpCode}, ${result.siteLatencyMs},
          ${result.dbStatus}, ${result.dbHttpCode}, ${result.dbLatencyMs}, ${result.errorMessage}, ${checkedAt}
        )
      `,
      sql`
        UPDATE public.sites
        SET
          site_status = ${result.siteStatus},
          db_status = ${result.dbStatus},
          site_latency_ms = ${result.siteLatencyMs},
          db_latency_ms = ${result.dbLatencyMs},
          last_checked_at = ${checkedAt},
          last_error = ${result.errorMessage}
        WHERE id = ${siteId}
      `,
    ]);

    return NextResponse.json({ ...result, checkedAt });
  } catch (err) {
    return authErrorResponse(err);
  }
}
