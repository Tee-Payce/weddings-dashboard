import { NextResponse } from "next/server";
import { authErrorResponse, requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { isMockMode } from "@/lib/mock/config";
import { getMockAssignedSites } from "@/lib/mock/store";

export async function GET() {
  try {
    const user = await requireUser();

    if (isMockMode()) {
      return NextResponse.json({
        id: user.userId,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        mockMode: true,
        assignedSites: getMockAssignedSites(user.userId, user.role),
      });
    }

    const sql = getDb();

    const assignedSites =
      user.role === "superadmin"
        ? await sql<{ id: string; slug: string; name: string; member_role: string }[]>`
            SELECT id, slug, name, 'superadmin' AS member_role
            FROM public.sites
            WHERE is_active = TRUE
            ORDER BY created_at DESC
          `
        : await sql<{ id: string; slug: string; name: string; member_role: string }[]>`
            SELECT s.id, s.slug, s.name, m.member_role
            FROM public.site_members m
            JOIN public.sites s ON s.id = m.site_id
            WHERE m.user_id = ${user.userId} AND s.is_active = TRUE
            ORDER BY s.created_at DESC
          `;

    return NextResponse.json({
      id: user.userId,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      assignedSites: assignedSites.map((s) => ({
        id: s.id,
        slug: s.slug,
        name: s.name,
        memberRole: s.member_role,
      })),
    });
  } catch (err) {
    return authErrorResponse(err);
  }
}
