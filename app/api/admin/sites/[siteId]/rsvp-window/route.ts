import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authErrorResponse, logAudit, requireSuperAdmin } from "@/lib/auth";
import { getDb, type SiteRow } from "@/lib/db";
import { pushRemoteRsvpWindow } from "@/lib/site-connector";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore } from "@/lib/mock/store";

const schema = z.object({
  rsvpIsOpen: z.boolean(),
  rsvpDeadline: z.string().trim().nullable().optional(),
  closedMessage: z.string().trim().max(500).optional(),
});

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const user = await requireSuperAdmin();
    const { siteId } = await ctx.params;
    const body = await req.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", issues: parsed.error.issues },
        { status: 422 },
      );
    }

    if (isMockMode()) {
      const site = getMockStore().sites.find((s) => s.id === siteId);
      if (!site) {
        return NextResponse.json({ error: "Site not found" }, { status: 404 });
      }
      const deadlineIso =
        parsed.data.rsvpDeadline === undefined
          ? site.rsvp_deadline
          : parsed.data.rsvpDeadline
            ? new Date(parsed.data.rsvpDeadline).toISOString()
            : null;
      site.rsvp_is_open = parsed.data.rsvpIsOpen;
      site.rsvp_deadline = deadlineIso;
      site.updated_at = new Date().toISOString();

      const remoteResult = await pushRemoteRsvpWindow(site, {
        rsvpIsOpen: parsed.data.rsvpIsOpen,
        rsvpDeadline: deadlineIso,
        closedMessage: parsed.data.closedMessage,
      });

      await logAudit(
        user.userId,
        siteId,
        parsed.data.rsvpIsOpen ? "rsvp.extend_or_open" : "rsvp.close",
        { rsvpDeadline: deadlineIso, pushedToRemote: remoteResult.pushed },
      );

      return NextResponse.json({
        rsvpIsOpen: parsed.data.rsvpIsOpen,
        rsvpDeadline: deadlineIso,
        pushedToRemote: remoteResult.pushed,
        note: remoteResult.note,
      });
    }

    const sql = getDb();
    const rows = await sql<SiteRow[]>`
      SELECT * FROM public.sites WHERE id = ${siteId} LIMIT 1
    `;
    if (rows.length === 0) {
      return NextResponse.json({ error: "Site not found" }, { status: 404 });
    }
    const site = rows[0];
    const deadlineIso =
      parsed.data.rsvpDeadline === undefined
        ? site.rsvp_deadline
        : parsed.data.rsvpDeadline
          ? new Date(parsed.data.rsvpDeadline).toISOString()
          : null;

    await sql`
      UPDATE public.sites
      SET rsvp_is_open = ${parsed.data.rsvpIsOpen}, rsvp_deadline = ${deadlineIso}
      WHERE id = ${siteId}
    `;

    const remoteResult = await pushRemoteRsvpWindow(site, {
      rsvpIsOpen: parsed.data.rsvpIsOpen,
      rsvpDeadline: deadlineIso,
      closedMessage: parsed.data.closedMessage,
    });

    await logAudit(
      user.userId,
      siteId,
      parsed.data.rsvpIsOpen ? "rsvp.extend_or_open" : "rsvp.close",
      { rsvpDeadline: deadlineIso, pushedToRemote: remoteResult.pushed },
    );

    return NextResponse.json({
      rsvpIsOpen: parsed.data.rsvpIsOpen,
      rsvpDeadline: deadlineIso,
      pushedToRemote: remoteResult.pushed,
      note: remoteResult.note,
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}
