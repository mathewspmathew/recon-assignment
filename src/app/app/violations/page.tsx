"use client";

import { useState } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { CheckDrawer } from "@/components/recon/check-drawer";
import { FilterSelect, OutcomeBadge, PageHeader, timeAgo } from "@/components/recon/ui";
import { ViolationsTable } from "@/components/recon/violations-table";
import { useChecks, useMembers, useProjects, useViolations } from "@/lib/api";
import { useLogUi } from "@/lib/stores";
import type { Outcome, Scope } from "@/lib/types";

export default function ViolationsPage() {
  const { filters, setFilter, clearFilters, openCheck } = useLogUi();
  const [view, setView] = useState<"violations" | "all">("violations");
  const members = useMembers();
  const projects = useProjects();
  const violations = useViolations(filters);
  const checks = useChecks({ projectId: filters.projectId || undefined, user: filters.user || undefined });

  const active = Object.entries(filters).some(([k, v]) => (k === "minPriority" ? v !== 1 : v !== ""));

  return (
    <>
      <PageHeader
        title="Violations"
        description="Every time someone's request ran against a rule. Each row links to the exact version of the rule it broke, and opens the full check."
      />

      <div className="mb-5 flex flex-wrap items-end gap-3">
        <Tabs value={view} onValueChange={(v) => setView(v as typeof view)} variant="segment">
          <TabsList>
            <TabsTrigger value="violations">Violations</TabsTrigger>
            <TabsTrigger value="all">All checks</TabsTrigger>
          </TabsList>
        </Tabs>
        <span className="mx-1 hidden h-8 w-px bg-border sm:block" />
        {view === "violations" && (
          <FilterSelect
            label="Scope"
            value={filters.scope}
            onChange={(v) => setFilter("scope", v as Scope | "")}
            options={[
              { value: "", label: "Org and project" },
              { value: "org", label: "Org rules" },
              { value: "project", label: "Project rules" },
            ]}
          />
        )}
        <FilterSelect
          label="Project"
          value={filters.projectId}
          onChange={(v) => setFilter("projectId", v)}
          options={[{ value: "", label: "All projects" }, ...(projects.data ?? []).map((p) => ({ value: p.id, label: p.name }))]}
        />
        <FilterSelect
          label="Person"
          value={filters.user}
          onChange={(v) => setFilter("user", v)}
          options={[{ value: "", label: "Everyone" }, ...(members.data ?? []).map((m) => ({ value: m.id, label: m.name }))]}
        />
        {view === "violations" && (
          <>
            <FilterSelect
              label="Outcome"
              value={filters.outcome}
              onChange={(v) => setFilter("outcome", v as Outcome | "")}
              options={[
                { value: "", label: "Any outcome" },
                { value: "overridden", label: "Overridden" },
                { value: "complied", label: "Followed" },
                { value: "pending", label: "Warned" },
              ]}
            />
            <FilterSelect
              label="Priority"
              value={String(filters.minPriority)}
              onChange={(v) => setFilter("minPriority", Number(v))}
              options={[
                { value: "1", label: "Any priority" },
                { value: "4", label: "Warn and stop (4+)" },
                { value: "8", label: "Stop only (8+)" },
              ]}
            />
          </>
        )}
        {active && (
          <button type="button" onClick={clearFilters} className="h-9 px-2 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            Clear filters
          </button>
        )}
      </div>

      {view === "violations" ? (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            {violations.data ? `${violations.data.length} violation${violations.data.length === 1 ? "" : "s"}` : " "}
          </p>
          <ViolationsTable rows={violations.data ?? []} loading={violations.isLoading} />
        </>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {(checks.data ?? []).map((c) => {
            const conflicts = c.matches.filter((m) => m.status === "conflict").length;
            return (
              <li key={c.id}>
                <button type="button" onClick={() => openCheck(c.id)} className="flex w-full items-center gap-4 px-5 py-3.5 text-left hover:bg-mist/50">
                  <span className="tabular w-20 shrink-0 text-sm text-muted-foreground">{timeAgo(c.createdAt)}</span>
                  <span className="w-28 shrink-0 text-sm">{c.userName}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-foreground">{c.prompt}</span>
                  <span className="shrink-0 text-sm text-muted-foreground">
                    {conflicts === 0 ? "No conflicts" : `${conflicts} conflict${conflicts === 1 ? "" : "s"}`}
                  </span>
                  <span className="w-28 shrink-0 text-right">{conflicts > 0 && <OutcomeBadge outcome={c.outcome} />}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <CheckDrawer />
    </>
  );
}
