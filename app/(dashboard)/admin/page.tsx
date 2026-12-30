"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Settings2,
} from "lucide-react";
import { toast } from "sonner";
import { Button, Card, HealthBadge } from "@/components/ui/primitives";
import { formatDate, formatRelativeTime } from "@/lib/utils";
import type { HealthStatus } from "@/lib/db";

interface AdminSite {
  id: string;
  slug: string;
  name: string;
  coupleNames: string;
  weddingDate: string | null;
  baseUrl: string;
  siteStatus: HealthStatus;
  dbStatus: HealthStatus;
  siteLatencyMs: number | null;
  dbLatencyMs: number | null;
  lastCheckedAt: string | null;
  rsvpIsOpen: boolean;
  rsvpDeadline: string | null;
  counts: {
    invited: number;
    accepted: number;
    declined: number;
    pending: number;
    notInvited: number;
  };
}

export default function AdminSitesPage() {
  const [sites, setSites] = useState<AdminSite[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkingId, setCheckingId] = useState<string | null>(null);

  const loadSites = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/sites");
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? `Failed (${res.status})`);
      }
      const data = (await res.json()) as { sites: AdminSite[] };
      setSites(data.sites);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load sites");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      void loadSites();
    });
    return () => cancelAnimationFrame(id);
  }, [loadSites]);

  const runHealthCheck = async (siteId: string) => {
    setCheckingId(siteId);
    try {
      const res = await fetch(`/api/admin/sites/${siteId}/health-check`, {
        method: "POST",
      });
      const json = (await res.json().catch(() => ({}))) as {
        siteStatus?: HealthStatus;
        dbStatus?: HealthStatus;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? "Health check failed");
      toast.success(`Site: ${json.siteStatus} · DB: ${json.dbStatus}`);
      await loadSites();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Health check failed");
    } finally {
      setCheckingId(null);
    }
  };

  const onlineCount = sites.filter(
    (s) => s.siteStatus === "online" && s.dbStatus === "online",
  ).length;
  const totalInvited = sites.reduce((acc, s) => acc + s.counts.invited, 0);
  const totalAccepted = sites.reduce((acc, s) => acc + s.counts.accepted, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-medium tracking-tight text-foreground">
            Connected RSVP Sites
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Monitor live uptime, database health, RSVP windows, and client access across all weddings.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={loadSites} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Link href="/admin/sites/new">
            <Button variant="primary">
              <Plus className="h-4 w-4" />
              Connect Site
            </Button>
          </Link>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4 border-t-2 border-t-lavender">
          <p className="text-xs font-medium text-muted-foreground">Connected Sites</p>
          <p className="mt-1 text-2xl font-semibold text-foreground">{sites.length}</p>
        </Card>
        <Card className="p-4 border-t-2 border-t-sage">
          <p className="text-xs font-medium text-muted-foreground">Fully Healthy</p>
          <p className="mt-1 text-2xl font-semibold text-sage-deep">
            {onlineCount}/{sites.length}
          </p>
        </Card>
        <Card className="p-4 border-t-2 border-t-lilac">
          <p className="text-xs font-medium text-muted-foreground">Total Invitees</p>
          <p className="mt-1 text-2xl font-semibold text-foreground">{totalInvited}</p>
        </Card>
        <Card className="p-4 border-t-2 border-t-sage">
          <p className="text-xs font-medium text-muted-foreground">Confirmed RSVPs</p>
          <p className="mt-1 text-2xl font-semibold text-sage-deep">{totalAccepted}</p>
        </Card>
      </div>

      {/* Site Cards */}
      {loading ? (
        <Card className="flex items-center justify-center p-12 text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading connected sites…
        </Card>
      ) : sites.length === 0 ? (
        <Card className="p-12 text-center">
          <Activity className="mx-auto mb-3 h-8 w-8 text-lavender-deep/70" />
          <h2 className="font-display text-2xl font-medium">No RSVP sites connected yet</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            Connect your first wedding website (such as Anesu &amp; Ntando) to monitor its health,
            manage RSVPs, and invite the couple.
          </p>
          <Link href="/admin/sites/new" className="mt-5 inline-block">
            <Button variant="sage">
              <Plus className="h-4 w-4" />
              Connect First Site
            </Button>
          </Link>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {sites.map((site) => (
            <Card key={site.id} className="p-5 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="truncate font-display text-2xl font-medium text-foreground">
                      {site.name}
                    </h2>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        site.rsvpIsOpen
                          ? "bg-sage-soft text-sage-deep"
                          : "bg-lilac-soft text-lilac-deep"
                      }`}
                    >
                      {site.rsvpIsOpen ? "RSVP Open" : "RSVP Closed"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{site.coupleNames}</p>
                  <a
                    href={site.baseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-xs text-lavender-deep hover:underline"
                  >
                    {site.baseUrl}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={checkingId === site.id}
                  onClick={() => runHealthCheck(site.id)}
                >
                  {checkingId === site.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Activity className="h-3.5 w-3.5" />
                  )}
                  Ping
                </Button>
              </div>

              {/* Health pills */}
              <div className="flex flex-wrap items-center gap-2">
                <HealthBadge label="Site" status={site.siteStatus} latencyMs={site.siteLatencyMs} />
                <HealthBadge label="DB" status={site.dbStatus} latencyMs={site.dbLatencyMs} />
                <span className="text-[11px] text-muted-foreground ml-auto">
                  Checked {formatRelativeTime(site.lastCheckedAt)}
                </span>
              </div>

              {/* Stats row */}
              <div className="grid grid-cols-4 gap-2 rounded-xl bg-muted/50 p-3 text-center text-xs">
                <div>
                  <p className="text-muted-foreground">Invited</p>
                  <p className="mt-0.5 text-sm font-semibold">{site.counts.invited}</p>
                </div>
                <div>
                  <p className="text-sage-deep">Accepted</p>
                  <p className="mt-0.5 text-sm font-semibold text-sage-deep">
                    {site.counts.accepted}
                  </p>
                </div>
                <div>
                  <p className="text-lavender-deep">Pending</p>
                  <p className="mt-0.5 text-sm font-semibold text-lavender-deep">
                    {site.counts.pending}
                  </p>
                </div>
                <div>
                  <p className="text-lilac-deep">Declined</p>
                  <p className="mt-0.5 text-sm font-semibold text-lilac-deep">
                    {site.counts.declined}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                <span>Wedding: {formatDate(site.weddingDate)}</span>
                <div className="flex items-center gap-2">
                  <Link href={`/admin/sites/${site.id}`}>
                    <Button size="sm" variant="outline">
                      <Settings2 className="h-3.5 w-3.5" />
                      Manage
                    </Button>
                  </Link>
                  <Link href={`/sites/${site.id}`}>
                    <Button size="sm" variant="sage">
                      Dashboard
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
