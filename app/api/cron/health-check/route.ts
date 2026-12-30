import { NextRequest, NextResponse } from "next/server";
import { safeCompare } from "@/lib/crypto";
import { getDb, hasAdminDbConfig, type SiteRow } from "@/lib/db";
import { checkRemoteSiteHealth } from "@/lib/site-connector";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore, newMockId } from "@/lib/mock/store";

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET ?? "";
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

  if (!isMockMode() && (!cronSecret || !token || !safeCompare(token, cronSecret))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (isMockMode() && cronSecret && (!token || !safeCompare(token, cronSecret))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (isMockMode()) {
    const store = getMockStore();
    const sites = store.sites.filter((s) => s.is_active);
    const checkedAt = new Date().toISOString();
    let online = 0;
    let degraded = 0;
    let offline = 0;

    for (const site of sites) {
      const res = await checkRemoteSiteHealth(site);
      if (res.siteStatus === "online" && res.dbStatus === "online") online++;
      else if (res.siteStatus === "offline" || res.dbStatus === "offline") offline++;
      else degraded++;

      store.healthChecks.unshift({
        id: newMockId(),
        site_id: site.id,
        check_source: "cron",
        site_status: res.siteStatus,
        site_http_code: res.siteHttpCode,
        site_latency_ms: res.siteLatencyMs,
        db_status: res.dbStatus,
        db_http_code: res.dbHttpCode,
        db_latency_ms: res.dbLatencyMs,
        error_message: res.errorMessage,
        checked_at: checkedAt,
      });
      site.site_status = res.siteStatus;
      site.db_status = res.dbStatus;
      site.site_latency_ms = res.siteLatencyMs;
      site.db_latency_ms = res.dbLatencyMs;
      site.last_checked_at = checkedAt;
      site.last_error = res.errorMessage;
      site.updated_at = checkedAt;
    }

    return NextResponse.json({
      checked: sites.length,
      online,
      degraded,
      offline,
      checkedAt,
    });
  }

  if (!hasAdminDbConfig()) {
    return NextResponse.json(
      { error: "ADMIN_DATABASE_URL is not configured" },
      { status: 503 },
    );
  }

  const sql = getDb();
  const sites = await sql<SiteRow[]>`
    SELECT * FROM public.sites WHERE is_active = TRUE
  `;

  const checkedAt = new Date().toISOString();
  let online = 0;
  let degraded = 0;
  let offline = 0;

  await Promise.allSettled(
    sites.map(async (site) => {
      const res = await checkRemoteSiteHealth(site);
      if (res.siteStatus === "online" && res.dbStatus === "online") online++;
      else if (res.siteStatus === "offline" || res.dbStatus === "offline") offline++;
      else degraded++;

      await Promise.all([
        sql`
          INSERT INTO public.site_health_checks (
            site_id, check_source, site_status, site_http_code, site_latency_ms,
            db_status, db_http_code, db_latency_ms, error_message, checked_at
          )
          VALUES (
            ${site.id}, 'cron', ${res.siteStatus}, ${res.siteHttpCode}, ${res.siteLatencyMs},
            ${res.dbStatus}, ${res.dbHttpCode}, ${res.dbLatencyMs}, ${res.errorMessage}, ${checkedAt}
          )
        `,
        sql`
          UPDATE public.sites
          SET
            site_status = ${res.siteStatus},
            db_status = ${res.dbStatus},
            site_latency_ms = ${res.siteLatencyMs},
            db_latency_ms = ${res.dbLatencyMs},
            last_checked_at = ${checkedAt},
            last_error = ${res.errorMessage}
          WHERE id = ${site.id}
        `,
      ]);
    }),
  );

  return NextResponse.json({
    checked: sites.length,
    online,
    degraded,
    offline,
    checkedAt,
  });
}
