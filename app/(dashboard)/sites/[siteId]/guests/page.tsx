"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Papa from "papaparse";
import {
  Check,
  Download,
  FileSpreadsheet,
  Loader2,
  MessageCircle,
  Pencil,
  Search,
  Smartphone,
  Trash2,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  Field,
  InviteStatusBadge,
  inputClass,
} from "@/components/ui/primitives";
import { ContactImportGuide } from "@/components/guests/ContactImportGuide";
import {
  isContactPickerSupported,
  parseVCard,
  pickPhoneContacts,
  type PickedContact,
} from "@/lib/contacts";
import { COUNTRY_OPTIONS } from "@/lib/phone";
import type { InvitationRow, InviteStatus } from "@/lib/db";

interface EditGuestForm {
  fullName: string;
  phone: string;
  email: string;
  partySize: number;
  plusOneAllowed: boolean;
  groupTag: string;
  status: InviteStatus;
}

interface PreviewContact extends PickedContact {
  selected: boolean;
  partySize: number;
  plusOneAllowed: boolean;
  groupTag: string;
}

export default function GuestsPage({
  params,
}: {
  params: Promise<{ siteId: string }>;
}) {
  const { siteId } = use(params);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [defaultCountry, setDefaultCountry] = useState("ZW");
  const [pickerSupported, setPickerSupported] = useState(false);

  // Import preview modal
  const [importSource, setImportSource] = useState<"contact_picker" | "vcard" | "csv">("contact_picker");
  const [previewList, setPreviewList] = useState<PreviewContact[]>([]);
  const [savingBulk, setSavingBulk] = useState(false);
  const vcfRef = useRef<HTMLInputElement>(null);
  const csvRef = useRef<HTMLInputElement>(null);

  // Manual quick add modal
  const [showAdd, setShowAdd] = useState(false);
  const [manualForm, setManualForm] = useState({
    fullName: "",
    phone: "",
    email: "",
    partySize: 1,
    plusOneAllowed: false,
    groupTag: "",
  });
  const [addingManual, setAddingManual] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  // Inline row edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<EditGuestForm>({
    fullName: "",
    phone: "",
    email: "",
    partySize: 1,
    plusOneAllowed: false,
    groupTag: "",
    status: "not_invited",
  });
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setPickerSupported(isContactPickerSupported());
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ status: statusFilter, search });
      const res = await fetch(`/api/sites/${siteId}/invitations?${qs}`);
      const json = (await res.json().catch(() => ({}))) as {
        invitations?: InvitationRow[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? "Failed to load invite list");
      setInvitations(json.invitations ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load guests");
    } finally {
      setLoading(false);
    }
  }, [siteId, statusFilter, search]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      void load();
    });
    return () => cancelAnimationFrame(id);
  }, [load]);

  const openPreview = (contacts: PickedContact[], source: "contact_picker" | "vcard" | "csv") => {
    if (contacts.length === 0) {
      toast.info("No contacts found in selection.");
      return;
    }
    setImportSource(source);
    setPreviewList(
      contacts.map((c) => ({
        ...c,
        selected: true,
        partySize: 1,
        plusOneAllowed: false,
        groupTag: "",
      })),
    );
  };

  const handlePhoneContacts = async () => {
    try {
      const picked = await pickPhoneContacts();
      openPreview(picked, "contact_picker");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not access phone contacts",
      );
    }
  };

  const handleVcfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseVCard(text);
    openPreview(parsed, "vcard");
    e.target.value = "";
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (result) => {
        const mapped: PickedContact[] = result.data
          .map((row) => {
            const keys = Object.keys(row);
            const findVal = (patterns: string[]) => {
              const k = keys.find((key) =>
                patterns.some((p) => key.toLowerCase().includes(p)),
              );
              return k ? (row[k] ?? "").trim() : "";
            };
            const firstName = findVal(["first name", "given"]);
            const lastName = findVal(["last name", "family"]);
            const fullName =
              findVal(["full name", "name"]) || `${firstName} ${lastName}`.trim();
            const phone = findVal(["phone", "mobile", "tel", "whatsapp"]);
            const email = findVal(["email", "e-mail"]);
            return { fullName, phone, email };
          })
          .filter((c) => c.fullName || c.phone || c.email);
        openPreview(mapped, "csv");
      },
      error: () => toast.error("Could not parse CSV file"),
    });
    e.target.value = "";
  };

  const handleSavePreview = async () => {
    const selected = previewList.filter((c) => c.selected);
    if (selected.length === 0) {
      toast.error("Select at least one contact to save.");
      return;
    }
    setSavingBulk(true);
    try {
      const res = await fetch(`/api/sites/${siteId}/invitations/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: importSource,
          defaultCountry,
          contacts: selected.map((c) => ({
            fullName: c.fullName,
            phone: c.phone,
            email: c.email,
            partySize: c.partySize,
            plusOneAllowed: c.plusOneAllowed,
            groupTag: c.groupTag || null,
          })),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        insertedCount?: number;
        skippedDuplicates?: unknown[];
        invalid?: unknown[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? "Bulk import failed");
      toast.success(
        `Saved ${json.insertedCount} guest(s)` +
          (json.skippedDuplicates?.length
            ? ` · ${json.skippedDuplicates.length} duplicate(s) skipped`
            : "") +
          (json.invalid?.length ? ` · ${json.invalid.length} invalid` : ""),
      );
      setPreviewList([]);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save contacts");
    } finally {
      setSavingBulk(false);
    }
  };

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingManual(true);
    try {
      const res = await fetch(`/api/sites/${siteId}/invitations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...manualForm, defaultCountry }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Failed to add guest");
      toast.success("Guest added to invite list");
      setManualForm({
        fullName: "",
        phone: "",
        email: "",
        partySize: 1,
        plusOneAllowed: false,
        groupTag: "",
      });
      setShowAdd(false);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add guest");
    } finally {
      setAddingManual(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/sites/${siteId}/invitations/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Delete failed");
      if (editingId === id) setEditingId(null);
      toast.success("Guest removed");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete guest");
    }
  };

  const startEdit = (inv: InvitationRow) => {
    setEditingId(inv.id);
    setEditForm({
      fullName: inv.full_name,
      phone: inv.phone_e164 || inv.phone_raw || "",
      email: inv.email || "",
      partySize: inv.party_size,
      plusOneAllowed: inv.plus_one_allowed,
      groupTag: inv.group_tag || "",
      status: inv.status,
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
  };

  const handleSaveEdit = async (id: string) => {
    const trimmedName = editForm.fullName.trim();
    if (!trimmedName) {
      toast.error("Full name is required.");
      return;
    }

    setSavingEdit(true);
    try {
      const res = await fetch(`/api/sites/${siteId}/invitations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: trimmedName,
          phone: editForm.phone.trim() || null,
          email: editForm.email.trim() || null,
          defaultCountry,
          partySize: Math.min(20, Math.max(1, Number(editForm.partySize) || 1)),
          plusOneAllowed: editForm.plusOneAllowed,
          groupTag: editForm.groupTag.trim() || null,
          status: editForm.status,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        invitation?: InvitationRow;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? "Could not update guest");

      if (json.invitation) {
        const updated = json.invitation;
        setInvitations((prev) => {
          if (statusFilter !== "all" && updated.status !== statusFilter) {
            return prev.filter((item) => item.id !== id);
          }
          return prev.map((item) => (item.id === id ? updated : item));
        });
      } else {
        await load();
      }
      setEditingId(null);
      toast.success("Guest updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update guest");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleEditKeyDown = (e: React.KeyboardEvent, id: string) => {
    if (e.key === "Escape") {
      e.preventDefault();
      cancelEdit();
    } else if (e.key === "Enter" && !savingEdit) {
      const target = e.target as HTMLElement;
      const isTextInput =
        target.tagName === "INPUT" &&
        !["checkbox", "radio", "button", "submit"].includes(
          (target as HTMLInputElement).type,
        );
      if (isTextInput) {
        e.preventDefault();
        void handleSaveEdit(id);
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Hidden file pickers */}
      <input
        ref={vcfRef}
        type="file"
        accept=".vcf,text/vcard"
        className="hidden"
        onChange={handleVcfUpload}
      />
      <input
        ref={csvRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={handleCsvUpload}
      />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-medium tracking-tight">Invite List</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Select guests from your phone contacts, vCard (`.vcf`), CSV, or manual entry.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href={`/api/sites/${siteId}/export/guests?format=csv`}>
            <Button variant="outline" size="sm">
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
          </a>
          <Link href={`/sites/${siteId}/whatsapp`}>
            <Button variant="lavender" size="sm">
              <MessageCircle className="h-3.5 w-3.5" />
              Send on WhatsApp
            </Button>
          </Link>
        </div>
      </div>

      {/* Contact Importer Card */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold">Import Contacts</h2>
            <p className="text-xs text-muted-foreground">
              {pickerSupported
                ? "Direct phone contact picker is supported on this browser."
                : "Tip: On iPhone/desktop, export contacts as .vcf or .csv (Android Chrome supports direct phone contact picking)."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Default Region:</span>
            <select
              value={defaultCountry}
              onChange={(e) => setDefaultCountry(e.target.value)}
              className="h-8 rounded-lg border border-border bg-surface px-2 text-xs font-medium"
            >
              {COUNTRY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label} ({c.dial})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="sage"
            onClick={handlePhoneContacts}
            disabled={!pickerSupported}
            title={
              pickerSupported
                ? "Open phone contacts"
                : "Available on Chrome / Edge for Android over HTTPS"
            }
          >
            <Smartphone className="h-4 w-4" />
            Select Phone Contacts
          </Button>
          <Button variant="outline" onClick={() => vcfRef.current?.click()}>
            <Upload className="h-4 w-4" />
            Upload vCard (.vcf)
          </Button>
          <Button variant="outline" onClick={() => csvRef.current?.click()}>
            <FileSpreadsheet className="h-4 w-4" />
            Upload CSV
          </Button>
          <Button variant="primary" onClick={() => setShowAdd((v) => !v)}>
            <UserPlus className="h-4 w-4" />
            Add Manually
          </Button>
        </div>

        {showAdd && (
          <form
            onSubmit={handleManualAdd}
            className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-muted/40 p-4 sm:grid-cols-6 items-end"
          >
            <div className="sm:col-span-2">
              <Field label="Full Name *">
                <input
                  required
                  className={inputClass}
                  value={manualForm.fullName}
                  onChange={(e) => setManualForm({ ...manualForm, fullName: e.target.value })}
                  placeholder="Tatenda Moyo"
                />
              </Field>
            </div>
            <Field label="Phone">
              <input
                className={inputClass}
                value={manualForm.phone}
                onChange={(e) => setManualForm({ ...manualForm, phone: e.target.value })}
                placeholder="0771234567"
              />
            </Field>
            <Field label="Email">
              <input
                type="email"
                className={inputClass}
                value={manualForm.email}
                onChange={(e) => setManualForm({ ...manualForm, email: e.target.value })}
                placeholder="optional"
              />
            </Field>
            <Field label="Party Size">
              <input
                type="number"
                min={1}
                max={20}
                className={inputClass}
                value={manualForm.partySize}
                onChange={(e) =>
                  setManualForm({ ...manualForm, partySize: Number(e.target.value) || 1 })
                }
              />
            </Field>
            <Button type="submit" variant="sage" disabled={addingManual}>
              {addingManual ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
            </Button>
          </form>
        )}
      </Card>

      {/* How-to Guide for Exporting, Importing & Setting Individual Invites */}
      <ContactImportGuide
        open={showGuide}
        onToggle={() => setShowGuide((v) => !v)}
      />

      {/* Contact Selection Preview Modal */}
      {previewList.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <Card className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold">
                  Review Selected Contacts ({previewList.filter((c) => c.selected).length}/
                  {previewList.length})
                </h3>
                <p className="text-xs text-muted-foreground">
                  Uncheck anyone you don&apos;t want to invite, adjust party size, then save.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewList([])}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-border px-5">
              {previewList.map((c, idx) => (
                <div key={idx} className="flex items-center gap-3 py-3 text-sm">
                  <input
                    type="checkbox"
                    checked={c.selected}
                    onChange={(e) =>
                      setPreviewList((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, selected: e.target.checked } : item,
                        ),
                      )
                    }
                    className="h-4 w-4 rounded accent-sage-deep"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{c.fullName}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[c.phone, c.email].filter(Boolean).join(" · ") || "No phone/email"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-muted-foreground">Seats:</span>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={c.partySize}
                      onChange={(e) =>
                        setPreviewList((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, partySize: Number(e.target.value) || 1 }
                              : item,
                          ),
                        )
                      }
                      className="h-8 w-14 rounded-lg border border-border px-2 text-center"
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
              <Button variant="outline" onClick={() => setPreviewList([])}>
                Cancel
              </Button>
              <Button variant="sage" onClick={handleSavePreview} disabled={savingBulk}>
                {savingBulk && <Loader2 className="h-4 w-4 animate-spin" />}
                Save {previewList.filter((c) => c.selected).length} to Invite List
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Filters & Table */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, email, or group…"
              className={`${inputClass} pl-9`}
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
          >
            <option value="all">All Statuses</option>
            <option value="not_invited">Not Invited</option>
            <option value="pending">Pending</option>
            <option value="accepted">Accepted</option>
            <option value="declined">Declined</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="py-2 pr-4 font-medium">Guest</th>
                <th className="py-2 pr-4 font-medium">Contact</th>
                <th className="py-2 pr-4 font-medium">Code</th>
                <th className="py-2 pr-4 font-medium">Seats</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 text-right font-medium">Action</th>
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
              ) : invitations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-muted-foreground space-y-2">
                    <p>
                      No guests yet. Use the importer above to pick contacts from your phone or upload a list.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowGuide(true)}
                      className="font-medium text-sage-deep underline underline-offset-2 hover:opacity-80 cursor-pointer"
                    >
                      Need help exporting from iPhone or Android? Open the How-to Guide
                    </button>
                  </td>
                </tr>
              ) : (
                invitations.map((inv) => {
                  const isEditing = editingId === inv.id;
                  if (isEditing) {
                    return (
                      <tr
                        key={inv.id}
                        className="border-b border-border/60 bg-sage-soft/25 last:border-0"
                        onKeyDown={(e) => handleEditKeyDown(e, inv.id)}
                      >
                        <td className="py-2.5 pr-3 align-top">
                          <div className="space-y-1.5 min-w-[160px]">
                            <input
                              type="text"
                              autoFocus
                              aria-label="Full Name"
                              value={editForm.fullName}
                              onChange={(e) =>
                                setEditForm((prev) => ({ ...prev, fullName: e.target.value }))
                              }
                              placeholder="Full name"
                              className="h-8 w-full rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-foreground focus:border-lavender-deep focus:outline-none focus:ring-2 focus:ring-lavender/50"
                            />
                            <input
                              type="text"
                              aria-label="Group tag"
                              value={editForm.groupTag}
                              onChange={(e) =>
                                setEditForm((prev) => ({ ...prev, groupTag: e.target.value }))
                              }
                              placeholder="Group (e.g. Family)"
                              className="h-7 w-full rounded-lg border border-border bg-surface px-2.5 text-[11px] text-muted-foreground focus:border-lavender-deep focus:outline-none focus:ring-2 focus:ring-lavender/50"
                            />
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 align-top">
                          <div className="space-y-1.5 min-w-[160px]">
                            <input
                              type="text"
                              aria-label="Phone"
                              value={editForm.phone}
                              onChange={(e) =>
                                setEditForm((prev) => ({ ...prev, phone: e.target.value }))
                              }
                              placeholder="Phone (e.g. 0771234567)"
                              className="h-8 w-full rounded-lg border border-border bg-surface px-2.5 text-xs text-foreground focus:border-lavender-deep focus:outline-none focus:ring-2 focus:ring-lavender/50"
                            />
                            <input
                              type="email"
                              aria-label="Email"
                              value={editForm.email}
                              onChange={(e) =>
                                setEditForm((prev) => ({ ...prev, email: e.target.value }))
                              }
                              placeholder="Email (optional)"
                              className="h-7 w-full rounded-lg border border-border bg-surface px-2.5 text-[11px] text-muted-foreground focus:border-lavender-deep focus:outline-none focus:ring-2 focus:ring-lavender/50"
                            />
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 align-top font-mono text-xs text-muted-foreground">
                          <span className="inline-flex h-8 items-center">{inv.invite_code}</span>
                        </td>
                        <td className="py-2.5 pr-3 align-top">
                          <div className="space-y-1.5">
                            <input
                              type="number"
                              min={1}
                              max={20}
                              aria-label="Seats"
                              value={editForm.partySize}
                              onChange={(e) =>
                                setEditForm((prev) => ({
                                  ...prev,
                                  partySize: Math.min(
                                    20,
                                    Math.max(1, Number(e.target.value) || 1),
                                  ),
                                }))
                              }
                              className="h-8 w-16 rounded-lg border border-border bg-surface px-2 text-center text-xs text-foreground focus:border-lavender-deep focus:outline-none focus:ring-2 focus:ring-lavender/50"
                            />
                            <label className="flex items-center gap-1 text-[11px] text-muted-foreground cursor-pointer whitespace-nowrap">
                              <input
                                type="checkbox"
                                checked={editForm.plusOneAllowed}
                                onChange={(e) =>
                                  setEditForm((prev) => ({
                                    ...prev,
                                    plusOneAllowed: e.target.checked,
                                  }))
                                }
                                className="h-3.5 w-3.5 rounded accent-sage-deep"
                              />
                              +1 allowed
                            </label>
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 align-top">
                          <select
                            aria-label="Status"
                            value={editForm.status}
                            onChange={(e) =>
                              setEditForm((prev) => ({
                                ...prev,
                                status: e.target.value as InviteStatus,
                              }))
                            }
                            className="h-8 rounded-lg border border-border bg-surface px-2 text-xs text-foreground focus:border-lavender-deep focus:outline-none focus:ring-2 focus:ring-lavender/50"
                          >
                            <option value="not_invited">Not Invited</option>
                            <option value="pending">Pending</option>
                            <option value="accepted">Accepted</option>
                            <option value="declined">Declined</option>
                          </select>
                        </td>
                        <td className="py-2.5 text-right align-top">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleSaveEdit(inv.id)}
                              disabled={savingEdit}
                              className="rounded-lg bg-sage-deep p-1.5 text-white hover:bg-sage-deep/90 disabled:opacity-50 cursor-pointer"
                              title="Save changes (Enter)"
                              aria-label="Save changes"
                            >
                              {savingEdit ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Check className="h-4 w-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={cancelEdit}
                              disabled={savingEdit}
                              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50 cursor-pointer"
                              title="Cancel (Esc)"
                              aria-label="Cancel editing"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <tr key={inv.id} className="border-b border-border/60 last:border-0">
                      <td className="py-3 pr-4">
                        <p className="font-medium text-foreground">{inv.full_name}</p>
                        {inv.group_tag && (
                          <span className="text-[11px] text-muted-foreground">{inv.group_tag}</span>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-xs text-muted-foreground">
                        <p>{inv.phone_e164 || inv.phone_raw || "—"}</p>
                        {inv.email && <p>{inv.email}</p>}
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">
                        {inv.invite_code}
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        <span>{inv.party_size}</span>
                        {inv.plus_one_allowed && (
                          <span className="ml-1.5 rounded-full bg-sage-soft px-1.5 py-0.5 text-[10px] font-medium text-sage-deep">
                            +1
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4">
                        <InviteStatusBadge status={inv.status} />
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(inv)}
                            className="rounded-lg p-1.5 text-muted-foreground hover:bg-lavender-soft hover:text-lavender-deep cursor-pointer"
                            title="Edit guest"
                            aria-label={`Edit ${inv.full_name}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(inv.id)}
                            className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            title="Remove guest"
                            aria-label={`Remove ${inv.full_name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
