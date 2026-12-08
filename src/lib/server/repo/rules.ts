import { and, asc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Rule, RuleSource, RuleVersion, RuleWithStats, SaveRuleInput, Scope, Topic, ViolationRow } from "@/lib/types";
import type { Db } from "../db/client";
import { iso, newId } from "../db/ids";
import { checkMatches, projects, rules, ruleVersions, topics, type RuleHint } from "../db/schema";
import { listViolations } from "./checks";

export type RuleQuery = { scope?: Scope; projectId?: string; topicId?: string; includeOrg?: boolean };
export type RulePatch = {
  title?: string;
  text?: string;
  appliesWhen?: string;
  priority?: number;
  topicId?: string;
  active?: boolean;
  source?: RuleSource;
  editedBy?: string;
  note?: string;
  /** The lead's trigger words. Not part of the rule's wording, so no new version. */
  triggers?: string[];
};

type RuleRow = typeof rules.$inferSelect;

const STOP = new Set([
  "about", "after", "before", "their", "there", "which", "while", "would", "should", "someone", "change", "changes",
  "being", "every", "never", "where", "anything", "always", "because", "within", "without", "those", "these", "other",
]);

/** Rough keywords for the keyword fallback, for rules written in the UI. */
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

/** Trigger words as stored: lower case, trimmed, no repeats, short, at most 20. */
export function cleanTriggers(words: unknown): string[] {
  if (!Array.isArray(words)) return [];
  const out = words
    .filter((w): w is string => typeof w === "string")
    .map((w) => w.toLowerCase().replace(/\s+/g, " ").trim())
    .filter((w) => w.length > 0 && w.length <= 40);
  return Array.from(new Set(out)).slice(0, 20);
}

const clampPriority = (p: number) => Math.min(10, Math.max(1, Math.round(p)));

async function versionsFor(db: Db, ids: string[]): Promise<Map<string, RuleVersion[]>> {
  const map = new Map<string, RuleVersion[]>();
  if (!ids.length) return map;
  const rows = await db.select().from(ruleVersions).where(inArray(ruleVersions.ruleId, ids)).orderBy(asc(ruleVersions.version));
  for (const v of rows) {
    const list = map.get(v.ruleId) ?? [];
    list.push({
      version: v.version,
      title: v.title,
      text: v.text,
      appliesWhen: v.appliesWhen,
      priority: v.priority,
      source: v.source,
      editedBy: v.editedBy,
      editedAt: iso(v.editedAt),
      note: v.note,
    });
    map.set(v.ruleId, list);
  }
  return map;
}

function toRule(r: RuleRow, versions: RuleVersion[]): Rule & { hints: RuleHint | null } {
  return {
    id: r.id,
    number: r.number,
    scope: r.scope,
    projectId: r.projectId,
    topicId: r.topicId,
    title: r.title,
    text: r.text,
    appliesWhen: r.appliesWhen,
    priority: r.priority,
    active: r.active,
    source: r.source,
    version: r.version,
    versions,
    createdBy: r.createdBy,
    updatedAt: iso(r.updatedAt),
    triggers: r.hints?.triggers ?? r.hints?.keywords ?? [],
    hints: r.hints ?? null,
  };
}

async function withStats(db: Db, where: SQL | undefined): Promise<RuleWithStats[]> {
  const rows = await db
    .select({
      rule: rules,
      projectName: projects.name,
      topicName: topics.name,
      violationCount: sql<number>`(select count(*)::int from ${checkMatches} where ${checkMatches.ruleId} = ${rules.id} and ${checkMatches.status} = 'conflict')`,
    })
    .from(rules)
    .leftJoin(projects, eq(projects.id, rules.projectId))
    .leftJoin(topics, eq(topics.id, rules.topicId))
    .where(where);
  const versions = await versionsFor(db, rows.map((r) => r.rule.id));
  return rows
    .map(({ rule, projectName, topicName, violationCount }) => {
      const { hints: _hints, ...plain } = toRule(rule, versions.get(rule.id) ?? []);
      void _hints;
      return { ...plain, projectName: projectName ?? null, topicName: topicName ?? "Other", violationCount };
    })
    .sort((a, b) => b.priority - a.priority || a.number - b.number);
}

export async function listRules(db: Db, q: RuleQuery = {}): Promise<RuleWithStats[]> {
  const conds: (SQL | undefined)[] = [];
  if (q.topicId) conds.push(eq(rules.topicId, q.topicId));
  if (q.scope === "org") conds.push(eq(rules.scope, "org"));
  else if (q.scope === "project") {
    conds.push(eq(rules.scope, "project"));
    if (q.projectId) conds.push(eq(rules.projectId, q.projectId));
  } else if (q.projectId) {
    conds.push(q.includeOrg ? or(eq(rules.projectId, q.projectId), eq(rules.scope, "org")) : eq(rules.projectId, q.projectId));
  }
  return withStats(db, conds.length ? and(...conds) : undefined);
}

export async function getRule(db: Db, id: string): Promise<{ rule: RuleWithStats; violations: ViolationRow[] } | null> {
  const [rule] = await withStats(db, eq(rules.id, id));
  if (!rule) return null;
  return { rule, violations: await listViolations(db, { ruleId: id }) };
}

