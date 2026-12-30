"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical, Loader2, Mail, Lock, ShieldCheck, User } from "lucide-react";
import { toast } from "sonner";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isMockMode, MOCK_DEMO_ACCOUNTS } from "@/lib/mock/config";
import { Button, Card, Field, inputClass } from "@/components/ui/primitives";

const MOCK_MODE = isMockMode();

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"password" | "magic">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [mockLoadingId, setMockLoadingId] = useState<string | null>(null);
  const [sentMagic, setSentMagic] = useState(false);

  const redirectAfterLogin = (me: {
    role: "superadmin" | "client";
    assignedSites: { id: string }[];
  }) => {
    if (me.role === "superadmin") {
      router.replace("/admin");
    } else if (me.assignedSites.length > 0) {
      router.replace(`/sites/${me.assignedSites[0].id}`);
    } else {
      router.replace("/");
    }
    router.refresh();
  };

  const handleMockSignIn = async (payload: { userId?: string; email?: string }) => {
    setMockLoadingId(payload.userId ?? "email");
    try {
      const res = await fetch("/api/auth/mock-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        role?: "superadmin" | "client";
        assignedSites?: { id: string }[];
        error?: string;
        email?: string;
      };
      if (!res.ok) throw new Error(json.error ?? "Mock sign-in failed");
      toast.success(`Signed in as ${json.email} (mock mode)`);
      redirectAfterLogin({
        role: json.role ?? "client",
        assignedSites: json.assignedSites ?? [],
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not sign in");
    } finally {
      setMockLoadingId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (MOCK_MODE) {
        if (mode === "magic") {
          await handleMockSignIn({ email: email.trim() });
          return;
        }
        await handleMockSignIn({ email: email.trim() });
        return;
      }

      const supabase = createSupabaseBrowserClient();

      if (mode === "magic") {
        const { error } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (error) throw error;
        setSentMagic(true);
        toast.success("Magic sign-in link sent to your email.");
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;

      const meRes = await fetch("/api/me");
      if (meRes.ok) {
        const me = (await meRes.json()) as {
          role: "superadmin" | "client";
          assignedSites: { id: string }[];
        };
        if (me.role === "superadmin") {
          router.replace("/admin");
        } else if (me.assignedSites.length > 0) {
          router.replace(`/sites/${me.assignedSites[0].id}`);
        } else {
          toast.info("Signed in, waiting for a wedding site to be assigned to your email.");
          router.replace("/login");
        }
        router.refresh();
      } else {
        router.replace("/admin");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not sign in");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-sage-deep via-lavender-deep to-lilac-deep text-white font-display italic text-2xl shadow-sm">
            S
          </div>
          <h1 className="font-display text-3xl font-medium tracking-tight text-foreground">
            Sophia Weddings Admin
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Sign in to manage wedding RSVP websites, guest lists, and WhatsApp invites.
          </p>
          {MOCK_MODE && (
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900">
              <FlaskConical className="h-3.5 w-3.5" />
              Mock Mode Active · In-memory data &amp; auth
            </div>
          )}
        </div>

        {MOCK_MODE && (
          <Card className="p-5 sm:p-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">Quick Demo Sign-In</h2>
              <span className="text-[11px] text-muted-foreground">No Supabase needed</span>
            </div>
            <div className="space-y-2">
              {MOCK_DEMO_ACCOUNTS.map((acct) => {
                const isAdmin = acct.role === "superadmin";
                const busy = mockLoadingId === acct.id;
                return (
                  <button
                    key={acct.id}
                    type="button"
                    disabled={mockLoadingId !== null}
                    onClick={() => void handleMockSignIn({ userId: acct.id })}
                    className="flex w-full items-center gap-3 rounded-xl border border-border bg-surface p-3 text-left transition hover:border-lavender-deep/50 hover:bg-muted/50 disabled:opacity-60 cursor-pointer"
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isAdmin
                          ? "bg-lavender-soft text-lavender-deep"
                          : "bg-sage-soft text-sage-deep"
                      }`}
                    >
                      {busy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : isAdmin ? (
                        <ShieldCheck className="h-4 w-4" />
                      ) : (
                        <User className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium text-foreground">
                          {acct.fullName}
                        </p>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${
                            isAdmin
                              ? "bg-lavender-soft text-lavender-deep"
                              : "bg-sage-soft text-sage-deep"
                          }`}
                        >
                          {acct.role}
                        </span>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {acct.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>
        )}

        <Card className="p-6 sm:p-8">
          <div className="mb-6 flex rounded-xl bg-muted p-1">
            <button
              type="button"
              onClick={() => {
                setMode("password");
                setSentMagic(false);
              }}
              className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                mode === "password"
                  ? "bg-surface text-foreground shadow-sm"
                  : "text-muted-foreground"
              }`}
            >
              Password
            </button>
            <button
              type="button"
              onClick={() => setMode("magic")}
              className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition cursor-pointer ${
                mode === "magic"
                  ? "bg-surface text-foreground shadow-sm"
                  : "text-muted-foreground"
              }`}
            >
              Email Magic Link
            </button>
          </div>

          {sentMagic ? (
            <div className="rounded-xl border border-sage/40 bg-sage-soft p-5 text-center">
              <Mail className="mx-auto mb-2 h-6 w-6 text-sage-deep" />
              <p className="text-sm font-medium text-sage-deep">Check your inbox</p>
              <p className="mt-1 text-xs text-sage-deep/80">
                We sent a sign-in link to <strong>{email}</strong>.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <Field
                label="Email address"
                hint={
                  MOCK_MODE
                    ? "Enter any email (e.g. an invited client email) to sign in immediately."
                    : undefined
                }
              >
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className={`${inputClass} pl-9`}
                  />
                </div>
              </Field>

              {mode === "password" && (
                <Field label="Password">
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <input
                      type="password"
                      required={!MOCK_MODE}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={MOCK_MODE ? "Any password accepted in mock mode" : "••••••••"}
                      className={`${inputClass} pl-9`}
                    />
                  </div>
                </Field>
              )}

              <Button
                type="submit"
                disabled={loading || mockLoadingId !== null}
                className="w-full"
                size="lg"
              >
                {loading || mockLoadingId === "email" ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Signing in…
                  </>
                ) : MOCK_MODE ? (
                  "Sign in (Mock)"
                ) : mode === "password" ? (
                  "Sign in"
                ) : (
                  "Send magic link"
                )}
              </Button>
            </form>
          )}
        </Card>

        <p className="text-center text-xs text-muted-foreground">
          {MOCK_MODE ? (
            <>
              Set <code className="rounded bg-muted px-1 py-0.5">NEXT_PUBLIC_MOCK_MODE=false</code>{" "}
              in <code className="rounded bg-muted px-1 py-0.5">.env.local</code> to switch to live
              Supabase.
            </>
          ) : (
            <>
              Client accounts are invited by the Superadmin. Configure environment variables using{" "}
              <code className="rounded bg-muted px-1 py-0.5">.env.example</code>.
            </>
          )}
        </p>
      </div>
    </div>
  );
}
