import { and, desc, eq, gte, inArray, isNull, type SQL } from "drizzle-orm";
import type { Check, MatchedRule, Outcome, Stats, ViolationQuery, ViolationRow } from "@/lib/types";
import type { Db } from "../db/client";
import { iso } from "../db/ids";
import { checkMatches, checks, members, projects, rules, ruleVersions, type Engine } from "../db/schema";

/** A recordOutcome refusal. `status` is the HTTP status the routes return. */
export class OutcomeError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = "OutcomeError";
  }
}

export type StoredMatch = MatchedRule & { quoteVerified?: boolean };
export type NewCheck = Omit<Check, "matches"> & { matches: StoredMatch[]; engine: Engine; latencyMs: number };
export type CheckQuery = {
  projectId?: string;
  userId?: string;
  outcome?: Outcome;
  since?: Date;
  limit?: number;
  /** Leave out checks a hook settled as covered by an earlier decision. */
  excludeCovered?: boolean;
};

const DAY = 86_400_000;
const WEEK = 7 * DAY;

const byFirmness = (a: MatchedRule, b: MatchedRule) =>
  b.priority - a.priority || (a.scope === b.scope ? a.ruleNumber - b.ruleNumber : a.scope === "org" ? -1 : 1);

export async function insertCheck(db: Db, c: NewCheck): Promise<void> {
  const insertCheckRow = db.insert(checks).values({
    id: c.id,
    createdAt: new Date(c.createdAt),
    userId: c.userId,
    projectId: c.projectId,
    tool: c.tool,
    prompt: c.prompt,
    verdict: c.verdict,
    reply: c.reply,
    questions: c.questions,
    outcome: c.outcome,
    reason: c.reason,
    engine: c.engine,
    latencyMs: c.latencyMs,
  });
  if (!c.matches.length) {
    await insertCheckRow;
    return;
  }
  await db.batch([
    insertCheckRow,
    db.insert(checkMatches).values(
      c.matches.map((m) => ({
        checkId: c.id,
        ruleId: m.ruleId,
        ruleVersion: m.ruleVersion,
        priority: m.priority,
        status: m.status,
        why: m.why,
        quote: m.quote,
        quoteVerified: m.quoteVerified ?? true,
      })),
    ),
  ]);
}

async function matchesFor(db: Db, checkIds: string[]): Promise<Map<string, MatchedRule[]>> {
  const map = new Map<string, MatchedRule[]>();
  if (!checkIds.length) return map;
  const rows = await db
    .select({
      checkId: checkMatches.checkId,
      ruleId: checkMatches.ruleId,
      ruleVersion: checkMatches.ruleVersion,
      priority: checkMatches.priority,
      status: checkMatches.status,
      why: checkMatches.why,
      quote: checkMatches.quote,
      ruleNumber: rules.number,
      scope: rules.scope,
      currentTitle: rules.title,
      versionTitle: ruleVersions.title,
      projectName: projects.name,
    })
    .from(checkMatches)
    .innerJoin(rules, eq(rules.id, checkMatches.ruleId))
    .leftJoin(ruleVersions, and(eq(ruleVersions.ruleId, checkMatches.ruleId), eq(ruleVersions.version, checkMatches.ruleVersion)))
    .leftJoin(projects, eq(projects.id, rules.projectId))
    .where(inArray(checkMatches.checkId, checkIds));
  for (const r of rows) {
    const list = map.get(r.checkId) ?? [];
    list.push({
      ruleId: r.ruleId,
      ruleNumber: r.ruleNumber,
      // The title as it read in the version that was checked.
      ruleTitle: r.versionTitle ?? r.currentTitle,
      ruleVersion: r.ruleVersion,
      scope: r.scope,
      projectName: r.projectName ?? null,
      priority: r.priority,
      status: r.status,
      why: r.why,
      quote: r.quote,
    });
    map.set(r.checkId, list);
  }
  for (const list of map.values()) list.sort(byFirmness);
  return map;
}

function checkConds(q: CheckQuery & { id?: string }): SQL | undefined {
  const conds: SQL[] = [];
  if (q.id) conds.push(eq(checks.id, q.id));
  if (q.projectId) conds.push(eq(checks.projectId, q.projectId));
  if (q.userId) conds.push(eq(checks.userId, q.userId));
  if (q.outcome) conds.push(eq(checks.outcome, q.outcome));
  if (q.since) conds.push(gte(checks.createdAt, q.since));
  if (q.excludeCovered) conds.push(isNull(checks.coveredBy));
  return conds.length ? and(...conds) : undefined;
}

