"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Loader2,
  Trash2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { Button, Card, Field, HealthBadge, inputClass } from "@/components/ui/primitives";
import { formatDate, formatRelativeTime } from "@/lib/utils";
import type { HealthStatus } from "@/lib/db";

interface SiteDetail {
  id: string;
  slug: string;
  name: string;
  coupleNames: string;
  baseUrl: string;
  weddingDate: string | null;
  rsvpIsOpen: boolean;
  rsvpDeadline: string | null;
  siteStatus: HealthStatus;
  dbStatus: HealthStatus;
  siteLatencyMs: number | null;
  dbLatencyMs: number | null;
  lastCheckedAt: string | null;
  lastError: string | null;
}

interface HealthRow {
  id: string;
  check_source: string;
  site_status: HealthStatus;
  site_latency_ms: number | null;
  db_status: HealthStatus;
  db_latency_ms: number | null;
  error_message: string | null;
  checked_at: string;
}

interface MemberRow {
  id: string;
  user_id: string;
  email: string;
  full_name: string | null;
  member_role: string;
  can_edit_config: boolean;
  created_at: string;
}

export default function ManageSitePage({
  params,
}: {
  params: Promise<{ siteId: string }>;
}) {
  const { siteId } = use(params);
  const [site, setSite] = useState<SiteDetail | null>(null);
  const [checks, setChecks] = useState<HealthRow[]>([]);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);

  // RSVP window form
  const [rsvpIsOpen, setRsvpIsOpen] = useState(true);
  const [rsvpDeadline, setRsvpDeadline] = useState("");
  const [savingWindow, setSavingWindow] = useState(false);

  // Client invite form
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState<"owner" | "planner" | "viewer">("owner");
  const [inviting, setInviting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/sites/${siteId}`);
      if (!res.ok) throw new Error("Failed to load site");
      const data = (await res.json()) as {
        site: SiteDetail;
        healthChecks: HealthRow[];
        members: MemberRow[];
      };
      setSite(data.site);
      setChecks(data.healthChecks);
      setMembers(data.members);
      setRsvpIsOpen(data.site.rsvpIsOpen);
      setRsvpDeadline(data.site.rsvpDeadline ? data.site.rsvpDeadline.slice(0, 10) : "");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error loading site");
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

  const handleHealthCheck = async () => {
    setChecking(true);
    try {
      const res = await fetch(`/api/admin/sites/${siteId}/health-check`, { method: "POST" });
      if (!res.ok) throw new Error("Health check failed");
      const json = (await res.json()) as { siteStatus: HealthStatus; dbStatus: HealthStatus };
      toast.success(`Site: ${json.siteStatus} · DB: ${json.dbStatus}`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Health check failed");
    } finally {
      setChecking(false);
    }
  };

  const handleSaveRsvpWindow = async (nextOpen: boolean) => {
    setSavingWindow(true);
    try {
      const res = await fetch(`/api/admin/sites/${siteId}/rsvp-window`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rsvpIsOpen: nextOpen,
          rsvpDeadline: rsvpDeadline ? new Date(`${rsvpDeadline}T23:59:59Z`).toISOString() : null,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        pushedToRemote?: boolean;
        note?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? "Failed to update RSVP window");
      toast.success(
        json.pushedToRemote
          ? nextOpen
            ? "RSVP opened/extended & synced to site."
            : "RSVP closed & synced to site."
          : json.note ?? "RSVP window saved in Admin DB.",
      );
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSavingWindow(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviting(true);
    try {
      const res = await fetch(`/api/admin/sites/${siteId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          fullName: inviteName.trim(),
          memberRole: inviteRole,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        invitedNewUser?: boolean;
      };
      if (!res.ok) throw new Error(json.error ?? "Failed to add client access");
      toast.success(
        json.invitedNewUser
          ? "Invite email sent & access granted!"
          : "Access granted to existing user.",
      );
      setInviteEmail("");
      setInviteName("");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add client");
    } finally {
      setInviting(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    try {
      const res = await fetch(`/api/admin/sites/${siteId}/members/${memberId}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to revoke access");
      toast.success("Client access revoked");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to revoke access");
    }
  };

  if (loading) {
    return (
      <Card className="flex items-center justify-center p-12 text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading site controls…
      </Card>
    );
  }

  if (!site) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm text-muted-foreground">Site not found.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Connected Sites
          </Link>
          <h1 className="mt-1 font-display text-3xl font-medium">{site.name}</h1>
          <p className="text-sm text-muted-foreground">{site.baseUrl}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={handleHealthCheck} disabled={checking}>
            {checking ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Activity className="h-4 w-4" />
            )}
            Run Health Check
          </Button>
          <Link href={`/sites/${site.id}`}>
            <Button variant="sage">
              Open Workspace
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Health Status */}
        <Card className="p-5 space-y-4">
          <h2 className="text-sm font-semibold text-foreground">Live Health Status</h2>
          <div className="flex flex-wrap gap-2">
            <HealthBadge label="Site" status={site.siteStatus} latencyMs={site.siteLatencyMs} />
            <HealthBadge label="Database" status={site.dbStatus} latencyMs={site.dbLatencyMs} />
          </div>
          <p className="text-xs text-muted-foreground">
            Last checked: {formatRelativeTime(site.lastCheckedAt)} · Wedding:{" "}
            {formatDate(site.weddingDate)}
          </p>
          {site.lastError && (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {site.lastError}
            </p>
          )}
        </Card>

        {/* RSVP Close / Extend */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <CalendarClock className="h-4 w-4 text-lavender-deep" />
              RSVP Window (Close / Extend)
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                rsvpIsOpen
                  ? "bg-sage-soft text-sage-deep"
                  : "bg-lilac-soft text-lilac-deep"
              }`}
            >
              {rsvpIsOpen ? "Open" : "Closed"}
            </span>
          </div>

          <Field label="RSVP Deadline Date">
            <input
              type="date"
              className={inputClass}
              value={rsvpDeadline}
              onChange={(e) => setRsvpDeadline(e.target.value)}
            />
          </Field>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="sage"
              disabled={savingWindow}
              onClick={() => handleSaveRsvpWindow(true)}
            >
              {savingWindow && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Open / Extend Deadline
            </Button>
            <Button
              variant="danger"
              disabled={savingWindow}
              onClick={() => handleSaveRsvpWindow(false)}
            >
              Close RSVPs
            </Button>
          </div>
        </Card>
      </div>

      {/* Client Access Management */}
      <Card className="p-5 space-y-5">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <UserPlus className="h-4 w-4 text-sage-deep" />
            Client Access
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Add the bride, groom, or planner email. New users receive a Supabase Auth invite email automatically.
          </p>
        </div>

        <form onSubmit={handleAddMember} className="grid grid-cols-1 gap-3 sm:grid-cols-4 items-end">
          <Field label="Client Email *">
            <input
              required
              type="email"
              className={inputClass}
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="couple@example.com"
            />
          </Field>
          <Field label="Full Name">
            <input
              className={inputClass}
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="Anesu Mare"
            />
          </Field>
          <Field label="Access Role">
            <select
              className={inputClass}
              value={inviteRole}
              onChange={(e) =>
                setInviteRole(e.target.value as "owner" | "planner" | "viewer")
              }
            >
              <option value="owner">Owner (Couple)</option>
              <option value="planner">Planner</option>
              <option value="viewer">Viewer</option>
            </select>
          </Field>
          <Button type="submit" variant="lavender" disabled={inviting}>
            {inviting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UserPlus className="h-4 w-4" />
            )}
            Grant Access
          </Button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="py-2 pr-4 font-medium">User</th>
                <th className="py-2 pr-4 font-medium">Role</th>
                <th className="py-2 pr-4 font-medium">Added</th>
                <th className="py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {members.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-xs text-muted-foreground">
                    No client users assigned yet.
                  </td>
                </tr>
              ) : (
                members.map((m) => (
                  <tr key={m.id} className="border-b border-border/60 last:border-0">
                    <td className="py-3 pr-4">
                      <p className="font-medium text-foreground">{m.full_name || m.email}</p>
                      <p className="text-xs text-muted-foreground">{m.email}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <span className="rounded-full bg-lavender-soft px-2.5 py-0.5 text-xs font-medium capitalize text-lavender-deep">
                        {m.member_role}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-xs text-muted-foreground">
                      {formatDate(m.created_at)}
                    </td>
                    <td className="py-3 text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleRemoveMember(m.id)}
                        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Revoke
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Recent Health History */}
      <Card className="p-5 space-y-4">
        <h2 className="text-sm font-semibold text-foreground">Recent Health Check History</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="py-2 pr-4 font-medium">Time</th>
                <th className="py-2 pr-4 font-medium">Source</th>
                <th className="py-2 pr-4 font-medium">Site</th>
                <th className="py-2 pr-4 font-medium">Database</th>
                <th className="py-2 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody>
              {checks.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-muted-foreground">
                    No health checks recorded yet. Click &ldquo;Run Health Check&rdquo; above.
                  </td>
                </tr>
              ) : (
                checks.map((c) => (
                  <tr key={c.id} className="border-b border-border/60 last:border-0">
                    <td className="py-2.5 pr-4 whitespace-nowrap text-muted-foreground">
                      {formatRelativeTime(c.checked_at)}
                    </td>
                    <td className="py-2.5 pr-4 capitalize">{c.check_source}</td>
                    <td className="py-2.5 pr-4">
                      <HealthBadge label="" status={c.site_status} latencyMs={c.site_latency_ms} />
                    </td>
                    <td className="py-2.5 pr-4">
                      <HealthBadge label="" status={c.db_status} latencyMs={c.db_latency_ms} />
                    </td>
                    <td className="py-2.5 text-muted-foreground">{c.error_message || "OK"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
