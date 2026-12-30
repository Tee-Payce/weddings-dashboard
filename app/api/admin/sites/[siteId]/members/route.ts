import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authErrorResponse, logAudit, requireSuperAdmin } from "@/lib/auth";
import { getDb, type ProfileRow } from "@/lib/db";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore, newMockId } from "@/lib/mock/store";

const addMemberSchema = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().max(120).optional(),
  memberRole: z.enum(["owner", "planner", "viewer"]).default("owner"),
  canEditConfig: z.boolean().default(false),
});

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    await requireSuperAdmin();
    const { siteId } = await ctx.params;

    if (isMockMode()) {
      const store = getMockStore();
      const members = store.siteMembers
        .filter((m) => m.site_id === siteId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((m) => {
          const p = store.profiles.find((pr) => pr.id === m.user_id);
          return {
            id: m.id,
            member_role: m.member_role,
            can_edit_config: m.can_edit_config,
            created_at: m.created_at,
            user_id: p?.id ?? m.user_id,
            email: p?.email ?? "",
            full_name: p?.full_name ?? null,
            role: p?.role ?? "client",
          };
        });
      return NextResponse.json({ members });
    }

    const sql = getDb();

    const members = await sql`
      SELECT m.id, m.member_role, m.can_edit_config, m.created_at,
             p.id AS user_id, p.email, p.full_name, p.role
      FROM public.site_members m
      JOIN public.profiles p ON p.id = m.user_id
      WHERE m.site_id = ${siteId}
      ORDER BY m.created_at DESC
    `;

    return NextResponse.json({ members });
  } catch (err) {
    return authErrorResponse(err);
  }
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ siteId: string }> },
) {
  try {
    const user = await requireSuperAdmin();
    const { siteId } = await ctx.params;
    const body = await req.json().catch(() => null);
    const parsed = addMemberSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", issues: parsed.error.issues },
        { status: 422 },
      );
    }

    const email = parsed.data.email.toLowerCase();
    const fullName = parsed.data.fullName ?? "";

    if (isMockMode()) {
      const store = getMockStore();
      let targetProfile = store.profiles.find((p) => p.email.toLowerCase() === email);
      let invitedNewUser = false;

      if (!targetProfile) {
        invitedNewUser = true;
        targetProfile = {
          id: newMockId(),
          email,
          full_name: fullName || null,
          role: "client",
          created_at: new Date().toISOString(),
        };
        store.profiles.push(targetProfile);
      } else if (fullName && !targetProfile.full_name) {
        targetProfile.full_name = fullName;
      }

      let member = store.siteMembers.find(
        (m) => m.site_id === siteId && m.user_id === targetProfile.id,
      );
      if (member) {
        member.member_role = parsed.data.memberRole;
        member.can_edit_config = parsed.data.canEditConfig;
      } else {
        member = {
          id: newMockId(),
          site_id: siteId,
          user_id: targetProfile.id,
          member_role: parsed.data.memberRole,
          can_edit_config: parsed.data.canEditConfig,
          invited_by: user.userId,
          created_at: new Date().toISOString(),
        };
        store.siteMembers.push(member);
      }

      await logAudit(user.userId, siteId, "member.add", {
        email,
        memberRole: parsed.data.memberRole,
        invitedNewUser,
      });

      return NextResponse.json(
        {
          member: {
            id: member.id,
            site_id: member.site_id,
            user_id: member.user_id,
            member_role: member.member_role,
            can_edit_config: member.can_edit_config,
            created_at: member.created_at,
            email: targetProfile.email,
            full_name: targetProfile.full_name,
          },
          invitedNewUser,
        },
        { status: 201 },
      );
    }

    const sql = getDb();

    let profiles = await sql<ProfileRow[]>`
      SELECT id, email, full_name, role, created_at
      FROM public.profiles
      WHERE lower(email) = ${email}
      LIMIT 1
    `;

    let invitedNewUser = false;

    if (profiles.length === 0) {
      // Invite new user via Supabase Auth Admin API
      const adminClient = createSupabaseAdminClient();
      const redirectTo = `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/auth/callback`;
      const { data: inviteData, error: inviteErr } =
        await adminClient.auth.admin.inviteUserByEmail(email, {
          data: { full_name: fullName },
          redirectTo,
        });

      if (inviteErr || !inviteData.user) {
        return NextResponse.json(
          { error: inviteErr?.message ?? "Failed to invite client email" },
          { status: 500 },
        );
      }

      invitedNewUser = true;
      profiles = await sql<ProfileRow[]>`
        INSERT INTO public.profiles (id, email, full_name, role)
        VALUES (${inviteData.user.id}, ${email}, ${fullName}, 'client')
        ON CONFLICT (id) DO UPDATE SET full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name)
        RETURNING id, email, full_name, role, created_at
      `;
    }

    const targetProfile = profiles[0];
    const memberRows = await sql`
      INSERT INTO public.site_members (site_id, user_id, member_role, can_edit_config, invited_by)
      VALUES (${siteId}, ${targetProfile.id}, ${parsed.data.memberRole}, ${parsed.data.canEditConfig}, ${user.userId})
      ON CONFLICT (site_id, user_id)
      DO UPDATE SET
        member_role = EXCLUDED.member_role,
        can_edit_config = EXCLUDED.can_edit_config
      RETURNING id, site_id, user_id, member_role, can_edit_config, created_at
    `;

    await logAudit(user.userId, siteId, "member.add", {
      email,
      memberRole: parsed.data.memberRole,
      invitedNewUser,
    });

    return NextResponse.json(
      {
        member: {
          ...memberRows[0],
          email: targetProfile.email,
          full_name: targetProfile.full_name,
        },
        invitedNewUser,
      },
      { status: 201 },
    );
  } catch (err) {
    return authErrorResponse(err);
  }
}
