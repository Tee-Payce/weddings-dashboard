import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { isMockMode } from "@/lib/mock/config";
import { getMockAssignedSites } from "@/lib/mock/store";

async function RoleRedirect() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  if (user.role === "superadmin") {
    redirect("/admin");
  }

  if (isMockMode()) {
    const sites = getMockAssignedSites(user.userId, user.role);
    if (sites.length > 0) {
      redirect(`/sites/${sites[0].id}`);
    }
  } else {
    const sql = getDb();
    const sites = await sql<{ site_id: string }[]>`
      SELECT site_id FROM public.site_members
      WHERE user_id = ${user.userId}
      ORDER BY created_at DESC
      LIMIT 1
    `;

    if (sites.length > 0) {
      redirect(`/sites/${sites[0].site_id}`);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-6 text-center">
      <div className="max-w-sm rounded-2xl border border-border bg-surface p-8">
        <h1 className="font-display text-2xl font-medium">No site assigned yet</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your account ({user.email}) is active, but the Superadmin hasn&apos;t connected your wedding site yet.
        </p>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
          Loading dashboard…
        </div>
      }
    >
      <RoleRedirect />
    </Suspense>
  );
}
