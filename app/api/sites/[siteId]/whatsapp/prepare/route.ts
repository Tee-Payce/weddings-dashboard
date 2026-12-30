import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authErrorResponse, requireSiteAccess } from "@/lib/auth";
import { getDb, type InvitationRow, type SiteRow } from "@/lib/db";
import {
  buildWhatsAppUrl,
  DEFAULT_INVITATION_TEMPLATE,
  DEFAULT_REMINDER_TEMPLATE,
  renderWhatsAppMessage,
} from "@/lib/whatsapp";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore } from "@/lib/mock/store";

const schema = z.object({
  messageType: z.enum(["invitation", "reminder", "update"]),
  templateId: z.string().uuid().optional().nullable(),
  customBody: z.string().trim().max(1500).optional(),
  invitationIds: z.array(z.string().uuid()).optional(),
  filter: z.enum(["pending", "not_invited"]).optional(),
});

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const { siteId } = await ctx.params;
    await requireSiteAccess(siteId);
    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", issues: parsed.error.issues },
        { status: 422 },
      );
    }

    const d = parsed.data;
    let site: SiteRow | undefined;
    let templateBody = d.customBody?.trim() || "";
    let targets: InvitationRow[];

    if (isMockMode()) {
      const store = getMockStore();
      site = store.sites.find((s) => s.id === siteId);
      if (!site) {
        return NextResponse.json({ error: "Site not found" }, { status: 404 });
      }
      if (!templateBody && d.templateId) {
        templateBody =
          store.templates.find((t) => t.id === d.templateId && t.site_id === siteId)
            ?.body ?? "";
      }
      if (!templateBody) {
        const match = store.templates
          .filter((t) => t.site_id === siteId && t.type === d.messageType)
          .sort((a, b) => {
            if (a.is_default !== b.is_default) return a.is_default ? -1 : 1;
            return b.created_at.localeCompare(a.created_at);
          })[0];
        templateBody =
          match?.body ??
          (d.messageType === "reminder"
            ? DEFAULT_REMINDER_TEMPLATE
            : DEFAULT_INVITATION_TEMPLATE);
      }

      if (d.invitationIds && d.invitationIds.length > 0) {
        const idSet = new Set(d.invitationIds);
        targets = store.invitations
          .filter((i) => i.site_id === siteId && i.archived_at === null && idSet.has(i.id))
          .sort((a, b) => a.full_name.localeCompare(b.full_name));
      } else if (d.filter) {
        targets = store.invitations
          .filter(
            (i) => i.site_id === siteId && i.archived_at === null && i.status === d.filter,
          )
          .sort((a, b) => a.full_name.localeCompare(b.full_name));
      } else {
        return NextResponse.json(
          { error: "Provide invitationIds or filter" },
          { status: 422 },
        );
      }
    } else {
      const sql = getDb();

      const siteRows = await sql<SiteRow[]>`
        SELECT * FROM public.sites WHERE id = ${siteId} LIMIT 1
      `;
      if (siteRows.length === 0) {
        return NextResponse.json({ error: "Site not found" }, { status: 404 });
      }
      site = siteRows[0];

      if (!templateBody && d.templateId) {
        const tRows = await sql<{ body: string }[]>`
          SELECT body FROM public.message_templates
          WHERE id = ${d.templateId} AND site_id = ${siteId} LIMIT 1
        `;
        templateBody = tRows[0]?.body ?? "";
      }
      if (!templateBody) {
        const tRows = await sql<{ body: string }[]>`
          SELECT body FROM public.message_templates
          WHERE site_id = ${siteId} AND type = ${d.messageType}
          ORDER BY is_default DESC, created_at DESC LIMIT 1
        `;
        templateBody =
          tRows[0]?.body ??
          (d.messageType === "reminder"
            ? DEFAULT_REMINDER_TEMPLATE
            : DEFAULT_INVITATION_TEMPLATE);
      }

      if (d.invitationIds && d.invitationIds.length > 0) {
        targets = await sql<InvitationRow[]>`
          SELECT * FROM public.invitations
          WHERE site_id = ${siteId}
            AND archived_at IS NULL
            AND id = ANY(${d.invitationIds}::uuid[])
          ORDER BY full_name ASC
        `;
      } else if (d.filter) {
        targets = await sql<InvitationRow[]>`
          SELECT * FROM public.invitations
          WHERE site_id = ${siteId}
            AND archived_at IS NULL
            AND status = ${d.filter}
          ORDER BY full_name ASC
        `;
      } else {
        return NextResponse.json(
          { error: "Provide invitationIds or filter" },
          { status: 422 },
        );
      }
    }

    const queue = [];
    const skippedNoPhone: { invitationId: string; fullName: string }[] = [];

    for (const inv of targets) {
      if (!inv.phone_e164) {
        skippedNoPhone.push({ invitationId: inv.id, fullName: inv.full_name });
        continue;
      }

      const messageBody = renderWhatsAppMessage(templateBody, {
        guestName: inv.full_name,
        coupleNames: site.couple_names,
        weddingDate: site.wedding_date,
        rsvpDeadline: site.rsvp_deadline,
        baseUrl: site.base_url,
        inviteCode: inv.invite_code,
        partySize: inv.party_size,
        messageType: d.messageType,
      });

      queue.push({
        invitationId: inv.id,
        fullName: inv.full_name,
        phoneE164: inv.phone_e164,
        inviteCode: inv.invite_code,
        partySize: inv.party_size,
        status: inv.status,
        messageBody,
        waUrl: buildWhatsAppUrl(inv.phone_e164, messageBody),
      });
    }

    return NextResponse.json({ queue, skippedNoPhone });
  } catch (err) {
    return authErrorResponse(err);
  }
}
