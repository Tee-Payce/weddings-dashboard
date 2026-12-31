"use client";

import { useState } from "react";
import {
  Apple,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  ListChecks,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

type GuideTab = "ios" | "android" | "import" | "csv";

const TABS: Array<{ id: GuideTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "ios", label: "iOS (iPhone)", icon: Apple },
  { id: "android", label: "Android", icon: Smartphone },
  { id: "import", label: "Import & Set Invites", icon: ListChecks },
  { id: "csv", label: "CSV Format", icon: FileSpreadsheet },
];

const SAMPLE_CSV = [
  "Full Name,Phone,Email",
  "Tatenda Moyo,0771234567,tatenda@example.com",
  "Rudo & Farai Ncube,+263772345678,rudo@example.com",
  "Chipo Dube,0783456789,",
].join("\n");

function StepItem({
  step,
  title,
  children,
}: {
  step: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sage-soft text-xs font-semibold text-sage-deep">
        {step}
      </span>
      <div className="min-w-0 space-y-1 text-xs leading-relaxed text-foreground/85">
        <p className="font-semibold text-foreground">{title}</p>
        <div className="text-muted-foreground">{children}</div>
      </div>
    </li>
  );
}

function downloadSampleCsv() {
  const blob = new Blob([SAMPLE_CSV], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "wedding-guests-template.csv";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function ContactImportGuide({
  open,
  onToggle,
}: {
  open: boolean;
  onToggle: () => void;
}) {
  const [tab, setTab] = useState<GuideTab>("ios");

  return (
    <Card className="overflow-hidden border-lavender/50 bg-surface">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-muted/40 cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-lavender-soft text-lavender-deep">
            <BookOpen className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">
              How-to Guide: Export, Import &amp; Set Individual Invites
            </p>
            <p className="truncate text-xs text-muted-foreground">
              Step-by-step for iPhone &amp; Android (.vcf / .csv), reviewing contacts, and assigning seats.
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-foreground/80">
          {open ? (
            <>
              Hide <ChevronUp className="h-3.5 w-3.5" />
            </>
          ) : (
            <>
              View Guide <ChevronDown className="h-3.5 w-3.5" />
            </>
          )}
        </span>
      </button>

      {open && (
        <div className="border-t border-border px-5 pb-5 pt-4 space-y-4">
          {/* Tabs */}
          <div
            role="tablist"
            aria-label="Contact import guide sections"
            className="flex flex-wrap gap-1.5"
          >
            {TABS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                    active
                      ? "border-sage-deep bg-sage-soft text-sage-deep"
                      : "border-border bg-surface text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* iOS Tab */}
          {tab === "ios" && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-sage-deep">
                    Option A — Export .vcf from iPhone (iOS 16+)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Recommended — works directly on your iPhone with no extra app.
                  </p>
                </div>
                <ol className="space-y-2.5">
                  <StepItem step={1} title="Open the Contacts app">
                    Tap <strong>Lists</strong> in the top-left corner of Apple Contacts.
                  </StepItem>
                  <StepItem step={2} title="Create a Wedding List (optional tip)">
                    Tap <strong>Add List</strong> (e.g. <em>Wedding Guests</em>) and add only the
                    people you want to invite — or use <strong>All Contacts</strong> and filter
                    them during import here.
                  </StepItem>
                  <StepItem step={3} title="Export as vCard (.vcf)">
                    Touch and hold your list name (or <strong>All Contacts</strong>), then tap{" "}
                    <strong>Export</strong>.
                  </StepItem>
                  <StepItem step={4} title="Keep Name, Phone & Email selected">
                    Leave the fields checked (especially <strong>Name</strong>,{" "}
                    <strong>Phone</strong>, and <strong>Email</strong>) and tap{" "}
                    <strong>Done</strong>.
                  </StepItem>
                  <StepItem step={5} title="Save to Files">
                    Tap <strong>Save to Files</strong> and choose{" "}
                    <strong>On My iPhone → Downloads</strong>. You can now pick this{" "}
                    <code>.vcf</code> file using <strong>Upload vCard (.vcf)</strong> above.
                  </StepItem>
                </ol>
              </div>

              <div className="space-y-4">
                <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-lavender-deep">
                      Option B — Export .vcf from iCloud.com
                    </h3>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Best on a laptop or older iOS versions.
                    </p>
                  </div>
                  <ol className="space-y-2.5">
                    <StepItem step={1} title="Sign in at icloud.com/contacts">
                      Open Safari or Chrome on a computer and go to{" "}
                      <strong>icloud.com/contacts</strong>.
                    </StepItem>
                    <StepItem step={2} title="Select your contacts">
                      Press <code>Cmd/Ctrl + A</code> to select all, or hold{" "}
                      <code>Cmd/Ctrl</code> and click individual guests.
                    </StepItem>
                    <StepItem step={3} title="Export vCard">
                      Click the <strong>Export vCard…</strong> button (or gear icon →{" "}
                      <strong>Export vCard…</strong>) to download the <code>.vcf</code> file.
                    </StepItem>
                  </ol>
                </div>

                <div className="rounded-xl border border-lavender/50 bg-lavender-soft/40 p-3.5 text-xs text-foreground/85 space-y-1">
                  <p className="font-semibold text-lavender-deep">Need a .csv from iPhone?</p>
                  <p className="text-muted-foreground leading-relaxed">
                    Apple Contacts exports <code>.vcf</code> natively rather than{" "}
                    <code>.csv</code>. You don&apos;t need to convert it — just use{" "}
                    <strong>Upload vCard (.vcf)</strong> directly. If you still prefer a{" "}
                    <code>.csv</code>, import the <code>.vcf</code> into{" "}
                    <strong>contacts.google.com</strong> and choose{" "}
                    <strong>Export → Google CSV</strong>.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Android Tab */}
          {tab === "android" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-sage/50 bg-sage-soft/50 p-3.5 flex items-start gap-2.5 text-xs">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-sage-deep" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-sage-deep">
                    Fastest option on Android (no file needed)
                  </p>
                  <p className="text-foreground/80 leading-relaxed">
                    Open this page in <strong>Google Chrome</strong> or{" "}
                    <strong>Microsoft Edge</strong> on Android and tap{" "}
                    <strong>Select Phone Contacts</strong> above to pick guests straight from your
                    phone book.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-sage-deep">
                      Option A — Export .vcf (Google Contacts App)
                    </h3>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Works on Pixel, Motorola, Nokia, and most Android phones.
                    </p>
                  </div>
                  <ol className="space-y-2.5">
                    <StepItem step={1} title="Open the Contacts app">
                      Tap <strong>Organize</strong> (or <strong>Fix &amp; manage</strong>) at the
                      bottom bar.
                    </StepItem>
                    <StepItem step={2} title="Tap Export to file">
                      If you have multiple Google accounts, check the account that holds your
                      guests.
                    </StepItem>
                    <StepItem step={3} title="Save the .vcf file">
                      Tap <strong>Export to .VCF file</strong> and save it to{" "}
                      <strong>Downloads</strong> (usually named <code>contacts.vcf</code>).
                    </StepItem>
                  </ol>
                </div>

                <div className="space-y-4">
                  <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-sage-deep">
                      Option B — Export .vcf (Samsung Contacts)
                    </h3>
                    <ol className="space-y-2.5">
                      <StepItem step={1} title="Open Samsung Contacts">
                        Tap the menu icon (<strong>☰</strong>) →{" "}
                        <strong>Manage contacts</strong>.
                      </StepItem>
                      <StepItem step={2} title="Import or export contacts">
                        Tap <strong>Export</strong> → choose <strong>Internal storage</strong> →
                        tap <strong>Export</strong> to save the <code>.vcf</code> file.
                      </StepItem>
                    </ol>
                  </div>

                  <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-lavender-deep">
                      Option C — Export .csv (Google Contacts Web)
                    </h3>
                    <ol className="space-y-2.5">
                      <StepItem step={1} title="Go to contacts.google.com">
                        Sign in using your Android Google account on a browser.
                      </StepItem>
                      <StepItem step={2} title="Select guests &amp; export">
                        Tick the contacts you want (or click <strong>Select all</strong>), click{" "}
                        <strong>Export</strong>, choose <strong>Google CSV</strong>, and click{" "}
                        <strong>Export</strong>.
                      </StepItem>
                    </ol>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Import & Set Individual Invites Tab */}
          {tab === "import" && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-sage-deep">
                  Part 1 — Import Your File &amp; Assign Seats
                </h3>
                <ol className="space-y-2.5">
                  <StepItem step={1} title="Choose your Default Region first">
                    Use the <strong>Default Region</strong> dropdown above (for example,{" "}
                    <em>Zimbabwe (+263)</em>). Local numbers like <code>0771234567</code> are
                    automatically converted to international format for WhatsApp.
                  </StepItem>
                  <StepItem step={2} title="Upload your .vcf or .csv file">
                    Click <strong>Upload vCard (.vcf)</strong> or <strong>Upload CSV</strong> and
                    choose the file saved in your <strong>Downloads</strong> folder.
                  </StepItem>
                  <StepItem step={3} title="Uncheck anyone you are not inviting">
                    In the <strong>Review Selected Contacts</strong> popup, untick the checkbox
                    next to any contact you want to skip.
                  </StepItem>
                  <StepItem step={4} title="Set individual seat counts per guest">
                    Use the <strong>Seats</strong> box on each row before saving:
                    <ul className="mt-1 list-disc pl-4 space-y-0.5">
                      <li>
                        <strong>1</strong> — Individual invite (no plus one)
                      </li>
                      <li>
                        <strong>2</strong> — Couple or guest invited with a plus one
                      </li>
                      <li>
                        <strong>3+</strong> — Family or group invite
                      </li>
                    </ul>
                  </StepItem>
                  <StepItem step={5} title="Save to your Invite List">
                    Click <strong>Save X to Invite List</strong>. Duplicates (matching phone or
                    email) are skipped automatically, and every saved guest gets a unique{" "}
                    <strong>Code</strong> (used to match their RSVP automatically).
                  </StepItem>
                </ol>
              </div>

              <div className="space-y-4">
                <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-lavender-deep">
                    Part 2 — Send Individual WhatsApp Invites
                  </h3>
                  <ol className="space-y-2.5">
                    <StepItem step={1} title="Open the WhatsApp tab">
                      Click <strong>Send on WhatsApp</strong> at the top of this page (or{" "}
                      <strong>WhatsApp</strong> in the menu).
                    </StepItem>
                    <StepItem step={2} title="Personalize your message template">
                      Keep <strong>Send Invitations</strong> selected. Use placeholders like{" "}
                      <code>{"{guest_name}"}</code>, <code>{"{rsvp_link}"}</code>, and{" "}
                      <code>{"{plus_one_note}"}</code> — the message automatically adjusts for
                      single invites (<code>1</code> seat) vs. plus-one / group invites (
                      <code>2+</code> seats).
                    </StepItem>
                    <StepItem step={3} title="Pick specific guests (or select all)">
                      Tick individual guests you want to message now, or click{" "}
                      <strong>Select All Not Invited</strong>.
                    </StepItem>
                    <StepItem step={4} title="Step through the Send Queue">
                      Click <strong>Open Send Queue</strong>. For each guest, tap{" "}
                      <strong>Open in WhatsApp</strong> to send their personal invite link, then
                      tap <strong>Mark Sent &amp; Next</strong> to move to the next guest and
                      update their status to <em>Pending</em>.
                    </StepItem>
                  </ol>
                </div>

                <div className="rounded-xl border border-border bg-surface p-3.5 text-xs text-muted-foreground leading-relaxed">
                  <strong className="text-foreground">Need to update an imported guest later?</strong>{" "}
                  Click the pencil (<strong>Edit</strong>) icon on their row in the Invite List
                  table to update their name, group, phone, email, <strong>Seats</strong>,{" "}
                  <strong>+1 allowed</strong> toggle, or status inline. Press{" "}
                  <strong>Enter</strong> (or the checkmark) to save, or <strong>Esc</strong> to
                  cancel.
                </div>
              </div>
            </div>
          )}

          {/* CSV Format Tab */}
          {tab === "csv" && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Creating your own spreadsheet in Excel or Google Sheets? Include a header row
                  and save as <strong>CSV UTF-8 (.csv)</strong>. Column names are matched
                  automatically (case-insensitive).
                </p>
                <Button variant="outline" size="sm" type="button" onClick={downloadSampleCsv}>
                  <Download className="h-3.5 w-3.5" />
                  Download Sample CSV
                </Button>
              </div>

              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/50 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Field</th>
                      <th className="px-3 py-2 font-medium">Accepted Column Headers</th>
                      <th className="px-3 py-2 font-medium">Required?</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    <tr>
                      <td className="px-3 py-2 font-medium text-foreground">Name</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        <code>Full Name</code>, <code>Name</code>, or <code>First Name</code> +{" "}
                        <code>Last Name</code> (<code>Given</code> / <code>Family</code>)
                      </td>
                      <td className="px-3 py-2 text-sage-deep font-medium">Recommended</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-medium text-foreground">Phone</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        <code>Phone</code>, <code>Mobile</code>, <code>Tel</code>, or{" "}
                        <code>WhatsApp</code>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">For WhatsApp invites</td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-medium text-foreground">Email</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        <code>Email</code> or <code>E-mail</code>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">Optional</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-muted-foreground">Example CSV content</p>
                <pre className="overflow-x-auto rounded-xl border border-border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed text-foreground/85">
                  {SAMPLE_CSV}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
