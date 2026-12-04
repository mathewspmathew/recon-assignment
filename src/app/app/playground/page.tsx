"use client";

import Link from "next/link";
import { useState } from "react";
import { StatusIcon } from "@/components/motion/status-icon";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/motion/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/providers";
import { Btn, PageHeader, PriorityBadge, ScopeTag } from "@/components/recon/ui";
import { useCheck, useMembers, useProjects, useRecordOutcome, useRunCheck } from "@/lib/api";
import { BAND_CLASS } from "@/lib/priority";
import { usePlayground } from "@/lib/stores";
import type { Check, Tool } from "@/lib/types";
import { cn } from "@/lib/utils";

const DAYS = [
  { n: 1, label: "Mon" },
  { n: 2, label: "Tue" },
  { n: 3, label: "Wed" },
  { n: 4, label: "Thu" },
  { n: 5, label: "Fri" },
];

const EXAMPLES = [
  "Ship my billing fix. Just merge it to main.",
  "Refactor the refund handler to return early on a 200.",
  "Draft a reply telling the customer the fix lands on Monday.",
  "Debug the failed renewals with a dump of the production customers table.",
];

const VERDICT = {
  clear: { title: "Nothing conflicts", tone: "bg-mist text-pine" },
  tip: { title: "A tip before you go", tone: BAND_CLASS.tip.soft },
  warn: { title: "Check this before you go", tone: BAND_CLASS.warn.soft },
  stop: { title: "Stop: this needs a reason", tone: BAND_CLASS.stop.soft },
  block: { title: "Blocked: this can't go ahead", tone: BAND_CLASS.block.soft },
} as const;

const STATUS = {
  conflict: { label: "Conflicts", tone: "text-stop" },
  unclear: { label: "Unclear", tone: "text-warn" },
  ok: { label: "Already covered", tone: "text-success" },
} as const;

