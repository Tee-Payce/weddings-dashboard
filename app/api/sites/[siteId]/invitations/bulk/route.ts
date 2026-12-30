import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { CountryCode } from "libphonenumber-js";
import { authErrorResponse, requireSiteAccess } from "@/lib/auth";
import { getDb, type SiteRow } from "@/lib/db";
import { DEFAULT_COUNTRY, normalizeEmail, normalizePhone } from "@/lib/phone";
import { generateInviteCode } from "@/lib/utils";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore, newMockId } from "@/lib/mock/store";

const bulkSchema = z.object({
  source: z.enum(["contact_picker", "vcard", "csv", "manual"]).default("contact_picker"),
  defaultCountry: z.string().trim().length(2).optional(),
  contacts: z
    .array(
      z.object({
        fullName: z.string().trim().min(1).max(120),
        phone: z.string().trim().optional().nullable(),
        email: z.string().trim().optional().nullable(),
        partySize: z.coerce.number().int().min(1).max(20).default(1),
        plusOneAllowed: z.boolean().default(false),
        groupTag: z.string().trim().max(50).optional().nullable(),
      }),
    )
    .min(1)
    .max(500),
});

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const { siteId } = await ctx.params;
    const user = await requireSiteAccess(siteId);
    const body = await req.json().catch(() => null);
    const parsed = bulkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", issues: parsed.error.issues },
        { status: 422 },
      );
    }

    const country = (parsed.data.defaultCountry?.toUpperCase() || DEFAULT_COUNTRY) as CountryCode;

    if (isMockMode()) {
      const store = getMockStore();
      const site = store.sites.find((s) => s.id === siteId);
      if (!site) {
        return NextResponse.json({ error: "Site not found" }, { status: 404 });
      }
      const existing = store.invitations.filter(
        (i) => i.site_id === siteId && i.archived_at === null,
      );
      const seenPhones = new Set(existing.map((r) => r.phone_e164).filter(Boolean) as string[]);
      const seenEmails = new Set(
        existing.map((r) => r.email?.toLowerCase()).filter(Boolean) as string[],
      );
      const inserted = [];
      const skippedDuplicates: { fullName: string; reason: string }[] = [];
      const invalid: { fullName: string; reason: string }[] = [];

      for (const c of parsed.data.contacts) {
        const phoneE164 = normalizePhone(c.phone, country);
        const email = normalizeEmail(c.email);
        if (c.phone && !phoneE164 && !email) {
          invalid.push({ fullName: c.fullName, reason: `Unrecognized phone "${c.phone}"` });
          continue;
        }
        if (phoneE164 && seenPhones.has(phoneE164)) {
          skippedDuplicates.push({ fullName: c.fullName, reason: `Phone ${phoneE164} already exists` });
          continue;
        }
        if (!phoneE164 && email && seenEmails.has(email)) {
          skippedDuplicates.push({ fullName: c.fullName, reason: `Email ${email} already exists` });
          continue;
        }
        const now = new Date().toISOString();
        const inv = {
          id: newMockId(),
          site_id: siteId,
          invite_code: generateInviteCode(site.slug),
          full_name: c.fullName,
          phone_e164: phoneE164,
          phone_raw: c.phone || null,
          email,
          party_size: c.partySize,
          plus_one_allowed: c.plusOneAllowed,
          group_tag: c.groupTag || null,
          source: parsed.data.source,
          status: "not_invited" as const,
          confirmed_guests: 0,
          notes: null,
          invite_sent_at: null,
          last_reminder_at: null,
          reminder_count: 0,
          archived_at: null,
          created_at: now,
          updated_at: now,
        };
        store.invitations.unshift(inv);
        inserted.push(inv);
        if (phoneE164) seenPhones.add(phoneE164);
        if (email) seenEmails.add(email);
      }

      return NextResponse.json(
        {
          insertedCount: inserted.length,
          skippedDuplicates,
          invalid,
          invitations: inserted,
        },
        { status: 201 },
      );
    }

    const sql = getDb();

    const siteRows = await sql<Pick<SiteRow, "slug">[]>`
      SELECT slug FROM public.sites WHERE id = ${siteId} LIMIT 1
    `;
    if (siteRows.length === 0) {
      return NextResponse.json({ error: "Site not found" }, { status: 404 });
    }
    const slug = siteRows[0].slug;

    const existingRows = await sql<{ phone_e164: string | null; email: string | null }[]>`
      SELECT phone_e164, lower(email) AS email
      FROM public.invitations
      WHERE site_id = ${siteId} AND archived_at IS NULL
    `;

    const seenPhones = new Set(existingRows.map((r) => r.phone_e164).filter(Boolean) as string[]);
    const seenEmails = new Set(existingRows.map((r) => r.email).filter(Boolean) as string[]);

    const inserted = [];
    const skippedDuplicates: { fullName: string; reason: string }[] = [];
    const invalid: { fullName: string; reason: string }[] = [];

    for (const c of parsed.data.contacts) {
      const phoneE164 = normalizePhone(c.phone, country);
      const email = normalizeEmail(c.email);

      if (c.phone && !phoneE164 && !email) {
        invalid.push({ fullName: c.fullName, reason: `Unrecognized phone "${c.phone}"` });
        continue;
      }

      if (phoneE164 && seenPhones.has(phoneE164)) {
        skippedDuplicates.push({ fullName: c.fullName, reason: `Phone ${phoneE164} already exists` });
        continue;
      }
      if (!phoneE164 && email && seenEmails.has(email)) {
        skippedDuplicates.push({ fullName: c.fullName, reason: `Email ${email} already exists` });
        continue;
      }

      const inviteCode = generateInviteCode(slug);
      try {
        const rows = await sql`
          INSERT INTO public.invitations (
            site_id, invite_code, full_name, phone_e164, phone_raw, email,
            party_size, plus_one_allowed, group_tag, source, created_by
          )
          VALUES (
            ${siteId}, ${inviteCode}, ${c.fullName}, ${phoneE164}, ${c.phone || null}, ${email},
            ${c.partySize}, ${c.plusOneAllowed}, ${c.groupTag || null}, ${parsed.data.source}, ${user.userId}
          )
          RETURNING *
        `;
        inserted.push(rows[0]);
        if (phoneE164) seenPhones.add(phoneE164);
        if (email) seenEmails.add(email);
      } catch {
        skippedDuplicates.push({ fullName: c.fullName, reason: "Duplicate entry" });
      }
    }

    return NextResponse.json(
      {
        insertedCount: inserted.length,
        skippedDuplicates,
        invalid,
        invitations: inserted,
      },
      { status: 201 },
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
