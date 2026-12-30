import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { CountryCode } from "libphonenumber-js";
import { authErrorResponse, requireSiteAccess } from "@/lib/auth";
import { getDb, type SiteRow } from "@/lib/db";
import { DEFAULT_COUNTRY, normalizeEmail, normalizePhone } from "@/lib/phone";
import { generateInviteCode } from "@/lib/utils";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore, newMockId } from "@/lib/mock/store";

const createSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  phone: z.string().trim().optional().nullable(),
  email: z.string().trim().optional().nullable(),
  defaultCountry: z.string().trim().length(2).optional(),
  partySize: z.coerce.number().int().min(1).max(20).default(1),
  plusOneAllowed: z.boolean().default(false),
  groupTag: z.string().trim().max(50).optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
});

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const { siteId } = await ctx.params;
    await requireSiteAccess(siteId);

    const status = req.nextUrl.searchParams.get("status") ?? "all";
    const search = (req.nextUrl.searchParams.get("search") ?? "").trim().toLowerCase();

    if (isMockMode()) {
      const store = getMockStore();
      const rows = store.invitations
        .filter((i) => i.site_id === siteId && i.archived_at === null)
        .filter((i) => status === "all" || i.status === status)
        .filter((i) => {
          if (!search) return true;
          return (
            i.full_name.toLowerCase().includes(search) ||
            (i.phone_e164 ?? "").toLowerCase().includes(search) ||
            (i.email ?? "").toLowerCase().includes(search) ||
            (i.group_tag ?? "").toLowerCase().includes(search)
          );
        })
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((i) => {
          const r = store.rsvpSnapshots.find((s) => s.invitation_id === i.id);
          return {
            ...i,
            rsvp_attendance: r?.attendance ?? null,
            rsvp_partner_name: r?.partner_name ?? null,
            rsvp_dietary: r?.dietary ?? null,
            rsvp_song: r?.song ?? null,
            rsvp_submitted_at: r?.submitted_at ?? null,
          };
        });
      return NextResponse.json({ invitations: rows });
    }

    const sql = getDb();

    const rows = await sql`
      SELECT
        i.*,
        r.attendance AS rsvp_attendance,
        r.partner_name AS rsvp_partner_name,
        r.dietary AS rsvp_dietary,
        r.song AS rsvp_song,
        r.submitted_at AS rsvp_submitted_at
      FROM public.invitations i
      LEFT JOIN public.rsvp_snapshots r ON r.invitation_id = i.id
      WHERE i.site_id = ${siteId}
        AND i.archived_at IS NULL
        AND (${status} = 'all' OR i.status::text = ${status})
        AND (
          ${search} = ''
          OR lower(i.full_name) LIKE ${`%${search}%`}
          OR lower(COALESCE(i.phone_e164, '')) LIKE ${`%${search}%`}
          OR lower(COALESCE(i.email, '')) LIKE ${`%${search}%`}
          OR lower(COALESCE(i.group_tag, '')) LIKE ${`%${search}%`}
        )
      ORDER BY i.created_at DESC
    `;

    return NextResponse.json({ invitations: rows });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const { siteId } = await ctx.params;
    const user = await requireSiteAccess(siteId);
    const body = await req.json().catch(() => null);
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", issues: parsed.error.issues },
        { status: 422 },
      );
    }

    const d = parsed.data;
    const country = (d.defaultCountry?.toUpperCase() || DEFAULT_COUNTRY) as CountryCode;
    const phoneE164 = normalizePhone(d.phone, country);
    const email = normalizeEmail(d.email);

    if (d.phone && !phoneE164) {
      return NextResponse.json(
        { error: `Invalid phone number for region ${country}` },
        { status: 422 },
      );
    }

    if (isMockMode()) {
      const store = getMockStore();
      const site = store.sites.find((s) => s.id === siteId);
      if (!site) {
        return NextResponse.json({ error: "Site not found" }, { status: 404 });
      }
      const duplicate = store.invitations.some(
        (i) =>
          i.site_id === siteId &&
          i.archived_at === null &&
          ((phoneE164 && i.phone_e164 === phoneE164) ||
            (!phoneE164 && email && i.email?.toLowerCase() === email)),
      );
      if (duplicate) {
        return NextResponse.json(
          { error: "A guest with this phone number or email is already on the invite list." },
          { status: 409 },
        );
      }
      const now = new Date().toISOString();
      const invitation = {
        id: newMockId(),
        site_id: siteId,
        invite_code: generateInviteCode(site.slug),
        full_name: d.fullName,
        phone_e164: phoneE164,
        phone_raw: d.phone || null,
        email,
        party_size: d.partySize,
        plus_one_allowed: d.plusOneAllowed,
        group_tag: d.groupTag || null,
        source: "manual" as const,
        status: "not_invited" as const,
        confirmed_guests: 0,
        notes: d.notes || null,
        invite_sent_at: null,
        last_reminder_at: null,
        reminder_count: 0,
        archived_at: null,
        created_at: now,
        updated_at: now,
      };
      store.invitations.unshift(invitation);
      return NextResponse.json({ invitation }, { status: 201 });
    }

    const sql = getDb();
    const siteRows = await sql<Pick<SiteRow, "slug">[]>`
      SELECT slug FROM public.sites WHERE id = ${siteId} LIMIT 1
    `;
    if (siteRows.length === 0) {
      return NextResponse.json({ error: "Site not found" }, { status: 404 });
    }

    const inviteCode = generateInviteCode(siteRows[0].slug);

    const inserted = await sql`
      INSERT INTO public.invitations (
        site_id, invite_code, full_name, phone_e164, phone_raw, email,
        party_size, plus_one_allowed, group_tag, source, notes, created_by
      )
      VALUES (
        ${siteId}, ${inviteCode}, ${d.fullName}, ${phoneE164}, ${d.phone || null}, ${email},
        ${d.partySize}, ${d.plusOneAllowed}, ${d.groupTag || null}, 'manual', ${d.notes || null}, ${user.userId}
      )
      RETURNING *
    `;

    return NextResponse.json({ invitation: inserted[0] }, { status: 201 });
  } catch (err: unknown) {
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === "23505") {
      return NextResponse.json(
        { error: "A guest with this phone number or email is already on the invite list." },
        { status: 409 },
      );
    }
    return authErrorResponse(err);
  }
}
