import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isMockMode, MOCK_SESSION_COOKIE } from "@/lib/mock/config";
import { getMockAssignedSites, getMockStore, newMockId } from "@/lib/mock/store";

const loginSchema = z.object({
  userId: z.string().trim().optional(),
  email: z.string().trim().email().optional(),
  fullName: z.string().trim().max(120).optional(),
});

export async function POST(req: NextRequest) {
  if (!isMockMode()) {
    return NextResponse.json({ error: "Mock auth is disabled" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success || (!parsed.data.userId && !parsed.data.email)) {
    return NextResponse.json(
      { error: "Provide a valid email or demo account userId" },
      { status: 422 },
    );
  }

  const store = getMockStore();
  let profile = parsed.data.userId
    ? store.profiles.find((p) => p.id === parsed.data.userId)
    : undefined;

  if (!profile && parsed.data.email) {
    const email = parsed.data.email.toLowerCase();
    profile = store.profiles.find((p) => p.email.toLowerCase() === email);
    if (!profile) {
      profile = {
        id: newMockId(),
        email,
        full_name: parsed.data.fullName || email.split("@")[0] || "Mock User",
        role: "client",
        created_at: new Date().toISOString(),
      };
      store.profiles.push(profile);
    }
  }

  if (!profile) {
    return NextResponse.json({ error: "Demo account not found" }, { status: 404 });
  }

  const assignedSites = getMockAssignedSites(profile.id, profile.role);
  const res = NextResponse.json({
    id: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    role: profile.role,
    assignedSites,
    mockMode: true,
  });

  res.cookies.set(MOCK_SESSION_COOKIE, profile.id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7, // 7 days
  });

  return res;
}
