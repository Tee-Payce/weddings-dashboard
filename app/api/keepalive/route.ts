import { connection, NextResponse } from "next/server";
import { hasAdminDbConfig, keepAlive } from "@/lib/db";

export async function GET() {
  await connection();

  if (!hasAdminDbConfig()) {
    return NextResponse.json(
      { ok: false, error: "ADMIN_DATABASE_URL is not configured" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    await keepAlive();
    const pingedAt = new Date().toISOString();
    console.log("[keepalive] pinged at", pingedAt);
    return NextResponse.json(
      { ok: true, pinged_at: pingedAt },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[keepalive] failed:", err);
    return NextResponse.json(
      { ok: false, error: String(err) },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