function Result({ check }: { check: Check }) {
  const record = useRecordOutcome();
  const toast = useToast();
  const [overriding, setOverriding] = useState(false);
  const [reason, setReason] = useState("");
  const conflicts = check.matches.filter((m) => m.status === "conflict");
  const needsReason = conflicts.some((m) => m.priority >= 8);
  const blocker = conflicts.find((m) => m.priority >= 10);
  const v = VERDICT[check.verdict];

  const decide = (outcome: "complied" | "overridden") =>
    record.mutate(
      { checkId: check.id, outcome, reason: outcome === "overridden" ? reason : undefined },
      {
        onSuccess: () => {
          setOverriding(false);
          toast({
            title: outcome === "complied" ? "Logged: followed the rule" : "Logged: override with reason",
            status: outcome === "complied" ? "success" : "info",
          });
        },
        onError: (e) => toast({ title: e.message, status: "error" }),
      },
    );

  return (
    <div className="flex flex-col gap-4">
      {/* What the person typed, as their AI tool would show it */}
      <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-primary px-4 py-3 text-[15px] leading-relaxed text-primary-foreground">
        {check.prompt}
      </div>

      <div className="rounded-2xl border border-border bg-card">
        <div className={cn("flex items-center justify-between gap-3 rounded-t-2xl px-5 py-3", v.tone)}>
          <p className="text-[15px]">{v.title}</p>
          <span className="text-xs opacity-80">Recon, via {check.tool}</span>
        </div>

        <div className="flex flex-col gap-4 p-5">
          <p className="text-[15px] leading-relaxed text-foreground">{check.reply}</p>

          {check.matches.length > 0 && (
            <ul className="flex flex-col gap-2">
              {check.matches.map((m) => (
                <li key={m.ruleId} className="rounded-xl border border-border p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/app/rules/${m.ruleId}`} className="text-sm text-foreground underline-offset-4 hover:underline">
                      #{m.ruleNumber} {m.ruleTitle}
                    </Link>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <ScopeTag scope={m.scope} projectName={m.projectName} />
                    <PriorityBadge priority={m.priority} showBand />
                    <span className={cn("text-xs", STATUS[m.status].tone)}>{STATUS[m.status].label}</span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{m.why}</p>
                </li>
              ))}
            </ul>
          )}

          {check.questions.length > 0 && (
            <div>
              <p className="mb-2 text-sm text-foreground">Think it through first</p>
              <ul className="flex flex-col gap-1.5">
                {check.questions.map((q) => (
                  <li key={q} className="rounded-lg bg-mist/70 px-3 py-2 text-sm text-pine">
                    {q}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {conflicts.length > 0 && check.outcome === "pending" && (
            <div className="flex flex-col gap-3 border-t border-border pt-4">
              {blocker ? (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-sm text-foreground">
                    A priority 10 rule blocks this. Only a lead can change the rule.{" "}
                    <Link href={`/app/rules/${blocker.ruleId}`} className="text-pine underline-offset-4 hover:underline">
                      See rule #{blocker.ruleNumber}
                    </Link>
                  </p>
                  <Btn onClick={() => decide("complied")} disabled={record.isPending}>
                    Follow the rule
                  </Btn>
                </div>
              ) : overriding ? (
                <>
                  <label htmlFor="reason" className="text-sm text-foreground">
                    Why go ahead anyway?{" "}
                    <span className="text-muted-foreground">{needsReason ? "Required for priority 8 and above." : "Optional."}</span>
                  </label>
                  <Textarea
                    id="reason"
                    autoFocus
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Customers are being double charged right now. Priya is on a flight."
                    className="min-h-20 rounded-[10px] bg-card px-3.5 py-2.5 text-[15px]"
                  />
                  <div className="flex gap-2">
                    <Btn variant="primary" onClick={() => decide("overridden")} disabled={record.isPending || (needsReason && !reason.trim())}>
                      Override and log it
                    </Btn>
                    <Btn variant="ghost" onClick={() => setOverriding(false)}>
                      Cancel
                    </Btn>
                  </div>
                </>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Btn onClick={() => decide("complied")} disabled={record.isPending}>
                    Follow the rule
                  </Btn>
                  <Btn variant="secondary" onClick={() => setOverriding(true)}>
                    Override with a reason
                  </Btn>
                </div>
              )}
            </div>
          )}

          {check.outcome !== "pending" && conflicts.length > 0 && (
            <div className="flex items-center gap-3 border-t border-border pt-4 text-sm">
              <StatusIcon status={check.outcome === "complied" ? "success" : "warning"} size={20} />
              <span className="text-foreground">
                {check.outcome === "complied" ? "Logged as followed." : "Logged as overridden."}{" "}
                <Link href="/app/violations" className="text-pine underline-offset-4 hover:underline">
                  See it in Violations
                </Link>
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function PlaygroundPage() {
  const s = usePlayground();
  const members = useMembers();
  const projects = useProjects();
  const run = useRunCheck();
  const toast = useToast();
  const result = useCheck(s.checkId);
  const [tool, setTool] = useState<Tool>("Claude Code");

  const submit = () =>
    run.mutate(
      { userId: s.userId, projectId: s.projectId, prompt: s.prompt, tool, weekday: s.weekday },
      { onSuccess: (c) => s.set({ checkId: c.id }), onError: (e) => toast({ title: e.message, status: "error" }) },
    );

  return (
    <>
      <PageHeader
        title="Playground"
        description="Send a request the way someone would from their AI tool, and see what Recon does with it. Checks you run here appear in the log like any other."
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="mb-1.5 text-sm text-foreground">Who is asking</p>
              <Select value={s.userId} onValueChange={(v) => s.set({ userId: v })}>
                <SelectTrigger>
                  <SelectValue placeholder="Pick a person" />
                </SelectTrigger>
                <SelectContent>
                  {(members.data ?? []).map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <p className="mb-1.5 text-sm text-foreground">In which project</p>
              <Select value={s.projectId} onValueChange={(v) => s.set({ projectId: v })}>
                <SelectTrigger>
                  <SelectValue placeholder="Pick a project" />
                </SelectTrigger>
                <SelectContent>
                  {(projects.data ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <fieldset>
            <legend className="mb-1.5 text-sm text-foreground">Pretend it is</legend>
            <div className="flex gap-1 rounded-[10px] bg-muted p-1">
              {DAYS.map((d) => (
                <label
                  key={d.n}
                  className={cn(
                    "flex-1 cursor-pointer rounded-lg py-1.5 text-center text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-pine/40",
                    s.weekday === d.n ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                  )}
                >
                  <input type="radio" name="day" className="sr-only" checked={s.weekday === d.n} onChange={() => s.set({ weekday: d.n })} />
                  {d.label}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-1.5 text-sm text-foreground">From</legend>
            <div className="flex flex-wrap gap-1.5">
              {(["Claude Code", "Cursor", "Codex"] as Tool[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tool === t}
                  onClick={() => setTool(t)}
                  className={cn(
                    "h-8 rounded-lg border px-3 text-sm transition-colors",
                    tool === t ? "border-pine/40 bg-mist text-pine" : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t}
                </button>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor="prompt" className="mb-1.5 block text-sm text-foreground">
              What they ask their AI
            </label>
            <Textarea
              id="prompt"
              value={s.prompt}
              onChange={(e) => s.set({ prompt: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
              }}
              className="min-h-28 rounded-[10px] bg-card px-3.5 py-3 text-[16px] leading-relaxed"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => s.set({ prompt: ex })}
                  className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:border-sage hover:text-foreground"
                >
                  {ex.length > 44 ? `${ex.slice(0, 42)}…` : ex}
                </button>
              ))}
            </div>
          </div>

          <div>
            <Btn onClick={submit} disabled={run.isPending || !s.prompt.trim()}>
              {run.isPending ? "Checking…" : "Run check"}
            </Btn>
          </div>
        </div>

        <section aria-live="polite" aria-label="Result" className="min-w-0">
          {result.data ? (
            <Result check={result.data} />
          ) : (
            <div className="flex h-full min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-sage px-8 text-center">
              <p className="text-[17px] text-foreground">Maya, Friday, billing</p>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                The request is already filled in with the one that broke billing for a weekend. Run it and see what Recon says this time.
              </p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