/** Active org rules plus this project's active rules, with their keyword hints. */
export async function activeRulesFor(db: Db, projectId: string): Promise<(Rule & { hints: RuleHint | null })[]> {
  const rows = await db
    .select()
    .from(rules)
    .where(and(eq(rules.active, true), or(eq(rules.scope, "org"), eq(rules.projectId, projectId))));
  const versions = await versionsFor(db, rows.map((r) => r.id));
  return rows.map((r) => toRule(r, versions.get(r.id) ?? [])).sort((a, b) => b.priority - a.priority || a.number - b.number);
}

export async function createRule(db: Db, input: SaveRuleInput): Promise<RuleWithStats> {
  const id = newId("r");
  const now = new Date();
  const text = input.text.trim();
  const title = input.title?.trim() || text.split(/[.!?]/)[0].slice(0, 80);
  const appliesWhen = input.appliesWhen?.trim() ?? "";
  const priority = clampPriority(input.priority ?? 5);
  const source: RuleSource = input.source === "ai" ? "ai" : "as-written";
  const createdBy = input.createdBy || "Unknown";
  const scope: Scope = input.scope === "project" ? "project" : "org";
  await db.batch([
    db.insert(rules).values({
      id,
      number: sql`(select coalesce(max(${rules.number}), 0) + 1 from ${rules})`,
      scope,
      projectId: scope === "project" ? input.projectId : null,
      topicId: input.topicId,
      title,
      text,
      appliesWhen,
      priority,
      active: true,
      source,
      version: 1,
      createdBy,
      updatedAt: now,
      hints: { ...deriveHint({ title, text, appliesWhen }), ...(input.triggers ? { triggers: cleanTriggers(input.triggers) } : {}) },
    }),
    db.insert(ruleVersions).values({ ruleId: id, version: 1, title, text, appliesWhen, priority, source, editedBy: createdBy, editedAt: now, note: "Created." }),
  ]);
  const [rule] = await withStats(db, eq(rules.id, id));
  return rule;
}

/** Content changes add a version; switching a rule on or off, or moving its topic, does not. */
export async function updateRule(db: Db, id: string, patch: RulePatch): Promise<RuleWithStats | null> {
  const [rule] = await db.select().from(rules).where(eq(rules.id, id));
  if (!rule) return null;

  const next = {
    title: patch.title?.trim() ?? rule.title,
    text: patch.text?.trim() ?? rule.text,
    appliesWhen: patch.appliesWhen?.trim() ?? rule.appliesWhen,
    priority: patch.priority !== undefined ? clampPriority(patch.priority) : rule.priority,
  };
  const changed =
    next.title !== rule.title || next.text !== rule.text || next.appliesWhen !== rule.appliesWhen || next.priority !== rule.priority;
  if (changed && !next.text) throw new Error("A rule can't be empty.");

  const set: Partial<typeof rules.$inferInsert> = {};
  if (typeof patch.active === "boolean" && patch.active !== rule.active) {
    // Switching a rule on or off changes what Recon checks, so reused checks must see it.
    set.active = patch.active;
    set.updatedAt = new Date();
  }
  if (patch.topicId) set.topicId = patch.topicId;
  if (patch.triggers) {
    const triggers = cleanTriggers(patch.triggers);
    const current = cleanTriggers(rule.hints?.triggers ?? rule.hints?.keywords ?? []);
    if (triggers.join("\n") !== current.join("\n")) {
      set.hints = { ...(rule.hints ?? deriveHint(next)), triggers };
      set.updatedAt = new Date();
    }
  }

  if (changed) {
    const now = new Date();
    const source = patch.source ?? rule.source;
    const version = rule.version + 1;
    // New wording, new keywords: keep the old ones and add the new text's, so an edit
    // can only make the prompt filter check more. "Fridays only" follows the new wording.
    const derived = deriveHint(next);
    const old = rule.hints ?? null;
    const hints: RuleHint = {
      ...(old ?? {}),
      ...(set.hints ?? {}),
      keywords: Array.from(new Set([...(old?.keywords ?? []), ...derived.keywords])),
      friday: derived.friday,
    };
    Object.assign(set, next, { source, version, updatedAt: now, hints });
    await db.batch([
      db.update(rules).set(set).where(eq(rules.id, id)),
      db.insert(ruleVersions).values({
        ruleId: id,
        version,
        ...next,
        source,
        editedBy: patch.editedBy || "Unknown",
        editedAt: now,
        note: patch.note?.trim() || "Edited.",
      }),
    ]);
  } else if (Object.keys(set).length) {
    await db.update(rules).set(set).where(eq(rules.id, id));
  }
  const [updated] = await withStats(db, eq(rules.id, id));
  return updated;
}

export async function listTopics(db: Db): Promise<Topic[]> {
  return db.select({ id: topics.id, name: topics.name }).from(topics).orderBy(asc(topics.sort));
}

/** Returns null when a topic with that name already exists. */
export async function createTopic(db: Db, name: string): Promise<Topic | null> {
  const clean = name.trim();
  const [dupe] = await db.select().from(topics).where(sql`lower(${topics.name}) = lower(${clean})`);
  if (dupe) return null;
  const topic = { id: newId("t"), name: clean };
  await db.insert(topics).values(topic);
  return topic;
}
