import { connection } from "next/server";

export async function GET() {
  await connection();
  return new Response("ok", {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
