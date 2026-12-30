import { NextRequest, NextResponse } from "next/server";
import { authErrorResponse, requireSiteAccess } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { escapeCsvCell } from "@/lib/utils";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore } from "@/lib/mock/store";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const { siteId } = await ctx.params;
    await requireSiteAccess(siteId);

    type ExportRow = {
      invite_code: string;
      full_name: string;
      phone_e164: string | null;
      email: string | null;
      party_size: number;
      plus_one_allowed: boolean;
      group_tag: string | null;
      status: string;
      confirmed_guests: number;
      reminder_count: number;
      dietary: string | null;
      song: string | null;
    };

    let rows: ExportRow[];
    if (isMockMode()) {
      const store = getMockStore();
      rows = store.invitations
        .filter((i) => i.site_id === siteId && i.archived_at === null)
        .sort((a, b) => a.full_name.localeCompare(b.full_name))
        .map((i) => {
          const r = store.rsvpSnapshots.find((s) => s.invitation_id === i.id);
          return {
            invite_code: i.invite_code,
            full_name: i.full_name,
            phone_e164: i.phone_e164,
            email: i.email,
            party_size: i.party_size,
            plus_one_allowed: i.plus_one_allowed,
            group_tag: i.group_tag,
            status: i.status,
            confirmed_guests: i.confirmed_guests,
            reminder_count: i.reminder_count,
            dietary: r?.dietary ?? null,
            song: r?.song ?? null,
          };
        });
    } else {
      const sql = getDb();
      rows = await sql<ExportRow[]>`
        SELECT
          i.invite_code, i.full_name, i.phone_e164, i.email,
          i.party_size, i.plus_one_allowed, i.group_tag,
          i.status, i.confirmed_guests, i.reminder_count,
          r.dietary, r.song
        FROM public.invitations i
        LEFT JOIN public.rsvp_snapshots r ON r.invitation_id = i.id
        WHERE i.site_id = ${siteId} AND i.archived_at IS NULL
        ORDER BY i.full_name ASC
      `;
    }

    const headers = [
      "Invite Code",
      "Full Name",
      "Phone",
      "Email",
      "Party Size",
      "Plus One",
      "Group",
      "Status",
      "Confirmed Guests",
      "Reminders Sent",
      "Dietary",
      "Song Request",
    ];

    const lines = [
      headers.map(escapeCsvCell).join(","),
      ...rows.map((r) =>
        [
          r.invite_code,
          r.full_name,
          r.phone_e164 ?? "",
          r.email ?? "",
          r.party_size,
          r.plus_one_allowed ? "Yes" : "No",
          r.group_tag ?? "",
          r.status,
          r.confirmed_guests,
          r.reminder_count,
          r.dietary ?? "",
          r.song ?? "",
        ]
          .map(escapeCsvCell)
          .join(","),
      ),
    ];

    return new NextResponse(lines.join("\r\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="guest-list-${siteId.slice(0, 8)}.csv"`,
      },
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}
