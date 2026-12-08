"use client";

import Link from "next/link";
import { Search, Plus } from "lucide-react";
import { useCreateTopic, useRules, useTopics } from "@/lib/api";
import { useRulesUi } from "@/lib/stores";
import type { RuleWithStats, Scope } from "@/lib/types";
import { cn } from "@/lib/utils";
import { EmptyState, LinkBtn, PriorityBadge, ScopeTag, timeAgo } from "./ui";
import { useState } from "react";
import { useToast } from "@/components/providers";

const SHOWN_TRIGGERS = 6;

/** The words that make Recon check a typed prompt against this rule. */
function TriggerWords({ words }: { words: string[] }) {
  if (!words.length) return null;
  const extra = words.length - SHOWN_TRIGGERS;
  return (
    <span className="mt-2 flex flex-wrap items-center gap-1.5" aria-label={`Trigger words: ${words.join(", ")}`}>
      <span className="text-xs text-muted-foreground">Trigger words</span>
      {words.slice(0, SHOWN_TRIGGERS).map((w) => (
        <span key={w} className="rounded-md bg-mist px-1.5 py-0.5 text-xs text-pine">
          {w}
        </span>
      ))}
      {extra > 0 && <span className="text-xs text-muted-foreground">+{extra} more</span>}
    </span>
  );
}

export function RuleRow({ rule, showScope = false, readOnly = false }: { rule: RuleWithStats; showScope?: boolean; readOnly?: boolean }) {
  const body = (
    <>
      <span className="tabular w-8 shrink-0 pt-0.5 text-sm text-muted-foreground">#{rule.number}</span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className={cn("text-[16px] leading-snug", rule.active ? "text-foreground" : "text-muted-foreground line-through")}>
            {rule.title}
          </span>
          {!rule.active && <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">Off</span>}
        </span>
        <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">
          {rule.appliesWhen ? `Applies when ${rule.appliesWhen.charAt(0).toLowerCase()}${rule.appliesWhen.slice(1)}` : "No condition yet. Matched on the rule text."}
        </span>
        <TriggerWords words={rule.triggers ?? []} />
        <span className="mt-2 flex flex-wrap items-center gap-2 sm:hidden">
          {showScope && <ScopeTag scope={rule.scope} projectName={rule.projectName} />}
          <PriorityBadge priority={rule.priority} />
          <span className="tabular text-xs text-muted-foreground">
            {rule.violationCount} violation{rule.violationCount === 1 ? "" : "s"}, v{rule.version}
          </span>
        </span>
      </span>
      <span className="hidden shrink-0 flex-col items-end gap-2 sm:flex">
        <span className="flex items-center gap-2">
          {showScope && <ScopeTag scope={rule.scope} projectName={rule.projectName} />}
          <PriorityBadge priority={rule.priority} />
        </span>
        <span className="tabular text-xs text-muted-foreground">
          {rule.violationCount === 0 ? "No violations" : `${rule.violationCount} violation${rule.violationCount === 1 ? "" : "s"}`}
          {`, v${rule.version} updated ${timeAgo(rule.updatedAt)}`}
        </span>
      </span>
    </>
  );
  if (readOnly)
    return <div className="flex items-start gap-4 px-5 py-4">{body}</div>;
  return (
    <Link href={`/app/rules/${rule.id}`} className="flex items-start gap-4 px-5 py-4 transition-colors hover:bg-mist/50 focus-visible:bg-mist/50">
      {body}
    </Link>
  );
}

export function RuleList({ scope, projectId }: { scope: Scope; projectId?: string }) {
  const topics = useTopics();
  const { topicId, setTopic, search, setSearch } = useRulesUi();
  const rules = useRules({ scope, projectId });
  const createTopic = useCreateTopic();
  const toast = useToast();
  const [newTopic, setNewTopic] = useState("");
  const [adding, setAdding] = useState(false);

  const all = rules.data ?? [];
  const counts = new Map<string, number>();
  for (const r of all) counts.set(r.topicId, (counts.get(r.topicId) ?? 0) + 1);
  const q = search.trim().toLowerCase();
  const visible = all.filter(
    (r) => (!topicId || r.topicId === topicId) && (!q || `${r.title} ${r.text} ${r.appliesWhen}`.toLowerCase().includes(q)),
  );

  const newHref = `/app/rules/new?scope=${scope}${projectId ? `&projectId=${projectId}` : ""}${topicId ? `&topicId=${topicId}` : ""}`;

  return (
    <div className="grid gap-8 md:grid-cols-[200px_1fr]">
      <nav aria-label="Topics" className="scrollbar-hide -mx-1 flex gap-1 overflow-x-auto px-1 pb-1 md:mx-0 md:flex-col md:gap-0.5 md:overflow-visible md:px-0">
        <p className="mb-2 hidden px-3 text-sm text-muted-foreground md:block">Topics</p>
        {[{ id: null as string | null, name: "All topics" }, ...(topics.data ?? [])].map((t) => {
          const n = t.id ? (counts.get(t.id) ?? 0) : all.length;
          const active = topicId === t.id;
          return (
            <button
              key={t.id ?? "all"}
              type="button"
              onClick={() => setTopic(t.id)}
              className={cn(
                "flex h-9 shrink-0 items-center justify-between gap-3 whitespace-nowrap rounded-[10px] px-3 text-left text-sm transition-colors",
                active ? "bg-mist text-pine" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {t.name}
              <span className="tabular text-xs">{n}</span>
            </button>
          );
        })}
        {adding ? (
          <form
            className="mt-1 px-1"
            onSubmit={(e) => {
              e.preventDefault();
              createTopic.mutate(newTopic, {
                onSuccess: (t) => {
                  setTopic(t.id);
                  setNewTopic("");
                  setAdding(false);
                  toast({ title: `Added topic ${t.name}`, status: "success" });
                },
                onError: (err) => toast({ title: err.message, status: "error" }),
              });
            }}
          >
            <input
              autoFocus
              value={newTopic}
              onChange={(e) => setNewTopic(e.target.value)}
              onBlur={() => !newTopic && setAdding(false)}
              placeholder="Topic name"
              aria-label="New topic name"
              className="h-9 w-full rounded-[10px] border border-input bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-pine/40"
            />
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground md:mt-1"
          >
            <Plus className="h-3.5 w-3.5" /> New topic
          </button>
        )}
      </nav>

      <section aria-label="Rules" className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <label className="relative min-w-56 flex-1">
            <span className="sr-only">Search rules</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search rules"
              className="h-10 w-full rounded-[10px] border border-input bg-card pl-9 pr-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-pine/40"
            />
          </label>
          <LinkBtn href={newHref}>
            <Plus className="h-4 w-4" /> New rule
          </LinkBtn>
        </div>

        {rules.isLoading ? (
          <div className="flex flex-col gap-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-[76px] animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            title={all.length === 0 ? "No rules yet" : "No rules match"}
            body={
              all.length === 0
                ? "Write the first one in plain words. Recon tidies it up and works out when it applies."
                : "Try another topic or clear the search."
            }
            action={all.length === 0 ? <LinkBtn href={newHref}>Write a rule</LinkBtn> : undefined}
          />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {visible.map((r) => (
              <li key={r.id}>
                <RuleRow rule={r} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
