import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authErrorResponse, requireSiteAccess } from "@/lib/auth";
import { getDb, type InvitationRow } from "@/lib/db";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore, newMockId } from "@/lib/mock/store";

const schema = z.object({
  invitationId: z.string().uuid(),
  messageType: z.enum(["invitation", "reminder", "update"]),
  messageBody: z.string().trim().min(1).max(2000),
});

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const { siteId } = await ctx.params;
    const user = await requireSiteAccess(siteId);
    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", issues: parsed.error.issues },
        { status: 422 },
      );
    }

    if (isMockMode()) {
      const store = getMockStore();
      const inv = store.invitations.find(
        (i) => i.id === parsed.data.invitationId && i.site_id === siteId,
      );
      if (!inv) {
        return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
      }
      const now = new Date().toISOString();
      store.whatsappMessages.unshift({
        id: newMockId(),
        site_id: siteId,
        invitation_id: inv.id,
        message_type: parsed.data.messageType,
        dispatch_mode: "deep_link",
        delivery_status: "sent",
        recipient_phone: inv.phone_e164 ?? inv.phone_raw ?? "unknown",
        message_body: parsed.data.messageBody,
        sent_by: user.userId,
        created_at: now,
      });

      if (parsed.data.messageType === "invitation") {
        if (inv.status === "not_invited") inv.status = "pending";
        if (!inv.invite_sent_at) inv.invite_sent_at = now;
      } else if (parsed.data.messageType === "reminder") {
        inv.reminder_count += 1;
        inv.last_reminder_at = now;
      }
      inv.updated_at = now;
      return NextResponse.json({ ok: true });
    }

    const sql = getDb();
    const rows = await sql<InvitationRow[]>`
      SELECT * FROM public.invitations
      WHERE id = ${parsed.data.invitationId} AND site_id = ${siteId}
      LIMIT 1
    `;
    if (rows.length === 0) {
      return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
    }
    const inv = rows[0];

    await sql`
      INSERT INTO public.whatsapp_messages (
        site_id, invitation_id, message_type, dispatch_mode,
        delivery_status, recipient_phone, message_body, sent_by
      )
      VALUES (
        ${siteId}, ${inv.id}, ${parsed.data.messageType}, 'deep_link',
        'sent', ${inv.phone_e164 ?? inv.phone_raw ?? "unknown"}, ${parsed.data.messageBody}, ${user.userId}
      )
    `;

    if (parsed.data.messageType === "invitation") {
      await sql`
        UPDATE public.invitations
        SET
          status = CASE WHEN status = 'not_invited' THEN 'pending'::public.invite_status ELSE status END,
          invite_sent_at = COALESCE(invite_sent_at, NOW())
        WHERE id = ${inv.id}
      `;
    } else if (parsed.data.messageType === "reminder") {
      await sql`
        UPDATE public.invitations
        SET
          reminder_count = reminder_count + 1,
          last_reminder_at = NOW()
        WHERE id = ${inv.id}
      `;
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return authErrorResponse(err);
  }
}
