"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Calculator,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MessageCircle,
  RefreshCw,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button, Card, HealthBadge } from "@/components/ui/primitives";
import { formatCurrency, formatDate, formatRelativeTime } from "@/lib/utils";
import type { BudgetCalculation } from "@/lib/calculations";
import type { HealthStatus } from "@/lib/db";

interface OverviewData {
  site: {
    id: string;
    name: string;
    coupleNames: string;
    weddingDate: string | null;
    baseUrl: string;
    rsvpIsOpen: boolean;
    rsvpDeadline: string | null;
    siteStatus: HealthStatus;
    dbStatus: HealthStatus;
    siteLatencyMs: number | null;
    dbLatencyMs: number | null;
    lastCheckedAt: string | null;
    lastRsvpSyncAt: string | null;
  };
  counts: {
    totalInvitations: number;
    accepted: number;
    declined: number;
    pending: number;
    notInvited: number;
    unmatchedRsvps: number;
  };
  budget: BudgetCalculation;
}

export default function SiteOverviewPage({
  params,
}: {
  params: Promise<{ siteId: string }>;
}) {
  const { siteId } = use(params);
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/sites/${siteId}/overview`);
      const json = (await res.json().catch(() => ({}))) as OverviewData & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Could not load overview");
      setData(json);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, [siteId]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      void load();
    });
    return () => cancelAnimationFrame(id);
  }, [load]);

  const handleSyncRsvps = async () => {
    setSyncing(true);
    try {
      const res = await fetch(`/api/sites/${siteId}/rsvps/sync`, { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as {
        fetchedCount?: number;
        newlyMatched?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? "RSVP sync failed");
      toast.success(`Synced ${json.fetchedCount} RSVPs (${json.newlyMatched} matched)`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  };

  if (loading) {
    return (
      <Card className="flex items-center justify-center p-12 text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading wedding overview…
      </Card>
    );
  }

  if (!data) return null;

  const { site, counts, budget } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-3xl font-medium tracking-tight">{site.name}</h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                site.rsvpIsOpen
                  ? "bg-sage-soft text-sage-deep"
                  : "bg-lilac-soft text-lilac-deep"
              }`}
            >
              {site.rsvpIsOpen ? "RSVP Open" : "RSVP Closed"}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {site.coupleNames} · Wedding: {formatDate(site.weddingDate)} · RSVP Deadline:{" "}
            {formatDate(site.rsvpDeadline)}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <HealthBadge label="Site" status={site.siteStatus} latencyMs={site.siteLatencyMs} />
            <HealthBadge label="DB" status={site.dbStatus} latencyMs={site.dbLatencyMs} />
            <a
              href={site.baseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-lavender-deep hover:underline ml-1"
            >
              Visit RSVP Site
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <Button variant="outline" onClick={handleSyncRsvps} disabled={syncing}>
          <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
          Sync RSVPs
        </Button>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4 border-t-2 border-t-lavender">
          <p className="text-xs text-muted-foreground">Invitations</p>
          <p className="mt-1 text-2xl font-semibold">{counts.totalInvitations}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {budget.headcount.totalInvited} total guests
          </p>
        </Card>
        <Card className="p-4 border-t-2 border-t-sage">
          <p className="text-xs text-sage-deep">Accepted</p>
          <p className="mt-1 text-2xl font-semibold text-sage-deep">{counts.accepted}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {budget.headcount.accepted} confirmed seats
          </p>
        </Card>
        <Card className="p-4 border-t-2 border-t-lavender">
          <p className="text-xs text-lavender-deep">Pending</p>
          <p className="mt-1 text-2xl font-semibold text-lavender-deep">{counts.pending}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {counts.notInvited} not sent yet
          </p>
        </Card>
        <Card className="p-4 border-t-2 border-t-lilac">
          <p className="text-xs text-lilac-deep">Declined</p>
          <p className="mt-1 text-2xl font-semibold text-lilac-deep">{counts.declined}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {counts.unmatchedRsvps > 0
              ? `${counts.unmatchedRsvps} unmatched RSVP(s)`
              : `Synced ${formatRelativeTime(site.lastRsvpSyncAt)}`}
          </p>
        </Card>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href={`/sites/${siteId}/guests`}>
          <Card className="h-full p-5 transition hover:border-sage/70">
            <Users className="h-5 w-5 text-sage-deep" />
            <h3 className="mt-3 text-sm font-semibold">Build Invite List</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Import contacts from your phone, `.vcf`, or `.csv` and save to your list.
            </p>
          </Card>
        </Link>

        <Link href={`/sites/${siteId}/whatsapp`}>
          <Card className="h-full p-5 transition hover:border-lavender/80">
            <MessageCircle className="h-5 w-5 text-lavender-deep" />
            <h3 className="mt-3 text-sm font-semibold">WhatsApp Invites</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Send personalized RSVP links and remind pending guests on WhatsApp.
            </p>
          </Card>
        </Link>

        <Link href={`/sites/${siteId}/rsvps`}>
          <Card className="h-full p-5 transition hover:border-lilac/80">
            <CheckCircle2 className="h-5 w-5 text-lilac-deep" />
            <h3 className="mt-3 text-sm font-semibold">Track Responses</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              View accepted, declined, pending, dietary notes, and song requests.
            </p>
          </Card>
        </Link>

        <Link href={`/sites/${siteId}/calculator`}>
          <Card className="h-full p-5 transition hover:border-sage/70">
            <Calculator className="h-5 w-5 text-sage-deep" />
            <h3 className="mt-3 text-sm font-semibold">Tables &amp; Budget</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Est. {budget.estimated.tablesNeeded} tables (
              {formatCurrency(budget.estimated.totalCost, budget.settings.currency)}) · Actual{" "}
              {budget.actual.tablesNeeded} tables (
              {formatCurrency(budget.actual.totalCost, budget.settings.currency)})
            </p>
          </Card>
        </Link>
      </div>
    </div>
  );
}