async function loadChecks(db: Db, q: CheckQuery & { id?: string }): Promise<Check[]> {
  const base = db
    .select({ c: checks, userName: members.name, projectName: projects.name })
    .from(checks)
    .innerJoin(members, eq(members.id, checks.userId))
    .innerJoin(projects, eq(projects.id, checks.projectId))
    .where(checkConds(q))
    .orderBy(desc(checks.createdAt));
  const rows = q.limit ? await base.limit(q.limit) : await base;
  const matches = await matchesFor(db, rows.map((r) => r.c.id));
  return rows.map(({ c, userName, projectName }) => ({
    id: c.id,
    createdAt: iso(c.createdAt),
    userId: c.userId,
    userName,
    projectId: c.projectId,
    projectName,
    tool: c.tool,
    prompt: c.prompt,
    matches: matches.get(c.id) ?? [],
    verdict: c.verdict,
    reply: c.reply,
    questions: c.questions,
    outcome: c.outcome,
    reason: c.reason,
  }));
}

export async function getCheck(db: Db, id: string): Promise<Check | null> {
  const [c] = await loadChecks(db, { id });
  return c ?? null;
}

/** Checks newest first. */
export async function listChecks(db: Db, q: CheckQuery = {}): Promise<Check[]> {
  return loadChecks(db, q);
}

/** One row per conflicting rule per check, newest first. */
export async function listViolations(db: Db, q: ViolationQuery = {}): Promise<ViolationRow[]> {
  const conds: SQL[] = [eq(checkMatches.status, "conflict")];
  if (q.scope) conds.push(eq(rules.scope, q.scope));
  if (q.projectId) conds.push(eq(checks.projectId, q.projectId));
  if (q.user) conds.push(eq(checks.userId, q.user));
  if (q.outcome) conds.push(eq(checks.outcome, q.outcome));
  if (q.ruleId) conds.push(eq(checkMatches.ruleId, q.ruleId));
  if (q.minPriority && q.minPriority > 1) conds.push(gte(checkMatches.priority, q.minPriority));
  const rows = await db
    .select({
      checkId: checks.id,
      createdAt: checks.createdAt,
      userName: members.name,
      projectName: projects.name,
      tool: checks.tool,
      prompt: checks.prompt,
      outcome: checks.outcome,
      reason: checks.reason,
      ruleId: checkMatches.ruleId,
      ruleVersion: checkMatches.ruleVersion,
      priority: checkMatches.priority,
      ruleNumber: rules.number,
      scope: rules.scope,
      currentTitle: rules.title,
      versionTitle: ruleVersions.title,
    })
    .from(checkMatches)
    .innerJoin(checks, eq(checks.id, checkMatches.checkId))
    .innerJoin(members, eq(members.id, checks.userId))
    .innerJoin(projects, eq(projects.id, checks.projectId))
    .innerJoin(rules, eq(rules.id, checkMatches.ruleId))
    .leftJoin(ruleVersions, and(eq(ruleVersions.ruleId, checkMatches.ruleId), eq(ruleVersions.version, checkMatches.ruleVersion)))
    .where(and(...conds))
    .orderBy(desc(checks.createdAt), desc(checkMatches.priority));
  return rows.map((r) => ({
    id: `${r.checkId}:${r.ruleId}`,
    checkId: r.checkId,
    createdAt: iso(r.createdAt),
    userName: r.userName,
    projectName: r.projectName,
    tool: r.tool,
    prompt: r.prompt,
    ruleId: r.ruleId,
    ruleNumber: r.ruleNumber,
    ruleTitle: r.versionTitle ?? r.currentTitle,
    ruleVersion: r.ruleVersion,
    scope: r.scope,
    priority: r.priority,
    outcome: r.outcome,
    reason: r.reason,
  }));
}

const SETTLE_WINDOW_MS = 30 * 60_000;

/**
 * The same situation often produces several checks (the prompt hook, then
 * recon_check, then the push hook). Once the person decides, their other pending
 * checks in this project from the last 30 minutes whose conflicts are all covered
 * by this decision take the same outcome, so they don't stay open forever.
 */
