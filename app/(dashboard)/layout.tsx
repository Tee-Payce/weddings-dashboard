import { Suspense } from "react";
import { DashboardShell } from "@/components/layout/DashboardShell";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
          Loading dashboard…
        </div>
      }
    >
      <DashboardShell>
        <Suspense
          fallback={
            <div className="py-12 text-center text-sm text-muted-foreground">
              Loading page…
            </div>
          }
        >
          {children}
        </Suspense>
      </DashboardShell>
    </Suspense>
  );
}
