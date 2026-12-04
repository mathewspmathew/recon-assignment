"use client";

import Link from "next/link";
import { Table } from "@/components/motion/table";
import type { TableColumn } from "@/components/motion/table/types";
import { useLogUi } from "@/lib/stores";
import type { ViolationRow } from "@/lib/types";
import { OutcomeBadge, PriorityBadge, ScopeTag, timeAgo } from "./ui";

export function ViolationsTable({ rows, loading, hideProject = false }: { rows: ViolationRow[]; loading?: boolean; hideProject?: boolean }) {
  const openCheck = useLogUi((s) => s.openCheck);

  const columns: TableColumn<ViolationRow>[] = [
    {
      key: "createdAt",
      header: "When",
      width: "88px",
      sortable: true,
      cell: (r) => <span className="tabular text-sm text-muted-foreground">{timeAgo(r.createdAt)}</span>,
    },
    { key: "userName", header: "Who", width: "112px", sortable: true, cell: (r) => <span className="text-sm">{r.userName}</span> },
    ...(hideProject
      ? []
      : [{ key: "projectName", header: "Project", width: "128px", sortable: true, cell: (r: ViolationRow) => <span className="text-sm">{r.projectName}</span> }]),
    {
      key: "prompt",
      header: "What they asked for",
      width: "220px",
      cell: (r) => (
        <button
          type="button"
          onClick={() => openCheck(r.checkId)}
          className="line-clamp-1 text-left text-sm text-foreground underline-offset-4 hover:underline"
          title="Open the full check"
        >
          {r.prompt}
        </button>
      ),
    },
    {
      key: "ruleTitle",
      header: "Rule broken",
      width: "240px",
      cell: (r) => (
        <Link href={`/app/rules/${r.ruleId}`} className="flex min-w-0 items-center gap-2 text-sm text-pine underline-offset-4 hover:underline">
          <span className="tabular shrink-0 text-muted-foreground">#{r.ruleNumber}</span>
          <span className="truncate">{r.ruleTitle}</span>
          <span className="shrink-0 text-xs text-muted-foreground">v{r.ruleVersion}</span>
        </Link>
      ),
    },
    { key: "scope", header: "Scope", width: "112px", cell: (r) => <ScopeTag scope={r.scope} projectName={r.scope === "project" ? r.projectName : null} /> },
    { key: "priority", header: "Priority", width: "80px", sortable: true, align: "center", cell: (r) => <PriorityBadge priority={r.priority} /> },
    { key: "outcome", header: "Outcome", width: "118px", cell: (r) => <OutcomeBadge outcome={r.outcome} /> },
  ];

  return (
    <Table
      data={rows}
      columns={columns}
      getRowId={(r) => r.id}
      loading={loading}
      rowHeight={56}
      height={Math.min(620, Math.max(220, rows.length * 56 + 60))}
      resizable
      emptyState={<p className="py-10 text-center text-sm text-muted-foreground">No violations match these filters.</p>}
      className="rounded-xl border border-border bg-card"
    />
  );
}
