"use client";

import { use, useCallback, useEffect, useState } from "react";
import {
  Check,
  ChevronRight,
  ExternalLink,
  Loader2,
  MessageCircle,
  Send,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  Field,
  InviteStatusBadge,
  textareaClass,
} from "@/components/ui/primitives";
import {
  DEFAULT_INVITATION_TEMPLATE,
  DEFAULT_REMINDER_TEMPLATE,
} from "@/lib/whatsapp";
import type { InvitationRow } from "@/lib/db";

interface QueueItem {
  invitationId: string;
  fullName: string;
  phoneE164: string;
  inviteCode: string;
  partySize: number;
  messageBody: string;
  waUrl: string;
}

export default function WhatsAppPage({
  params,
}: {
  params: Promise<{ siteId: string }>;
}) {
  const { siteId } = use(params);
  const [messageType, setMessageType] = useState<"invitation" | "reminder">("invitation");
  const [customBody, setCustomBody] = useState(DEFAULT_INVITATION_TEMPLATE);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [preparing, setPreparing] = useState(false);

  // Sequential Send Queue Drawer
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [queueIdx, setQueueIdx] = useState(0);
  const [sentIds, setSentIds] = useState<Set<string>>(new Set());
  const [marking, setMarking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [invRes, tplRes] = await Promise.all([
        fetch(`/api/sites/${siteId}/invitations?status=all`),
        fetch(`/api/sites/${siteId}/templates`),
      ]);
      const invJson = (await invRes.json()) as { invitations?: InvitationRow[] };
      const tplJson = (await tplRes.json()) as {
        templates?: { type: string; body: string; is_default: boolean }[];
      };
      setInvitations(invJson.invitations ?? []);

      const matchingTpl = tplJson.templates?.find(
        (t) => t.type === messageType && t.is_default,
      );
      if (matchingTpl) setCustomBody(matchingTpl.body);
    } catch {
      toast.error("Failed to load WhatsApp workspace");
    } finally {
      setLoading(false);
    }
  }, [siteId, messageType]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      void load();
    });
    return () => cancelAnimationFrame(id);
  }, [load]);

  const switchMode = (next: "invitation" | "reminder") => {
    setMessageType(next);
    setSelectedIds(new Set());
    setCustomBody(
      next === "invitation" ? DEFAULT_INVITATION_TEMPLATE : DEFAULT_REMINDER_TEMPLATE,
    );
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllByStatus = (status: "not_invited" | "pending") => {
    const ids = invitations
      .filter((i) => i.status === status && Boolean(i.phone_e164))
      .map((i) => i.id);
    setSelectedIds(new Set(ids));
  };

  const handlePrepareQueue = async () => {
    if (selectedIds.size === 0) {
      toast.error("Select at least one guest with a phone number.");
      return;
    }
    setPreparing(true);
    try {
      const res = await fetch(`/api/sites/${siteId}/whatsapp/prepare`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messageType,
          customBody,
          invitationIds: Array.from(selectedIds),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        queue?: QueueItem[];
        skippedNoPhone?: { fullName: string }[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? "Failed to build queue");
      if (!json.queue || json.queue.length === 0) {
        toast.info("None of the selected guests have a valid phone number.");
        return;
      }
      if (json.skippedNoPhone?.length) {
        toast.info(`Skipped ${json.skippedNoPhone.length} guest(s) with no phone number.`);
      }
      setQueue(json.queue);
      setQueueIdx(0);
      setSentIds(new Set());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not prepare messages");
    } finally {
      setPreparing(false);
    }
  };

  const handleMarkSent = async (item: QueueItem) => {
    setMarking(true);
    try {
      const res = await fetch(`/api/sites/${siteId}/whatsapp/mark-sent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invitationId: item.invitationId,
          messageType,
          messageBody: item.messageBody,
        }),
      });
      if (!res.ok) throw new Error("Could not mark as sent");

      setSentIds((prev) => new Set(prev).add(item.invitationId));
      if (queueIdx < queue.length - 1) {
        setQueueIdx((i) => i + 1);
      } else {
        toast.success("All messages in the queue are sent!");
        await load();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to log send");
    } finally {
      setMarking(false);
    }
  };

  const eligible = invitations.filter((i) =>
    messageType === "invitation"
      ? i.status === "not_invited" || i.status === "pending"
      : i.status === "pending",
  );

  const currentItem = queue[queueIdx];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-medium tracking-tight">
          WhatsApp Invitations &amp; Reminders
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Select guests to open pre-filled WhatsApp messages with their unique RSVP link. Zero Meta fees required.
        </p>
      </div>

      {/* Mode Switch */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => switchMode("invitation")}
          className={`rounded-full border px-4 py-1.5 text-xs font-medium cursor-pointer transition ${
            messageType === "invitation"
              ? "border-sage-deep bg-sage-soft text-sage-deep"
              : "border-border bg-surface text-muted-foreground"
          }`}
        >
          Send Invitations
        </button>
        <button
          type="button"
          onClick={() => switchMode("reminder")}
          className={`rounded-full border px-4 py-1.5 text-xs font-medium cursor-pointer transition ${
            messageType === "reminder"
              ? "border-lavender-deep bg-lavender-soft text-lavender-deep"
              : "border-border bg-surface text-muted-foreground"
          }`}
        >
          Remind Pending RSVPs
        </button>
      </div>

      {/* Message Template */}
      <Card className="p-5 space-y-3">
        <Field
          label={
            messageType === "invitation"
              ? "Invitation Message Template"
              : "Pending RSVP Reminder Template"
          }
          hint="Placeholders: {guest_name}, {full_name}, {couple_names}, {wedding_date}, {rsvp_deadline}, {rsvp_link}, {plus_one_note} (auto-adjusts by party size)"
        >
          <textarea
            rows={4}
            value={customBody}
            onChange={(e) => setCustomBody(e.target.value)}
            className={textareaClass}
          />
        </Field>
      </Card>

      {/* Guest Selection */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold">
              Select Recipients ({selectedIds.size} selected)
            </h2>
            {messageType === "invitation" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => selectAllByStatus("not_invited")}
              >
                Select All Not Invited
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={() => selectAllByStatus("pending")}
            >
              Select All Pending
            </Button>
          </div>

          <Button
            variant="sage"
            disabled={selectedIds.size === 0 || preparing}
            onClick={handlePrepareQueue}
          >
            {preparing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            Open Send Queue ({selectedIds.size})
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="w-10 py-2" />
                <th className="py-2 pr-4 font-medium">Guest</th>
                <th className="py-2 pr-4 font-medium">Phone</th>
                <th className="py-2 pr-4 font-medium">Party</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 font-medium">Reminders</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-muted-foreground">
                    <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
                    Loading guests…
                  </td>
                </tr>
              ) : eligible.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-muted-foreground">
                    {messageType === "reminder"
                      ? "No pending RSVPs right now — everyone has responded!"
                      : "Add guests in the Invite List tab first."}
                  </td>
                </tr>
              ) : (
                eligible.map((inv) => {
                  const hasPhone = Boolean(inv.phone_e164);
                  return (
                    <tr key={inv.id} className="border-b border-border/60 last:border-0">
                      <td className="py-3 pr-2">
                        <input
                          type="checkbox"
                          disabled={!hasPhone}
                          checked={selectedIds.has(inv.id)}
                          onChange={() => toggleSelect(inv.id)}
                          className="h-4 w-4 rounded accent-sage-deep"
                        />
                      </td>
                      <td className="py-3 pr-4 font-medium">{inv.full_name}</td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">
                        {inv.phone_e164 || "Missing phone"}
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        <span
                          className={`rounded-full px-2 py-0.5 font-medium ${
                            inv.party_size > 1
                              ? "bg-sage-soft text-sage-deep"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {inv.party_size > 1 ? `${inv.party_size} (plus one)` : "1 (no +1)"}
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        <InviteStatusBadge status={inv.status} />
                      </td>
                      <td className="py-3 text-xs text-muted-foreground">
                        {inv.reminder_count}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Sequential Send Queue Modal */}
      {queue.length > 0 && currentItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <Card className="w-full max-w-lg p-6 space-y-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium text-lavender-deep">
                  WhatsApp Queue · {queueIdx + 1} of {queue.length} ({sentIds.size} sent)
                </p>
                <h3 className="mt-1 font-display text-2xl font-medium">
                  {currentItem.fullName}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {currentItem.phoneE164} ·{" "}
                  {currentItem.partySize > 1
                    ? `Party of ${currentItem.partySize} (plus one allowed)`
                    : "Single invitation (no plus one)"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQueue([]);
                  load();
                }}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-border bg-sage-soft/50 p-4 text-sm whitespace-pre-wrap text-foreground/90">
              {currentItem.messageBody}
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <a
                href={currentItem.waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1"
              >
                <Button variant="sage" className="w-full" size="lg">
                  <MessageCircle className="h-4 w-4" />
                  Open in WhatsApp
                  <ExternalLink className="h-3.5 w-3.5" />
                </Button>
              </a>
              <Button
                variant="primary"
                size="lg"
                disabled={marking}
                onClick={() => handleMarkSent(currentItem)}
              >
                {marking ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : sentIds.has(currentItem.invitationId) ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
                {queueIdx < queue.length - 1 ? "Mark Sent & Next" : "Mark Sent & Finish"}
              </Button>
            </div>

            <div className="flex justify-between pt-1 text-xs text-muted-foreground">
              <button
                type="button"
                disabled={queueIdx === 0}
                onClick={() => setQueueIdx((i) => Math.max(0, i - 1))}
                className="hover:text-foreground disabled:opacity-40 cursor-pointer"
              >
                ← Previous
              </button>
              <button
                type="button"
                disabled={queueIdx === queue.length - 1}
                onClick={() => setQueueIdx((i) => Math.min(queue.length - 1, i + 1))}
                className="hover:text-foreground disabled:opacity-40 cursor-pointer"
              >
                Skip →
              </button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
