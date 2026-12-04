import type { Rule, RuleWithStats, Stats, ViolationRow } from "@/lib/types";
import { seed, type Db, type RuleHint } from "./seed";

/**
 * In-memory store for the UI phase. Lives on globalThis so it survives hot
 * reloads in dev. Swapped for Postgres (Neon + Drizzle) in the backend phase.
 */
const g = globalThis as unknown as { __reconDb?: Db };

export function db(): Db {
  g.__reconDb ??= seed();
  return g.__reconDb;
}

export function resetDb() {
  g.__reconDb = seed();
}

export function newId(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

const STOP = new Set([
  "about", "after", "before", "their", "there", "which", "while", "would", "should", "someone", "change", "changes",
  "being", "every", "never", "where", "anything", "always", "because", "within", "without", "those", "these", "other",
]);

/** Rough keywords for a rule written in the UI, until the LLM matcher replaces this. */
export function deriveHint(rule: Pick<Rule, "text" | "appliesWhen" | "title">): RuleHint {
  // Title and rule text carry the specific nouns; the Applies-when line is often generic.
  const words = `${rule.title} ${rule.text}`
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 4 && !STOP.has(w));
  return {
    keywords: Array.from(new Set(words)).slice(0, 12),
    friday: /friday/i.test(`${rule.appliesWhen} ${rule.text}`),
  };
}

export function violationRows(): ViolationRow[] {
  const rows: ViolationRow[] = [];
  for (const c of db().checks) {
    for (const m of c.matches) {
      if (m.status !== "conflict") continue;
      rows.push({
        id: `${c.id}:${m.ruleId}`,
        checkId: c.id,
        createdAt: c.createdAt,
        userName: c.userName,
        projectName: c.projectName,
        tool: c.tool,
        prompt: c.prompt,
        ruleId: m.ruleId,
        ruleNumber: m.ruleNumber,
        ruleTitle: m.ruleTitle,
        ruleVersion: m.ruleVersion,
        scope: m.scope,
        priority: m.priority,
        outcome: c.outcome,
        reason: c.reason,
      });
    }
  }
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function withStats(rule: Rule): RuleWithStats {
  const d = db();
  return {
    ...rule,
    violationCount: violationRows().filter((v) => v.ruleId === rule.id).length,
    projectName: rule.projectId ? (d.projects.find((p) => p.id === rule.projectId)?.name ?? null) : null,
    topicName: d.topics.find((t) => t.id === rule.topicId)?.name ?? "Other",
  };
}

const WEEK = 7 * 86_400_000;

export function stats(): Stats {
  const d = db();
  const since = Date.now() - WEEK;
  const recent = d.checks.filter((c) => Date.parse(c.createdAt) >= since);
  const rows = violationRows();
  const recentRows = rows.filter((r) => Date.parse(r.createdAt) >= since);

  const dayLabels: string[] = [];
  const checksByDay: number[] = [];
  const violationsByDay: number[] = [];
  for (let i = 6; i >= 0; i--) {
    const day = new Date(Date.now() - i * 86_400_000);
    const key = day.toDateString();
    dayLabels.push(day.toLocaleDateString("en-GB", { weekday: "short" }));
    checksByDay.push(d.checks.filter((c) => new Date(c.createdAt).toDateString() === key).length);
    violationsByDay.push(rows.filter((r) => new Date(r.createdAt).toDateString() === key).length);
  }

  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.ruleId, (counts.get(r.ruleId) ?? 0) + 1);
  const mostBroken = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([ruleId, count]) => {
      const rule = d.rules.find((r) => r.id === ruleId)!;
      return { ruleId, ruleNumber: rule.number, title: rule.title, scope: rule.scope, priority: rule.priority, count };
    });

  return {
    activeRules: d.rules.filter((r) => r.active).length,
    checksThisWeek: recent.length,
    violationsThisWeek: recentRows.length,
    overridesThisWeek: recent.filter((c) => c.outcome === "overridden").length,
    checksByDay,
    violationsByDay,
    dayLabels,
    mostBroken,
  };
}
