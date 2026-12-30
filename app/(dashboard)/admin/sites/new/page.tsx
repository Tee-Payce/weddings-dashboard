"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Loader2, PlugZap } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, Field, inputClass } from "@/components/ui/primitives";

export default function ConnectNewSitePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    name: "",
    slug: "",
    coupleNames: "",
    weddingDate: "",
    rsvpDeadline: "",
    baseUrl: "",
    pingPath: "/api/ping",
    keepalivePath: "/api/keepalive",
    rsvpPath: "/api/rsvp",
    configPath: "/api/admin/config",
    adminToken: "",
  });

  const update = (key: keyof typeof form, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/admin/sites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          slug: form.slug || undefined,
          weddingDate: form.weddingDate || null,
          rsvpDeadline: form.rsvpDeadline || null,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        site?: { id: string };
      };
      if (!res.ok) throw new Error(json.error ?? `Failed (${res.status})`);
      toast.success("RSVP site connected successfully!");
      router.push(`/admin/sites/${json.site!.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not connect site");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Connected Sites
        </Link>
        <h1 className="mt-2 font-display text-3xl font-medium tracking-tight">
          Connect an RSVP Site
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Register an existing wedding RSVP deployment. Its admin token is encrypted with AES-256-GCM before storage.
        </p>
      </div>

      <Card className="p-6">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Display Name *" hint="e.g. Anesu & Ntando">
              <input
                required
                className={inputClass}
                value={form.name}
                onChange={(e) => update("name", e.target.value)}
                placeholder="Anesu & Ntando"
              />
            </Field>
            <Field label="Slug (optional)" hint="Auto-generated if left blank">
              <input
                className={inputClass}
                value={form.slug}
                onChange={(e) => update("slug", e.target.value)}
                placeholder="anesu-ntando"
              />
            </Field>
          </div>

          <Field label="Full Couple Names *">
            <input
              required
              className={inputClass}
              value={form.coupleNames}
              onChange={(e) => update("coupleNames", e.target.value)}
              placeholder="Anesu Mare & Ntandoyenkosi Shumba"
            />
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Wedding Date">
              <input
                type="date"
                className={inputClass}
                value={form.weddingDate}
                onChange={(e) => update("weddingDate", e.target.value)}
              />
            </Field>
            <Field label="RSVP Deadline">
              <input
                type="date"
                className={inputClass}
                value={form.rsvpDeadline}
                onChange={(e) => update("rsvpDeadline", e.target.value)}
              />
            </Field>
          </div>

          <Field
            label="Deployed RSVP Site URL *"
            hint="Use https:// for production deployments (e.g. https://anesu-n-ntando.vercel.app)"
          >
            <input
              required
              type="url"
              className={inputClass}
              value={form.baseUrl}
              onChange={(e) => update("baseUrl", e.target.value)}
              placeholder="https://anesu-n-ntando.vercel.app"
            />
          </Field>

          <Field
            label="Remote Site ADMIN_TOKEN *"
            hint="Must match ADMIN_TOKEN in that RSVP site's Vercel environment variables."
          >
            <input
              required
              type="password"
              className={inputClass}
              value={form.adminToken}
              onChange={(e) => update("adminToken", e.target.value)}
              placeholder="Paste remote ADMIN_TOKEN"
            />
          </Field>

          <details className="rounded-xl border border-border bg-muted/30 p-4">
            <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
              Advanced Endpoint Paths (defaults match Anesu &amp; Ntando)
            </summary>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Ping Path">
                <input
                  className={inputClass}
                  value={form.pingPath}
                  onChange={(e) => update("pingPath", e.target.value)}
                />
              </Field>
              <Field label="DB Keepalive Path">
                <input
                  className={inputClass}
                  value={form.keepalivePath}
                  onChange={(e) => update("keepalivePath", e.target.value)}
                />
              </Field>
              <Field label="RSVP List Path">
                <input
                  className={inputClass}
                  value={form.rsvpPath}
                  onChange={(e) => update("rsvpPath", e.target.value)}
                />
              </Field>
              <Field label="Remote Config Path (Phase 2)">
                <input
                  className={inputClass}
                  value={form.configPath}
                  onChange={(e) => update("configPath", e.target.value)}
                />
              </Field>
            </div>
          </details>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Link href="/admin">
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </Link>
            <Button type="submit" variant="sage" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Connecting…
                </>
              ) : (
                <>
                  <PlugZap className="h-4 w-4" />
                  Connect Site
                </>
              )}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
