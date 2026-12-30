import { NextRequest, NextResponse } from "next/server";
import { authErrorResponse, requireSiteAccess } from "@/lib/auth";
import { getDb, type InvitationRow, type SiteRow } from "@/lib/db";
import { normalizeEmail, normalizePhone } from "@/lib/phone";
import { fetchRemoteRsvps } from "@/lib/site-connector";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore, newMockId } from "@/lib/mock/store";

export async function POST(
  _req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const { siteId } = await ctx.params;
    await requireSiteAccess(siteId);

    if (isMockMode()) {
      const store = getMockStore();
      const site = store.sites.find((s) => s.id === siteId);
      if (!site) {
        return NextResponse.json({ error: "Site not found" }, { status: 404 });
      }
      const remoteRsvps = await fetchRemoteRsvps(site);
      const invitations = store.invitations.filter(
        (i) => i.site_id === siteId && i.archived_at === null,
      );
      const byCode = new Map(invitations.map((i) => [i.invite_code.toUpperCase(), i]));
      const byPhone = new Map(
        invitations.filter((i) => i.phone_e164).map((i) => [i.phone_e164!, i]),
      );
      const byEmail = new Map(
        invitations.filter((i) => i.email).map((i) => [i.email!.toLowerCase(), i]),
      );

      let newlyMatched = 0;
      let unmatchedCount = 0;
      const syncedAt = new Date().toISOString();

      for (const r of remoteRsvps) {
        const remoteId = String(r.id);
        const contactPhone = normalizePhone(r.contact);
        const contactEmail = normalizeEmail(r.contact);
        const attendance = r.attendance === "decline" ? "decline" : "accept";
        const submittedAt = r.submitted_at
          ? new Date(r.submitted_at).toISOString()
          : syncedAt;

        let matchedInvite: InvitationRow | undefined;
        let matchMethod: "invite_code" | "phone" | "email" | null = null;

        if (r.invite_code && byCode.has(r.invite_code.toUpperCase())) {
          matchedInvite = byCode.get(r.invite_code.toUpperCase());
          matchMethod = "invite_code";
        } else if (contactPhone && byPhone.has(contactPhone)) {
          matchedInvite = byPhone.get(contactPhone);
          matchMethod = "phone";
        } else if (contactEmail && byEmail.has(contactEmail)) {
          matchedInvite = byEmail.get(contactEmail);
          matchMethod = "email";
        }

        if (matchedInvite) {
          newlyMatched++;
          const confirmed =
            attendance === "accept"
              ? r.partner_name
                ? Math.max(2, matchedInvite.party_size)
                : Math.max(1, matchedInvite.party_size)
              : 0;
          matchedInvite.status = attendance === "accept" ? "accepted" : "declined";
          matchedInvite.confirmed_guests = confirmed;
          matchedInvite.updated_at = syncedAt;
        } else {
          unmatchedCount++;
        }

        const existing = store.rsvpSnapshots.find(
          (s) => s.site_id === siteId && s.remote_rsvp_id === remoteId,
        );
        if (existing) {
          if (matchedInvite && !existing.invitation_id) {
            existing.invitation_id = matchedInvite.id;
            existing.match_method = matchMethod;
          }
          existing.full_name = r.full_name;
          existing.attendance = attendance;
          existing.partner_name = r.partner_name ?? null;
          existing.contact = r.contact;
          existing.contact_phone_e164 = contactPhone;
          existing.contact_email = contactEmail;
          existing.dietary = r.dietary ?? null;
          existing.song = r.song ?? null;
          existing.synced_at = syncedAt;
        } else {
          store.rsvpSnapshots.push({
            id: newMockId(),
            site_id: siteId,
            remote_rsvp_id: remoteId,
            invitation_id: matchedInvite?.id ?? null,
            match_method: matchMethod,
            full_name: r.full_name,
            attendance,
            partner_name: r.partner_name ?? null,
            contact: r.contact,
            contact_phone_e164: contactPhone,
            contact_email: contactEmail,
            dietary: r.dietary ?? null,
            song: r.song ?? null,
            submitted_at: submittedAt,
            synced_at: syncedAt,
          });
        }
      }

      site.last_rsvp_sync_at = syncedAt;
      site.updated_at = syncedAt;

      return NextResponse.json({
        fetchedCount: remoteRsvps.length,
        newlyMatched,
        unmatchedCount,
        syncedAt,
      });
    }

    const sql = getDb();

    const siteRows = await sql<SiteRow[]>`
      SELECT * FROM public.sites WHERE id = ${siteId} LIMIT 1
    `;
    if (siteRows.length === 0) {
      return NextResponse.json({ error: "Site not found" }, { status: 404 });
    }
    const site = siteRows[0];

    let remoteRsvps;
    try {
      remoteRsvps = await fetchRemoteRsvps(site);
    } catch (e) {
      return NextResponse.json(
        { error: e instanceof Error ? e.message : "Failed to fetch RSVPs from remote site" },
        { status: 502 },
      );
    }

    const invitations = await sql<InvitationRow[]>`
      SELECT * FROM public.invitations
      WHERE site_id = ${siteId} AND archived_at IS NULL
    `;

    const byCode = new Map(invitations.map((i) => [i.invite_code.toUpperCase(), i]));
    const byPhone = new Map(
      invitations.filter((i) => i.phone_e164).map((i) => [i.phone_e164!, i]),
    );
    const byEmail = new Map(
      invitations.filter((i) => i.email).map((i) => [i.email!.toLowerCase(), i]),
    );

    let newlyMatched = 0;
    let unmatchedCount = 0;

    for (const r of remoteRsvps) {
      const remoteId = String(r.id);
      const contactPhone = normalizePhone(r.contact);
      const contactEmail = normalizeEmail(r.contact);
      const attendance = r.attendance === "decline" ? "decline" : "accept";
      const submittedAt = r.submitted_at
        ? new Date(r.submitted_at).toISOString()
        : new Date().toISOString();

      let matchedInvite: InvitationRow | undefined;
      let matchMethod: "invite_code" | "phone" | "email" | null = null;

      if (r.invite_code && byCode.has(r.invite_code.toUpperCase())) {
        matchedInvite = byCode.get(r.invite_code.toUpperCase());
        matchMethod = "invite_code";
      } else if (contactPhone && byPhone.has(contactPhone)) {
        matchedInvite = byPhone.get(contactPhone);
        matchMethod = "phone";
      } else if (contactEmail && byEmail.has(contactEmail)) {
        matchedInvite = byEmail.get(contactEmail);
        matchMethod = "email";
      }

      if (matchedInvite) {
        newlyMatched++;
        const confirmed =
          attendance === "accept"
            ? r.partner_name
              ? Math.max(2, matchedInvite.party_size)
              : Math.max(1, matchedInvite.party_size)
            : 0;
        const status = attendance === "accept" ? "accepted" : "declined";

        await sql`
          UPDATE public.invitations
          SET status = ${status}, confirmed_guests = ${confirmed}
          WHERE id = ${matchedInvite.id}
        `;
      } else {
        unmatchedCount++;
      }

      await sql`
        INSERT INTO public.rsvp_snapshots (
          site_id, remote_rsvp_id, invitation_id, match_method,
          full_name, attendance, partner_name, contact,
          contact_phone_e164, contact_email, dietary, song, submitted_at, synced_at
        )
        VALUES (
          ${siteId}, ${remoteId}, ${matchedInvite?.id ?? null}, ${matchMethod},
          ${r.full_name}, ${attendance}, ${r.partner_name ?? null}, ${r.contact},
          ${contactPhone}, ${contactEmail}, ${r.dietary ?? null}, ${r.song ?? null},
          ${submittedAt}, NOW()
        )
        ON CONFLICT (site_id, remote_rsvp_id)
        DO UPDATE SET
          invitation_id = COALESCE(EXCLUDED.invitation_id, public.rsvp_snapshots.invitation_id),
          match_method = COALESCE(EXCLUDED.match_method, public.rsvp_snapshots.match_method),
          full_name = EXCLUDED.full_name,
          attendance = EXCLUDED.attendance,
          partner_name = EXCLUDED.partner_name,
          contact = EXCLUDED.contact,
          contact_phone_e164 = EXCLUDED.contact_phone_e164,
          contact_email = EXCLUDED.contact_email,
          dietary = EXCLUDED.dietary,
          song = EXCLUDED.song,
          synced_at = NOW()
      `;
    }

    const syncedAt = new Date().toISOString();
    await sql`
      UPDATE public.sites SET last_rsvp_sync_at = ${syncedAt} WHERE id = ${siteId}
    `;

    return NextResponse.json({
      fetchedCount: remoteRsvps.length,
      newlyMatched,
      unmatchedCount,
      syncedAt,
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}
