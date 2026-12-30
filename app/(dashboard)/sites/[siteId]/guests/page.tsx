"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Papa from "papaparse";
import {
  Download,
  FileSpreadsheet,
  Loader2,
  MessageCircle,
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
import {
  isContactPickerSupported,
  parseVCard,
  pickPhoneContacts,
  type PickedContact,
} from "@/lib/contacts";
import { COUNTRY_OPTIONS } from "@/lib/phone";
import type { InvitationRow } from "@/lib/db";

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
      toast.success("Guest removed");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete guest");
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
                  <td colSpan={6} className="py-10 text-center text-xs text-muted-foreground">
                    No guests yet. Use the importer above to pick contacts from your phone or upload a list.
                  </td>
                </tr>
              ) : (
                invitations.map((inv) => (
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
                    <td className="py-3 pr-4 text-xs">{inv.party_size}</td>
                    <td className="py-3 pr-4">
                      <InviteStatusBadge status={inv.status} />
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(inv.id)}
                        className="rounded-lg p-1.5 text-muted-foreground hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        title="Remove guest"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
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
