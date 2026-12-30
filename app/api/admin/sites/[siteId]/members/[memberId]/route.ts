import { NextRequest, NextResponse } from "next/server";
import { authErrorResponse, logAudit, requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore } from "@/lib/mock/store";

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ siteId: string; memberId: string }> },
) {
  try {
    const user = await requireSuperAdmin();
    const { siteId, memberId } = await ctx.params;

    if (isMockMode()) {
      const store = getMockStore();
      store.siteMembers = store.siteMembers.filter(
        (m) => !(m.id === memberId && m.site_id === siteId),
      );
      await logAudit(user.userId, siteId, "member.remove", { memberId });
      return NextResponse.json({ ok: true });
    }

    const sql = getDb();

    await sql`
      DELETE FROM public.site_members
      WHERE id = ${memberId} AND site_id = ${siteId}
    `;

    await logAudit(user.userId, siteId, "member.remove", { memberId });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return authErrorResponse(err);
  }
}
