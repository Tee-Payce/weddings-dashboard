import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { CountryCode } from "libphonenumber-js";
import { authErrorResponse, requireSiteAccess } from "@/lib/auth";
import { getDb, type InvitationRow } from "@/lib/db";
import { DEFAULT_COUNTRY, normalizeEmail, normalizePhone } from "@/lib/phone";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore } from "@/lib/mock/store";

const patchSchema = z.object({
  fullName: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().nullable().optional(),
  email: z.string().trim().nullable().optional(),
  defaultCountry: z.string().trim().length(2).optional(),
  partySize: z.coerce.number().int().min(1).max(20).optional(),
  plusOneAllowed: z.boolean().optional(),
  groupTag: z.string().trim().max(50).nullable().optional(),
  status: z.enum(["not_invited", "pending", "accepted", "declined"]).optional(),
  confirmedGuests: z.coerce.number().int().min(0).max(20).optional(),
  notes: z.string().trim().max(400).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ siteId: string; invitationId: string }> },
) {
  try {
    const { siteId, invitationId } = await ctx.params;
    await requireSiteAccess(siteId);
    const body = await req.json().catch(() => null);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", issues: parsed.error.issues },
        { status: 422 },
      );
    }

    if (isMockMode()) {
      const store = getMockStore();
      const cur = store.invitations.find(
        (i) => i.id === invitationId && i.site_id === siteId,
      );
      if (!cur) {
        return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
      }
      const d = parsed.data;
      const country = (d.defaultCountry?.toUpperCase() || DEFAULT_COUNTRY) as CountryCode;
      const nextPhone =
        d.phone === undefined ? cur.phone_e164 : normalizePhone(d.phone, country);
      const nextEmail =
        d.email === undefined ? cur.email : normalizeEmail(d.email);
      const nextStatus = d.status ?? cur.status;
      const nextConfirmed =
        d.confirmedGuests !== undefined
          ? d.confirmedGuests
          : nextStatus === "accepted" && cur.confirmed_guests === 0
            ? d.partySize ?? cur.party_size
            : nextStatus === "declined"
              ? 0
              : cur.confirmed_guests;

      cur.full_name = d.fullName ?? cur.full_name;
      cur.phone_e164 = nextPhone;
      cur.phone_raw = d.phone === undefined ? cur.phone_raw : d.phone;
      cur.email = nextEmail;
      cur.party_size = d.partySize ?? cur.party_size;
      cur.plus_one_allowed = d.plusOneAllowed ?? cur.plus_one_allowed;
      cur.group_tag = d.groupTag === undefined ? cur.group_tag : d.groupTag;
      cur.status = nextStatus;
      cur.confirmed_guests = nextConfirmed;
      cur.notes = d.notes === undefined ? cur.notes : d.notes;
      cur.updated_at = new Date().toISOString();

      return NextResponse.json({ invitation: cur });
    }

    const sql = getDb();
    const rows = await sql<InvitationRow[]>`
      SELECT * FROM public.invitations
      WHERE id = ${invitationId} AND site_id = ${siteId}
      LIMIT 1
    `;
    if (rows.length === 0) {
      return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
    }
    const cur = rows[0];
    const d = parsed.data;
    const country = (d.defaultCountry?.toUpperCase() || DEFAULT_COUNTRY) as CountryCode;

    const nextPhone =
      d.phone === undefined ? cur.phone_e164 : normalizePhone(d.phone, country);
    const nextEmail =
      d.email === undefined ? cur.email : normalizeEmail(d.email);
    const nextStatus = d.status ?? cur.status;
    const nextConfirmed =
      d.confirmedGuests !== undefined
        ? d.confirmedGuests
        : nextStatus === "accepted" && cur.confirmed_guests === 0
          ? d.partySize ?? cur.party_size
          : nextStatus === "declined"
            ? 0
            : cur.confirmed_guests;

    const updated = await sql`
      UPDATE public.invitations
      SET
        full_name = ${d.fullName ?? cur.full_name},
        phone_e164 = ${nextPhone},
        phone_raw = ${d.phone === undefined ? cur.phone_raw : d.phone},
        email = ${nextEmail},
        party_size = ${d.partySize ?? cur.party_size},
        plus_one_allowed = ${d.plusOneAllowed ?? cur.plus_one_allowed},
        group_tag = ${d.groupTag === undefined ? cur.group_tag : d.groupTag},
        status = ${nextStatus},
        confirmed_guests = ${nextConfirmed},
        notes = ${d.notes === undefined ? cur.notes : d.notes}
      WHERE id = ${invitationId} AND site_id = ${siteId}
      RETURNING *
    `;

    return NextResponse.json({ invitation: updated[0] });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function DELETE(
  req: NextRequest,
  ctx: { params: Promise<{ siteId: string; invitationId: string }> },
) {
  try {
    const { siteId, invitationId } = await ctx.params;
    await requireSiteAccess(siteId);
    const hard = req.nextUrl.searchParams.get("hard") === "true";

    if (isMockMode()) {
      const store = getMockStore();
      if (hard) {
        store.invitations = store.invitations.filter(
          (i) => !(i.id === invitationId && i.site_id === siteId),
        );
      } else {
        const cur = store.invitations.find(
          (i) => i.id === invitationId && i.site_id === siteId,
        );
        if (cur) cur.archived_at = new Date().toISOString();
      }
      return NextResponse.json({ ok: true });
    }

    const sql = getDb();

    if (hard) {
      await sql`
        DELETE FROM public.invitations
        WHERE id = ${invitationId} AND site_id = ${siteId}
      `;
    } else {
      await sql`
        UPDATE public.invitations
        SET archived_at = NOW()
        WHERE id = ${invitationId} AND site_id = ${siteId}
      `;
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return authErrorResponse(err);
  }
}
