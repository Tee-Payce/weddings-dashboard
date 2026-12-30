"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Calculator,
  CheckCircle2,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Plus,
  ShieldCheck,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isMockMode } from "@/lib/mock/config";
import { toast } from "sonner";

interface AssignedSite {
  id: string;
  slug: string;
  name: string;
  memberRole: string;
}

interface MeResponse {
  id: string;
  email: string;
  fullName: string | null;
  role: "superadmin" | "client";
  mockMode?: boolean;
  assignedSites: AssignedSite[];
}

const MOCK_MODE_ENV = isMockMode();

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<MeResponse | null>(null);

  useEffect(() => {
    fetch("/api/me")
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (res.ok) {
          setMe((await res.json()) as MeResponse);
        }
      })
      .catch(() => {});
  }, [router]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    toast.success("Signed out");
    router.replace("/login");
    router.refresh();
  };

  const siteMatch = pathname.match(/^\/sites\/([^/]+)/);
  const activeSiteId = siteMatch?.[1] ?? me?.assignedSites[0]?.id ?? null;
  const showMockBadge = MOCK_MODE_ENV || Boolean(me?.mockMode);

  const siteNav = activeSiteId
    ? [
        { href: `/sites/${activeSiteId}`, label: "Overview", icon: LayoutDashboard, exact: true },
        { href: `/sites/${activeSiteId}/guests`, label: "Invite List", icon: Users, exact: false },
        { href: `/sites/${activeSiteId}/rsvps`, label: "RSVPs", icon: CheckCircle2, exact: false },
        { href: `/sites/${activeSiteId}/whatsapp`, label: "WhatsApp", icon: MessageCircle, exact: false },
        { href: `/sites/${activeSiteId}/calculator`, label: "Calculator", icon: Calculator, exact: false },
      ]
    : [];

  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-border bg-surface/90 backdrop-blur-sm">
        <div className="flex h-16 items-center gap-2.5 border-b border-border px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-sage-deep via-lavender-deep to-lilac-deep text-white font-display italic text-lg">
            S
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">Sophia Weddings</p>
            <p className="text-[11px] text-muted-foreground">
              {me?.role === "superadmin" ? "Superadmin Console" : "Client Dashboard"}
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {me?.role === "superadmin" && (
            <div className="space-y-1">
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                Superadmin
              </p>
              <Link
                href="/admin"
                className={cn(
                  "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                  isActive("/admin", true)
                    ? "bg-lavender-soft text-lavender-deep"
                    : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                )}
              >
                <ShieldCheck className="h-4 w-4" />
                Connected Sites
              </Link>
              <Link
                href="/admin/sites/new"
                className={cn(
                  "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                  isActive("/admin/sites/new", true)
                    ? "bg-sage-soft text-sage-deep"
                    : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                )}
              >
                <Plus className="h-4 w-4" />
                Connect New Site
              </Link>
            </div>
          )}

          {siteNav.length > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between px-3 pb-1">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                  Wedding Workspace
                </p>
              </div>

              {me && me.assignedSites.length > 1 && (
                <div className="px-2 pb-2">
                  <select
                    value={activeSiteId ?? ""}
                    onChange={(e) => router.push(`/sites/${e.target.value}`)}
                    className="w-full h-9 rounded-lg border border-border bg-muted/50 px-2.5 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-lavender/50"
                  >
                    {me.assignedSites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {siteNav.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href, item.exact);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-sage-soft text-sage-deep"
                        : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          )}
        </nav>

        <div className="border-t border-border p-3 space-y-2">
          {showMockBadge && (
            <div className="flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900">
              <FlaskConical className="h-3 w-3" />
              Mock Mode Active
            </div>
          )}
          <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/50 px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-foreground">
                {me?.fullName || me?.email || "Loading…"}
              </p>
              <span className="inline-block rounded-full bg-lavender-soft px-2 py-0.5 text-[10px] font-medium capitalize text-lavender-deep">
                {me?.role ?? "—"}
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface hover:text-foreground cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-surface/90 px-4 backdrop-blur-sm md:hidden">
        <Link href={me?.role === "superadmin" ? "/admin" : activeSiteId ? `/sites/${activeSiteId}` : "/"} className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-sage-deep via-lavender-deep to-lilac-deep text-white font-display italic text-base">
            S
          </div>
          <span className="text-sm font-semibold">Sophia Weddings</span>
        </Link>
        <div className="flex items-center gap-2">
          {showMockBadge && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-900">
              <FlaskConical className="h-3 w-3" />
              Mock
            </span>
          )}
          {me?.role === "superadmin" && (
            <Link
              href="/admin"
              className="rounded-lg bg-lavender-soft px-2.5 py-1 text-xs font-medium text-lavender-deep"
            >
              Admin
            </Link>
          )}
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 md:pl-64 pb-20 md:pb-10">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </div>
      </main>

      {/* Mobile Bottom Nav */}
      {siteNav.length > 0 && (
        <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-border bg-surface/95 px-1 py-1.5 backdrop-blur-sm md:hidden">
          {siteNav.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href, item.exact);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium transition-colors",
                  active ? "text-sage-deep" : "text-muted-foreground",
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label === "Invite List" ? "Guests" : item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </div>
  );
}
