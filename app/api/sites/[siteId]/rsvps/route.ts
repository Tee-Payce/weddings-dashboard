import { NextRequest, NextResponse } from "next/server";
import { authErrorResponse, requireSiteAccess } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore } from "@/lib/mock/store";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const { siteId } = await ctx.params;
    await requireSiteAccess(siteId);
    const matched = req.nextUrl.searchParams.get("matched") ?? "all";

    if (isMockMode()) {
      const store = getMockStore();
      const rows = store.rsvpSnapshots
        .filter((r) => r.site_id === siteId)
        .filter((r) => {
          if (matched === "true") return r.invitation_id !== null;
          if (matched === "false") return r.invitation_id === null;
          return true;
        })
        .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at))
        .map((r) => {
          const inv = r.invitation_id
            ? store.invitations.find((i) => i.id === r.invitation_id)
            : undefined;
          return {
            ...r,
            invitation_name: inv?.full_name ?? null,
            invitation_code: inv?.invite_code ?? null,
          };
        });
      return NextResponse.json({ rsvps: rows });
    }

    const sql = getDb();

    const rows = await sql`
      SELECT
        r.*,
        i.full_name AS invitation_name,
        i.invite_code AS invitation_code
      FROM public.rsvp_snapshots r
      LEFT JOIN public.invitations i ON i.id = r.invitation_id
      WHERE r.site_id = ${siteId}
        AND (
          ${matched} = 'all'
          OR (${matched} = 'true' AND r.invitation_id IS NOT NULL)
          OR (${matched} = 'false' AND r.invitation_id IS NULL)
        )
      ORDER BY r.submitted_at DESC
    `;

    return NextResponse.json({ rsvps: rows });
  } catch (err) {
    return authErrorResponse(err);
  }
}