async function settleRelated(db: Db, decided: Check, outcome: Outcome, reason: string | null) {
  const covered = new Set(decided.matches.filter((m) => m.status === "conflict").map((m) => m.ruleId));
  if (!covered.size) return;
  const since = new Date(Date.now() - SETTLE_WINDOW_MS);
  const pending = await listChecks(db, { userId: decided.userId, projectId: decided.projectId, outcome: "pending", since });
  const ids = pending
    .filter((c) => c.id !== decided.id)
    .filter((c) => {
      const conflicts = c.matches.filter((m) => m.status === "conflict");
      return conflicts.length > 0 && conflicts.every((m) => covered.has(m.ruleId));
    })
    .map((c) => c.id);
  if (ids.length)
    await db.update(checks).set({ outcome, reason }).where(and(inArray(checks.id, ids), eq(checks.outcome, "pending")));
}

/**
 * Records what the person did after a conflict. Overriding priority 8–9 needs a
 * reason; priority 10 can never be overridden; a recorded outcome is final.
 */
export async function recordOutcome(
  db: Db,
  id: string,
  outcome: Outcome,
  reason?: string | null,
  opts: { coveredBy?: string } = {},
): Promise<Check> {
  if (outcome !== "complied" && outcome !== "overridden") throw new OutcomeError("Outcome must be complied or overridden.");
  const check = await getCheck(db, id);
  if (!check) throw new OutcomeError("Check not found.", 404);
  const top = Math.max(0, ...check.matches.filter((m) => m.status === "conflict").map((m) => m.priority));
  if (outcome === "overridden" && top >= 10) throw new OutcomeError("Priority 10 rules can't be overridden.");
  const why = reason?.trim() ?? "";
  if (outcome === "overridden" && top >= 8 && !why)
    throw new OutcomeError("This rule is priority 8 or higher, so overriding it needs a reason.");
  const stored = outcome === "overridden" ? why || null : null;
  // Only a pending check takes an outcome, so a logged override can't be rewritten later.
  const updated = await db
    .update(checks)
    .set({ outcome, reason: stored, coveredBy: opts.coveredBy ?? null })
    .where(and(eq(checks.id, id), eq(checks.outcome, "pending")))
    .returning({ id: checks.id });
  if (!updated.length) throw new OutcomeError("This check already has a recorded outcome.", 409);
  await settleRelated(db, check, outcome, stored);
  return { ...check, outcome, reason: stored };
}

export async function getStats(db: Db): Promise<Stats> {
  const now = Date.now();
  const since = now - WEEK;
  const [all, rows, active] = await Promise.all([
    db.select({ createdAt: checks.createdAt, outcome: checks.outcome }).from(checks),
    listViolations(db, {}),
    db.$count(rules, eq(rules.active, true)),
  ]);
  const recent = all.filter((c) => c.createdAt.getTime() >= since);

  const dayLabels: string[] = [];
  const checksByDay: number[] = [];
  const violationsByDay: number[] = [];
  for (let i = 6; i >= 0; i--) {
    const day = new Date(now - i * DAY);
    const key = day.toDateString();
    dayLabels.push(day.toLocaleDateString("en-GB", { weekday: "short" }));
    checksByDay.push(all.filter((c) => c.createdAt.toDateString() === key).length);
    violationsByDay.push(rows.filter((r) => new Date(r.createdAt).toDateString() === key).length);
  }

  const counts = new Map<string, { row: ViolationRow; count: number }>();
  for (const r of rows) {
    const e = counts.get(r.ruleId);
    if (e) e.count++;
    else counts.set(r.ruleId, { row: r, count: 1 });
  }
  const ruleIds = [...counts.keys()];
  const current = ruleIds.length
    ? await db.select({ id: rules.id, title: rules.title, priority: rules.priority }).from(rules).where(inArray(rules.id, ruleIds))
    : [];
  const byId = new Map(current.map((r) => [r.id, r]));
  const mostBroken = [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map(({ row, count }) => ({
      ruleId: row.ruleId,
      ruleNumber: row.ruleNumber,
      title: byId.get(row.ruleId)?.title ?? row.ruleTitle,
      scope: row.scope,
      priority: byId.get(row.ruleId)?.priority ?? row.priority,
      count,
    }));

  return {
    activeRules: active,
    checksThisWeek: recent.length,
    violationsThisWeek: rows.filter((r) => Date.parse(r.createdAt) >= since).length,
    overridesThisWeek: recent.filter((c) => c.outcome === "overridden").length,
    checksByDay,
    violationsByDay,
    dayLabels,
    mostBroken,
  };
}
