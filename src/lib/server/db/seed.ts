import { sql } from "drizzle-orm";
import { bandOf } from "@/lib/priority";
import type { RuleSource } from "@/lib/types";
import type { Db } from "./client";
import { hashKey, previewKey } from "../repo/keys";
import { at, CHECKS, DEMO_CONNECTIONS, DEMO_KEYS, firstSentence, MEMBERS, PROJECTS, RULES, TOPICS } from "./seed-data";
import { apiKeys, checkMatches, checks, connections, members, projectMembers, projects, rules, ruleVersions, settings, topics } from "./schema";

const TABLES = [
  "connections",
  "api_keys",
  "check_matches",
  "checks",
  "rule_versions",
  "rules",
  "project_members",
  "projects",
  "topics",
  "members",
  "settings",
];

export async function truncateAll(db: Db) {
  await db.execute(sql.raw(`TRUNCATE ${TABLES.join(", ")} RESTART IDENTITY CASCADE`));
}

/** Inserts the Northwind demo data into empty tables. */
export async function seedDatabase(db: Db) {
  const ruleRows = RULES.map((r, i) => {
    const created = at(20 - i, 10);
    const source = r.source ?? "ai";
    const versions = (r.history ?? []).map((h, vi) => ({
      ruleId: r.id,
      version: vi + 1,
      title: r.title,
      text: h.text,
      appliesWhen: r.appliesWhen,
      priority: h.priority,
      source: "as-written" as RuleSource,
      editedBy: r.createdBy,
      editedAt: new Date(at(h.daysAgo, 11)),
      note: h.note,
    }));
    versions.push({
      ruleId: r.id,
      version: versions.length + 1,
      title: r.title,
      text: r.text,
      appliesWhen: r.appliesWhen,
      priority: r.priority,
      source,
      editedBy: r.createdBy,
      editedAt: new Date(r.history ? at(5, 15) : created),
      note: r.history ? "Made it specific: merging counts as releasing, and on-call signs off." : "Created.",
    });
    const rule = {
      id: r.id,
      number: i + 1,
      scope: r.scope,
      projectId: r.projectId,
      topicId: r.topicId,
      title: r.title,
      text: r.text,
      appliesWhen: r.appliesWhen,
      priority: r.priority,
      active: true,
      source,
      version: versions.length,
      createdBy: r.createdBy,
      updatedAt: versions[versions.length - 1].editedAt,
      hints: r.hint,
    };
    return { rule, versions };
  });
  const ruleById = new Map(ruleRows.map(({ rule }) => [rule.id, rule]));

  const checkRows = CHECKS.map((c, i) => {
    const id = `c-seed-${i + 1}`;
    const matches = c.hits.map((h) => {
      const r = ruleById.get(h.rule)!;
      return { checkId: id, ruleId: r.id, ruleVersion: r.version, priority: r.priority, status: h.status, why: h.why, quote: firstSentence(r.text), quoteVerified: true };
    });
    const conflicts = matches.filter((m) => m.status === "conflict");
    const top = Math.max(0, ...conflicts.map((m) => m.priority));
    const check = {
      id,
      createdAt: new Date(at(c.daysAgo, c.hour, c.minute)),
      userId: c.user,
      projectId: c.project,
      tool: c.tool,
      prompt: c.prompt,
      verdict: top === 0 ? ("clear" as const) : bandOf(top),
      reply: conflicts.length
        ? `${conflicts.length === 1 ? "One Northwind rule" : `${conflicts.length} Northwind rules`} apply here. ${conflicts.map((m) => `Rule #${ruleById.get(m.ruleId)!.number}: ${ruleById.get(m.ruleId)!.title}.`).join(" ")}`
        : "Nothing in Northwind's rules conflicts with this.",
      questions: [] as string[],
      outcome: c.outcome,
      reason: c.reason ?? null,
      engine: "keywords" as const,
      latencyMs: 0,
    };
    return { check, matches };
  });

  await db.batch([
    db.insert(settings).values({ id: 1, orgName: "Northwind" }),
    db.insert(members).values(MEMBERS),
    db.insert(topics).values(TOPICS),
    db.insert(projects).values(PROJECTS.map(({ id, name, description }) => ({ id, name, description }))),
    db.insert(projectMembers).values(PROJECTS.flatMap((p) => p.memberIds.map((memberId) => ({ projectId: p.id, memberId })))),
    db.insert(rules).values(ruleRows.map((r) => r.rule)),
    db.insert(ruleVersions).values(ruleRows.flatMap((r) => r.versions)),
    db.insert(checks).values(checkRows.map((c) => c.check)),
    db.insert(checkMatches).values(checkRows.flatMap((c) => c.matches)),
    db.insert(apiKeys).values(
      DEMO_KEYS.map((k) => ({
        id: k.id,
        projectId: k.projectId,
        userId: k.userId,
        label: k.label,
        keyHash: hashKey(k.secret),
        keyPreview: previewKey(k.secret),
        createdAt: new Date(k.createdAt()),
        lastUsedAt: new Date(k.lastUsedAt()),
      })),
    ),
    db.insert(connections).values(DEMO_CONNECTIONS.map((c) => ({ ...c, at: new Date(c.at()) }))),
  ]);
}

/** Wipes every table, then seeds the demo data. */
export async function resetDatabase(db: Db) {
  await truncateAll(db);
  await seedDatabase(db);
}
