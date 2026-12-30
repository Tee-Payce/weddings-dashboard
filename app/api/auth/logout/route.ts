import { NextResponse } from "next/server";
import { createSupabaseServerClient, hasSupabaseEnv } from "@/lib/supabase/server";
import { isMockMode, MOCK_SESSION_COOKIE } from "@/lib/mock/config";

export async function POST() {
  if (isMockMode()) {
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(MOCK_SESSION_COOKIE);
    return res;
  }
  if (hasSupabaseEnv()) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  return NextResponse.json({ ok: true });
}
