"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, MessageCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, InviteStatusBadge } from "@/components/ui/primitives";
import { formatRelativeTime } from "@/lib/utils";
import type { InvitationRow } from "@/lib/db";

interface InviteWithRsvp extends InvitationRow {
  rsvp_dietary?: string | null;
  rsvp_song?: string | null;
  rsvp_partner_name?: string | null;
  rsvp_submitted_at?: string | null;
}

interface SnapshotRow {
  id: string;
  invitation_id: string | null;
  full_name: string;
  attendance: "accept" | "decline";
  partner_name: string | null;
  contact: string;
  dietary: string | null;
  song: string | null;
  submitted_at: string;
}

type Tab = "accepted" | "declined" | "pending" | "unmatched";

export default function RsvpsPage({
  params,
}: {
  params: Promise<{ siteId: string }>;
}) {
  const { siteId } = use(params);
  const [tab, setTab] = useState<Tab>("accepted");
  const [invites, setInvites] = useState<InviteWithRsvp[]>([]);
  const [unmatched, setUnmatched] = useState<SnapshotRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [invRes, rsvpRes] = await Promise.all([
        fetch(`/api/sites/${siteId}/invitations?status=all`),
        fetch(`/api/sites/${siteId}/rsvps?matched=false`),
      ]);
      const invJson = (await invRes.json()) as { invitations?: InviteWithRsvp[] };
      const rsvpJson = (await rsvpRes.json()) as { rsvps?: SnapshotRow[] };
      setInvites(invJson.invitations ?? []);
      setUnmatched(rsvpJson.rsvps ?? []);
    } catch {
      toast.error("Failed to load RSVPs");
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

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await fetch(`/api/sites/${siteId}/rsvps/sync`, { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as {
        fetchedCount?: number;
        newlyMatched?: number;
        unmatchedCount?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? "Sync failed");
      toast.success(
        `Synced ${json.fetchedCount} RSVP(s) · ${json.newlyMatched} matched · ${json.unmatchedCount} unmatched`,
      );
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not sync RSVPs");
    } finally {
      setSyncing(false);
    }
  };

  const handleManualMatch = async (snapshotId: string, invitationId: string) => {
    if (!invitationId) return;
    try {
      const res = await fetch(
        `/api/sites/${siteId}/rsvps/${snapshotId}/match`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ invitationId }),
        },
      );
      if (!res.ok) throw new Error("Match failed");
      toast.success("RSVP matched to invitee");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not match RSVP");
    }
  };

  const accepted = invites.filter((i) => i.status === "accepted");
  const declined = invites.filter((i) => i.status === "declined");
  const pending = invites.filter((i) => i.status === "pending");

  const tabItems: { id: Tab; label: string; count: number }[] = [
    { id: "accepted", label: "Accepted", count: accepted.length },
    { id: "declined", label: "Declined", count: declined.length },
    { id: "pending", label: "Pending", count: pending.length },
    { id: "unmatched", label: "Unmatched", count: unmatched.length },
  ];

  const activeInvites =
    tab === "accepted" ? accepted : tab === "declined" ? declined : pending;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-medium tracking-tight">RSVP Responses</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Sync submissions from your wedding website and track accepted, declined, and pending guests.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/sites/${siteId}/whatsapp?mode=reminder`}>
            <Button variant="lavender" size="sm">
              <MessageCircle className="h-3.5 w-3.5" />
              Remind Pending ({pending.length})
            </Button>
          </Link>
          <Button variant="sage" size="sm" onClick={handleSync} disabled={syncing}>
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            Sync Live RSVPs
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabItems.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-full border px-4 py-1.5 text-xs font-medium transition cursor-pointer ${
              tab === t.id
                ? "border-lavender-deep bg-lavender-soft text-lavender-deep"
                : "border-border bg-surface text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label} ({t.count})
          </button>
        ))}
      </div>

      <Card className="p-4">
        {loading ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
            Loading responses…
          </div>
        ) : tab === "unmatched" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Guest Name</th>
                  <th className="py-2 pr-4 font-medium">Contact</th>
                  <th className="py-2 pr-4 font-medium">Response</th>
                  <th className="py-2 pr-4 font-medium">Link to Invite List</th>
                </tr>
              </thead>
              <tbody>
                {unmatched.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-xs text-muted-foreground">
                      Every synced RSVP is matched to your invite list.
                    </td>
                  </tr>
                ) : (
                  unmatched.map((r) => (
                    <tr key={r.id} className="border-b border-border/60 last:border-0">
                      <td className="py-3 pr-4 font-medium">{r.full_name}</td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">{r.contact}</td>
                      <td className="py-3 pr-4">
                        <InviteStatusBadge
                          status={r.attendance === "decline" ? "declined" : "accepted"}
                        />
                      </td>
                      <td className="py-3">
                        <select
                          defaultValue=""
                          onChange={(e) => handleManualMatch(r.id, e.target.value)}
                          className="h-8 rounded-lg border border-border bg-surface px-2 text-xs"
                        >
                          <option value="">Select invitee…</option>
                          {invites.map((inv) => (
                            <option key={inv.id} value={inv.id}>
                              {inv.full_name} ({inv.phone_e164 || inv.email || inv.invite_code})
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Guest</th>
                  <th className="py-2 pr-4 font-medium">Phone / Email</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 pr-4 font-medium">Dietary</th>
                  <th className="py-2 pr-4 font-medium">Song</th>
                  <th className="py-2 font-medium">Updated</th>
                </tr>
              </thead>
              <tbody>
                {activeInvites.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-muted-foreground">
                      No {tab} invitations yet.
                    </td>
                  </tr>
                ) : (
                  activeInvites.map((inv) => (
                    <tr key={inv.id} className="border-b border-border/60 last:border-0">
                      <td className="py-3 pr-4">
                        <p className="font-medium">{inv.full_name}</p>
                        {inv.rsvp_partner_name && (
                          <p className="text-[11px] text-muted-foreground">
                            +1: {inv.rsvp_partner_name}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">
                        {inv.phone_e164 || inv.email || "—"}
                      </td>
                      <td className="py-3 pr-4">
                        <InviteStatusBadge status={inv.status} />
                      </td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">
                        {inv.rsvp_dietary || "—"}
                      </td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">
                        {inv.rsvp_song || "—"}
                      </td>
                      <td className="py-3 text-xs text-muted-foreground whitespace-nowrap">
                        {inv.rsvp_submitted_at
                          ? formatRelativeTime(inv.rsvp_submitted_at)
                          : inv.reminder_count > 0
                            ? `${inv.reminder_count} reminder(s)`
                            : "Awaiting"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
