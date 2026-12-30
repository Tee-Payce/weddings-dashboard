import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseServerClient, hasSupabaseEnv } from "@/lib/supabase/server";
import { getDb, hasAdminDbConfig, type ProfileRow } from "@/lib/db";
import { isMockMode, MOCK_SESSION_COOKIE } from "@/lib/mock/config";
import { getMockStore, mockLogAudit } from "@/lib/mock/store";

export interface AuthContext {
  userId: string;
  email: string;
  fullName: string | null;
  role: ProfileRow["role"];
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}

export function authErrorResponse(err: unknown) {
  if (err instanceof AuthError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error("[api] unexpected error:", err);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

export async function getSessionUser(): Promise<AuthContext | null> {
  if (isMockMode()) {
    const cookieStore = await cookies();
    const userId = cookieStore.get(MOCK_SESSION_COOKIE)?.value;
    if (!userId) return null;

    const profile = getMockStore().profiles.find((p) => p.id === userId);
    if (!profile) return null;

    return {
      userId: profile.id,
      email: profile.email,
      fullName: profile.full_name,
      role: profile.role,
    };
  }

  if (!hasSupabaseEnv() || !hasAdminDbConfig()) {
    return null;
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user || !user.email) {
    return null;
  }

  const sql = getDb();
  const rows = await sql<ProfileRow[]>`
    SELECT id, email, full_name, role, created_at
    FROM public.profiles
    WHERE id = ${user.id}
    LIMIT 1
  `;

  if (rows.length > 0) {
    return {
      userId: rows[0].id,
      email: rows[0].email,
      fullName: rows[0].full_name,
      role: rows[0].role,
    };
  }

  // Fallback if auth trigger didn't run yet
  const inserted = await sql<ProfileRow[]>`
    INSERT INTO public.profiles (id, email, full_name, role)
    VALUES (${user.id}, ${user.email}, ${(user.user_metadata?.full_name as string) ?? ""}, 'client')
    ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email
    RETURNING id, email, full_name, role, created_at
  `;

  return {
    userId: inserted[0].id,
    email: inserted[0].email,
    fullName: inserted[0].full_name,
    role: inserted[0].role,
  };
}

export async function requireUser(): Promise<AuthContext> {
  if (!isMockMode() && (!hasSupabaseEnv() || !hasAdminDbConfig())) {
    throw new AuthError(
      "Server is not configured yet. Please set ADMIN_DATABASE_URL and Supabase environment variables, or enable NEXT_PUBLIC_MOCK_MODE=true.",
      503,
    );
  }
  const user = await getSessionUser();
  if (!user) {
    throw new AuthError("Unauthorized", 401);
  }
  return user;
}

export async function requireSuperAdmin(): Promise<AuthContext> {
  const user = await requireUser();
  if (user.role !== "superadmin") {
    throw new AuthError("Forbidden: Superadmin access required", 403);
  }
  return user;
}

export async function requireSiteAccess(siteId: string): Promise<AuthContext> {
  const user = await requireUser();
  if (user.role === "superadmin") {
    return user;
  }

  if (isMockMode()) {
    const hasAccess = getMockStore().siteMembers.some(
      (m) => m.site_id === siteId && m.user_id === user.userId,
    );
    if (!hasAccess) {
      throw new AuthError("Forbidden: You do not have access to this site", 403);
    }
    return user;
  }

  const sql = getDb();
  const rows = await sql<{ id: string }[]>`
    SELECT id FROM public.site_members
    WHERE site_id = ${siteId} AND user_id = ${user.userId}
    LIMIT 1
  `;

  if (rows.length === 0) {
    throw new AuthError("Forbidden: You do not have access to this site", 403);
  }
  return user;
}

export async function logAudit(
  actorId: string | null,
  siteId: string | null,
  action: string,
  metadata: Record<string, unknown> = {},
) {
  if (isMockMode()) {
    mockLogAudit(actorId, siteId, action, metadata);
    return;
  }
  try {
    const sql = getDb();
    await sql`
      INSERT INTO public.audit_logs (site_id, actor_id, action, metadata)
      VALUES (${siteId}, ${actorId}, ${action}, ${JSON.stringify(metadata)}::jsonb)
    `;
  } catch (err) {
    console.error("[audit] failed to log action:", action, err);
  }
}
