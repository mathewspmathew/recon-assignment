"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { Drawer } from "@/components/motion/drawer";
import { useCheck } from "@/lib/api";
import { useLogUi } from "@/lib/stores";
import type { Check } from "@/lib/types";
import { cn } from "@/lib/utils";
import { OutcomeBadge, PriorityBadge, ScopeTag, stamp } from "./ui";

const STATUS_TEXT = { conflict: "Conflicts", ok: "Already covered", unclear: "Unclear" } as const;

export function CheckDetail({ check }: { check: Check }) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm text-muted-foreground">
          {check.userName} asked {check.tool === "Playground" ? "in the playground" : `through ${check.tool}`}, in {check.projectName}
        </p>
        <blockquote className="mt-2 rounded-xl bg-muted px-4 py-3 text-[16px] leading-relaxed text-foreground">“{check.prompt}”</blockquote>
        <p className="mt-2 text-xs text-muted-foreground">{stamp(check.createdAt)}</p>
      </div>

      <section>
        <h3 className="mb-2 text-[15px] text-foreground">
          {check.matches.length === 0 ? "No rules applied" : `${check.matches.length} rule${check.matches.length === 1 ? "" : "s"} applied`}
        </h3>
        <ul className="flex flex-col gap-2">
          {check.matches.map((m) => (
            <li
              key={m.ruleId}
              className={cn("rounded-xl border p-4", m.status === "conflict" ? "border-stop/25 bg-stop/[0.03]" : "border-border")}
            >
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/app/rules/${m.ruleId}`} className="text-[15px] text-foreground underline-offset-4 hover:underline">
                  #{m.ruleNumber} {m.ruleTitle}
                </Link>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <ScopeTag scope={m.scope} projectName={m.projectName} />
                <PriorityBadge priority={m.priority} showBand />
                <span className="text-xs text-muted-foreground">version {m.ruleVersion}</span>
                <span className={cn("text-xs", m.status === "conflict" ? "text-stop" : m.status === "unclear" ? "text-warn" : "text-success")}>
                  {STATUS_TEXT[m.status]}
                </span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-foreground">{m.why}</p>
              <p className="mt-2 border-l-2 border-sage pl-3 text-sm italic leading-relaxed text-muted-foreground">{m.quote}</p>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="mb-2 text-[15px] text-foreground">What Recon told them</h3>
        <p className="text-sm leading-relaxed text-foreground">{check.reply}</p>
        {check.questions.length > 0 && (
          <ul className="mt-3 flex flex-col gap-1.5">
            {check.questions.map((q) => (
              <li key={q} className="rounded-lg bg-mist/60 px-3 py-2 text-sm text-pine">
                {q}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3 className="mb-2 text-[15px] text-foreground">What they did</h3>
        <div className="flex items-center gap-3">
          <OutcomeBadge outcome={check.outcome} />
          {check.outcome === "pending" && <span className="text-sm text-muted-foreground">No decision recorded yet.</span>}
        </div>
        {check.reason && <p className="mt-2 text-sm leading-relaxed text-foreground">Reason given: {check.reason}</p>}
      </section>
    </div>
  );
}

/** Side drawer for one check. Opened from any log row via the log store. */
export function CheckDrawer() {
  const { openCheckId, openCheck } = useLogUi();
  const check = useCheck(openCheckId);
  return (
    <Drawer open={Boolean(openCheckId)} onOpenChange={(o) => !o && openCheck(null)} ariaLabel="Check detail" className="w-full max-w-[520px]">
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <p className="text-[17px]">Check detail</p>
          <button type="button" onClick={() => openCheck(null)} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {check.isLoading && <div className="h-40 animate-pulse rounded-xl bg-muted" />}
          {check.data && <CheckDetail check={check.data} />}
        </div>
      </div>
    </Drawer>
  );
}
