"use client";

import Link from "next/link";
import { forwardRef, type ComponentProps, type ReactNode } from "react";
import { Button, type ButtonProps } from "@/components/motion/button/base";
import { AnimatedBadge } from "@/components/motion/animated-badge";
import { BAND_CLASS, BANDS, bandOf } from "@/lib/priority";
import type { Outcome, Scope } from "@/lib/types";
import { cn } from "@/lib/utils";

/* ---------- Buttons: beUI Button with Recon's 10px corner instead of a pill ---------- */

const RADIUS = "rounded-[10px]";

export const Btn = forwardRef<HTMLButtonElement, ButtonProps>(function Btn({ className, ...props }, ref) {
  return <Button ref={ref} className={cn(RADIUS, "disabled:opacity-50 disabled:pointer-events-none", className)} {...props} />;
});

const LINK_VARIANT = {
  primary: "bg-primary text-primary-foreground hover:bg-primary/90",
  secondary: "border border-border bg-card text-foreground hover:bg-muted/60",
  ghost: "text-muted-foreground hover:text-foreground hover:bg-muted/60",
};

export function LinkBtn({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: keyof typeof LINK_VARIANT; size?: "sm" | "md" | "lg" }) {
  return (
    <Link
      className={cn(
        "inline-flex items-center justify-center gap-2 font-medium transition-colors select-none active:scale-[0.97]",
        size === "sm" ? "h-8 px-3 text-xs" : size === "lg" ? "h-12 px-6 text-base" : "h-10 px-5 text-sm",
        RADIUS,
        LINK_VARIANT[variant],
        className,
      )}
      {...props}
    />
  );
}

/* ---------- Page header ---------- */

export function PageHeader({ title, description, actions, back }: { title: string; description?: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-2xl">
        {back && <div className="mb-3 text-sm text-muted-foreground">{back}</div>}
        <h1 className="text-[34px] leading-[1.1] text-foreground">{title}</h1>
        {description && <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/* ---------- Priority ---------- */

export function PriorityBadge({ priority, showBand = false, className }: { priority: number; showBand?: boolean; className?: string }) {
  const band = bandOf(priority);
  return (
    <span
      title={`Priority ${priority}: ${BANDS[band].does.toLowerCase()}`}
      className={cn(
        "tabular inline-flex h-6 items-center gap-1.5 rounded-md px-2 text-xs font-medium",
        BAND_CLASS[band].soft,
        className,
      )}
    >
      <span className="text-[13px] leading-none">{priority}</span>
      {showBand && <span className="font-normal">{BANDS[band].label}</span>}
    </span>
  );
}

/* ---------- Scope ---------- */

export function ScopeTag({ scope, projectName }: { scope: Scope; projectName?: string | null }) {
  return scope === "org" ? (
    <span className="inline-flex h-6 items-center rounded-md bg-mist px-2 text-xs text-pine">Org</span>
  ) : (
    <span className="inline-flex h-6 items-center rounded-md border border-border px-2 text-xs text-foreground">
      {projectName ?? "Project"}
    </span>
  );
}

/* ---------- Outcome ---------- */

const OUTCOME: Record<Outcome, { label: string; status: "success" | "danger" | "neutral" }> = {
  complied: { label: "Followed", status: "success" },
  overridden: { label: "Overridden", status: "danger" },
  pending: { label: "Warned", status: "neutral" },
};

export function OutcomeBadge({ outcome }: { outcome: Outcome }) {
  const o = OUTCOME[outcome];
  return (
    <AnimatedBadge status={o.status} size="sm" contentKey={outcome}>
      {o.label}
    </AnimatedBadge>
  );
}

/* ---------- Empty state ---------- */

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-sage px-6 py-12 text-center">
      <p className="text-[17px] text-foreground">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

/* ---------- Small native select, used for compact filters ---------- */

export function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 min-w-36 rounded-[10px] border border-input bg-card px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-pine/40"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/* ---------- Time ---------- */

export function timeAgo(iso: string) {
  const diff = Date.now() - Date.parse(iso);
  const min = Math.round(diff / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} d ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function stamp(iso: string) {
  return new Date(iso).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" });
}
