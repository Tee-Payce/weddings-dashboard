import * as React from "react";
import { cn } from "@/lib/utils";
import type { HealthStatus, InviteStatus } from "@/lib/db";

export function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-border bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04)]",
        className,
      )}
      {...props}
    />
  );
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger" | "sage" | "lavender";
  size?: "sm" | "md" | "lg";
}

export function Button({
  className,
  variant = "primary",
  size = "md",
  ...props
}: ButtonProps) {
  const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
    primary: "bg-foreground text-white hover:bg-foreground/90",
    secondary: "bg-muted text-foreground hover:bg-muted/80",
    outline: "border border-border bg-surface text-foreground hover:bg-muted/60",
    ghost: "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
    danger: "bg-rose-600 text-white hover:bg-rose-700",
    sage: "bg-sage-deep text-white hover:bg-sage-deep/90",
    lavender: "bg-lavender-deep text-white hover:bg-lavender-deep/90",
  };

  const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
    sm: "h-8 px-3 text-xs rounded-lg gap-1.5",
    md: "h-10 px-4 text-sm rounded-xl gap-2",
    lg: "h-11 px-5 text-sm rounded-xl gap-2",
  };

  return (
    <button
      className={cn(
        "inline-flex items-center justify-center font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}

export function HealthBadge({
  label,
  status,
  latencyMs,
}: {
  label: string;
  status: HealthStatus;
  latencyMs?: number | null;
}) {
  const styles: Record<HealthStatus, { wrap: string; dot: string; text: string }> = {
    online: {
      wrap: "bg-sage-soft text-sage-deep border-sage/40",
      dot: "bg-emerald-500",
      text: "Online",
    },
    degraded: {
      wrap: "bg-amber-50 text-amber-800 border-amber-200",
      dot: "bg-amber-500",
      text: "Degraded",
    },
    offline: {
      wrap: "bg-rose-50 text-rose-700 border-rose-200",
      dot: "bg-rose-500",
      text: "Offline",
    },
    unknown: {
      wrap: "bg-muted text-muted-foreground border-border",
      dot: "bg-slate-400",
      text: "Unchecked",
    },
  };

  const s = styles[status] ?? styles.unknown;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        s.wrap,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", s.dot)} />
      <span>
        {label}: {s.text}
      </span>
      {typeof latencyMs === "number" && (
        <span className="opacity-70">{latencyMs}ms</span>
      )}
    </span>
  );
}

export function InviteStatusBadge({ status }: { status: InviteStatus }) {
  const map: Record<InviteStatus, { label: string; className: string }> = {
    accepted: {
      label: "Accepted",
      className: "bg-sage-soft text-sage-deep border-sage/40",
    },
    declined: {
      label: "Declined",
      className: "bg-lilac-soft text-lilac-deep border-lilac/50",
    },
    pending: {
      label: "Pending",
      className: "bg-lavender-soft text-lavender-deep border-lavender/50",
    },
    not_invited: {
      label: "Not Invited",
      className: "bg-muted text-muted-foreground border-border",
    },
  };

  const item = map[status] ?? map.not_invited;

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        item.className,
      )}
    >
      {item.label}
    </span>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-medium text-foreground/80">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "w-full h-10 rounded-xl border border-border bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-lavender/50 focus:border-lavender-deep transition";

export const textareaClass =
  "w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-lavender/50 focus:border-lavender-deep transition";
