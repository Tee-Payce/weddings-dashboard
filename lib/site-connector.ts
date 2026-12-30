import { decryptSecret } from "@/lib/crypto";
import type { HealthStatus, SiteRow } from "@/lib/db";
import { isMockMode } from "@/lib/mock/config";
import { getMockStore } from "@/lib/mock/store";

const REQUEST_TIMEOUT_MS = 8000;

/**
 * Prevents SSRF when superadmin enters or edits a remote RSVP site URL.
 */
export function validateRemoteBaseUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid site URL");
  }

  const isProd = process.env.NODE_ENV === "production";
  if (parsed.protocol !== "https:" && (isProd || parsed.protocol !== "http:")) {
    throw new Error("Site URL must use https://");
  }

  const host = parsed.hostname.toLowerCase();
  const blockedHosts = ["localhost", "127.0.0.1", "0.0.0.0", "::1"];
  if (isProd && (blockedHosts.includes(host) || host.endsWith(".local"))) {
    throw new Error("Local or private hostnames are not allowed");
  }
  if (
    isProd &&
    (/^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host))
  ) {
    throw new Error("Private IP ranges are not allowed");
  }

  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
}

function joinUrl(baseUrl: string, path: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${cleanBase}${cleanPath}`;
}

export interface HealthCheckResult {
  siteStatus: HealthStatus;
  siteHttpCode: number | null;
  siteLatencyMs: number | null;
  dbStatus: HealthStatus;
  dbHttpCode: number | null;
  dbLatencyMs: number | null;
  errorMessage: string | null;
}

async function timedFetch(url: string, init?: RequestInit) {
  const start = Date.now();
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const latencyMs = Date.now() - start;
  return { res, latencyMs };
}

export async function checkRemoteSiteHealth(
  site: Pick<SiteRow, "base_url" | "ping_path" | "keepalive_path">,
): Promise<HealthCheckResult> {
  if (isMockMode()) {
    const siteLatencyMs = 95 + Math.floor(Math.random() * 190);
    const dbLatencyMs = 150 + Math.floor(Math.random() * 240);
    return {
      siteStatus: "online",
      siteHttpCode: 200,
      siteLatencyMs,
      dbStatus: "online",
      dbHttpCode: 200,
      dbLatencyMs,
      errorMessage: null,
    };
  }
  const errors: string[] = [];

  let siteStatus: HealthStatus = "offline";
  let siteHttpCode: number | null = null;
  let siteLatencyMs: number | null = null;

  try {
    const { res, latencyMs } = await timedFetch(joinUrl(site.base_url, site.ping_path));
    siteHttpCode = res.status;
    siteLatencyMs = latencyMs;
    siteStatus = res.ok ? (latencyMs > 3000 ? "degraded" : "online") : "degraded";
    if (!res.ok) errors.push(`Ping returned HTTP ${res.status}`);
  } catch (err) {
    errors.push(`Ping failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  let dbStatus: HealthStatus = "offline";
  let dbHttpCode: number | null = null;
  let dbLatencyMs: number | null = null;

  try {
    const { res, latencyMs } = await timedFetch(
      joinUrl(site.base_url, site.keepalive_path),
    );
    dbHttpCode = res.status;
    dbLatencyMs = latencyMs;
    if (res.ok) {
      const json = (await res.json().catch(() => ({ ok: true }))) as { ok?: boolean };
      dbStatus = json.ok === false ? "degraded" : latencyMs > 4000 ? "degraded" : "online";
      if (json.ok === false) errors.push("Keepalive reported ok=false");
    } else {
      dbStatus = res.status >= 500 ? "offline" : "degraded";
      errors.push(`Keepalive returned HTTP ${res.status}`);
    }
  } catch (err) {
    errors.push(`DB check failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  return {
    siteStatus,
    siteHttpCode,
    siteLatencyMs,
    dbStatus,
    dbHttpCode,
    dbLatencyMs,
    errorMessage: errors.length > 0 ? errors.join(" | ") : null,
  };
}

export interface RemoteRsvp {
  id: string | number;
  full_name: string;
  attendance: "accept" | "decline" | string;
  partner_name?: string | null;
  contact: string;
  dietary?: string | null;
  song?: string | null;
  invite_code?: string | null;
  submitted_at?: string;
}

export async function fetchRemoteRsvps(
  site: Pick<SiteRow, "base_url" | "rsvp_path" | "admin_token_encrypted"> & { id?: string },
): Promise<RemoteRsvp[]> {
  if (isMockMode()) {
    const store = getMockStore();
    const matchedSite = site.id
      ? store.sites.find((s) => s.id === site.id)
      : store.sites.find((s) => s.base_url === site.base_url);
    return matchedSite ? (store.remoteRsvpsBySite[matchedSite.id] ?? []) : [];
  }
  const token = decryptSecret(site.admin_token_encrypted);
  const url = new URL(joinUrl(site.base_url, site.rsvp_path));
  url.searchParams.set("token", token);

  const { res } = await timedFetch(url.toString());
  if (!res.ok) {
    throw new Error(`Remote RSVP endpoint returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as unknown;
  if (!Array.isArray(data)) {
    throw new Error("Remote RSVP endpoint did not return an array");
  }
  return data as RemoteRsvp[];
}

export async function pushRemoteRsvpWindow(
  site: Pick<SiteRow, "base_url" | "config_path" | "admin_token_encrypted">,
  payload: { rsvpIsOpen: boolean; rsvpDeadline: string | null; closedMessage?: string },
): Promise<{ pushed: boolean; note?: string }> {
  if (isMockMode()) {
    return {
      pushed: true,
      note: "Mock mode: RSVP window updated in memory.",
    };
  }
  try {
    const token = decryptSecret(site.admin_token_encrypted);
    const { res } = await timedFetch(joinUrl(site.base_url, site.config_path), {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      return { pushed: true };
    }
    if (res.status === 404 || res.status === 405) {
      return {
        pushed: false,
        note: "Saved in Admin DB. Remote site does not implement /api/admin/config yet.",
      };
    }
    return {
      pushed: false,
      note: `Saved in Admin DB, but remote site returned HTTP ${res.status}.`,
    };
  } catch (err) {
    return {
      pushed: false,
      note: `Saved in Admin DB, but could not reach remote site (${err instanceof Error ? err.message : "network error"}).`,
    };
  }
}
