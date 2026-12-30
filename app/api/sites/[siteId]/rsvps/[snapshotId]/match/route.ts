import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authErrorResponse, requireSiteAccess } from "@/lib/auth";
import { getDb, type InvitationRow } from "@/lib/db";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore } from "@/lib/mock/store";

const schema = z.object({
  invitationId: z.string().uuid(),
});

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ siteId: string; snapshotId: string }> },
) {
  try {
    const { siteId, snapshotId } = await ctx.params;
    await requireSiteAccess(siteId);
    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Valid invitationId required" }, { status: 422 });
    }

    if (isMockMode()) {
      const store = getMockStore();
      const snap = store.rsvpSnapshots.find(
        (s) => s.id === snapshotId && s.site_id === siteId,
      );
      const inv = store.invitations.find(
        (i) => i.id === parsed.data.invitationId && i.site_id === siteId,
      );
      if (!snap || !inv) {
        return NextResponse.json({ error: "Snapshot or invitation not found" }, { status: 404 });
      }
      const status = snap.attendance === "decline" ? "declined" : "accepted";
      const confirmed =
        status === "accepted"
          ? snap.partner_name
            ? Math.max(2, inv.party_size)
            : Math.max(1, inv.party_size)
          : 0;
      snap.invitation_id = inv.id;
      snap.match_method = "manual";
      inv.status = status;
      inv.confirmed_guests = confirmed;
      inv.updated_at = new Date().toISOString();
      return NextResponse.json({ ok: true, status, confirmedGuests: confirmed });
    }

    const sql = getDb();
    const [snapshots, invites] = await Promise.all([
      sql<{ id: string; attendance: string; partner_name: string | null }[]>`
        SELECT id, attendance, partner_name FROM public.rsvp_snapshots
        WHERE id = ${snapshotId} AND site_id = ${siteId} LIMIT 1
      `,
      sql<InvitationRow[]>`
        SELECT * FROM public.invitations
        WHERE id = ${parsed.data.invitationId} AND site_id = ${siteId} LIMIT 1
      `,
    ]);

    if (snapshots.length === 0 || invites.length === 0) {
      return NextResponse.json({ error: "Snapshot or invitation not found" }, { status: 404 });
    }

    const snap = snapshots[0];
    const inv = invites[0];
    const status = snap.attendance === "decline" ? "declined" : "accepted";
    const confirmed =
      status === "accepted"
        ? snap.partner_name
          ? Math.max(2, inv.party_size)
          : Math.max(1, inv.party_size)
        : 0;

    await Promise.all([
      sql`
        UPDATE public.rsvp_snapshots
        SET invitation_id = ${inv.id}, match_method = 'manual'
        WHERE id = ${snapshotId}
      `,
      sql`
        UPDATE public.invitations
        SET status = ${status}, confirmed_guests = ${confirmed}
        WHERE id = ${inv.id}
      `,
    ]);

    return NextResponse.json({ ok: true, status, confirmedGuests: confirmed });
  } catch (err) {
    return authErrorResponse(err);
  }
}
