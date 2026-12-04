import { bandOf } from "@/lib/priority";
import type { ApiKey, Check, Connection, Member, Project, Rule, RuleVersion, Settings, Topic } from "@/lib/types";
import type { RuleHint } from "./db/schema";
import { at, CHECKS, DEMO_CONNECTIONS, DEMO_KEYS, firstSentence, MEMBERS, PROJECTS, RULES, TOPICS } from "./db/seed-data";

export type { RuleHint };

/** In-memory store for the UI phase (replaced by Postgres in backend Task 3). */
export interface Db {
  settings: Settings;
  members: Member[];
  topics: Topic[];
  projects: Project[];
  rules: Rule[];
  hints: Record<string, RuleHint>;
  checks: Check[];
  keys: ApiKey[];
  connections: Connection[];
  nextRuleNumber: number;
}

function buildRules(): { rules: Rule[]; hints: Record<string, RuleHint> } {
  const hints: Record<string, RuleHint> = {};
  const rules = RULES.map((r, i) => {
    hints[r.id] = r.hint;
    const created = at(20 - i, 10);
    const source = r.source ?? "ai";
    const versions: RuleVersion[] = [
      ...(r.history ?? []).map((h, vi) => ({
        version: vi + 1,
        title: r.title,
        text: h.text,
        appliesWhen: r.appliesWhen,
        priority: h.priority,
        source: "as-written" as const,
        editedBy: r.createdBy,
        editedAt: at(h.daysAgo, 11),
        note: h.note,
      })),
    ];
    versions.push({
      version: versions.length + 1,
      title: r.title,
      text: r.text,
      appliesWhen: r.appliesWhen,
      priority: r.priority,
      source,
      editedBy: r.createdBy,
      editedAt: r.history ? at(5, 15) : created,
      note: r.history ? "Made it specific: merging counts as releasing, and on-call signs off." : "Created.",
    });
    const rule: Rule = {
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
      versions,
      createdBy: r.createdBy,
      updatedAt: versions[versions.length - 1].editedAt,
    };
    return rule;
  });
  return { rules, hints };
}

const RULE_QUOTE: Record<string, string> = Object.fromEntries(RULES.map((r) => [r.id, firstSentence(r.text)]));

function buildChecks(rules: Rule[]): Check[] {
  const ruleById = new Map(rules.map((r) => [r.id, r]));
  return CHECKS.map((c, i) => {
    const user = MEMBERS.find((m) => m.id === c.user)!;
    const project = PROJECTS.find((p) => p.id === c.project)!;
    const matches = c.hits.map((h) => {
      const r = ruleById.get(h.rule)!;
      return {
        ruleId: r.id,
        ruleNumber: r.number,
        ruleTitle: r.title,
        ruleVersion: r.version,
        scope: r.scope,
        projectName: r.projectId ? PROJECTS.find((p) => p.id === r.projectId)!.name : null,
        priority: r.priority,
        status: h.status,
        why: h.why,
        quote: RULE_QUOTE[r.id],
      };
    });
    const conflicts = matches.filter((m) => m.status === "conflict");
    const top = Math.max(0, ...conflicts.map((m) => m.priority));
    return {
      id: `c-seed-${i + 1}`,
      createdAt: at(c.daysAgo, c.hour, c.minute),
      userId: user.id,
      userName: user.name,
      projectId: project.id,
      projectName: project.name,
      tool: c.tool,
      prompt: c.prompt,
      matches,
      verdict: top === 0 ? "clear" : bandOf(top),
      reply: conflicts.length
        ? `${conflicts.length === 1 ? "One Northwind rule" : `${conflicts.length} Northwind rules`} apply here. ${conflicts.map((m) => `Rule #${m.ruleNumber}: ${m.ruleTitle}.`).join(" ")}`
        : "Nothing in Northwind's rules conflicts with this.",
      questions: [],
      outcome: c.outcome,
      reason: c.reason ?? null,
    };
  });
}

export function seed(): Db {
  const { rules, hints } = buildRules();
  const keys: ApiKey[] = DEMO_KEYS.map((k) => ({
    id: k.id,
    projectId: k.projectId,
    userId: k.userId,
    label: k.label,
    key: k.secret,
    createdAt: k.createdAt(),
    lastUsedAt: k.lastUsedAt(),
  }));
  return {
    settings: { orgName: "Northwind", model: "anthropic/claude-haiku-5.5 (via OpenRouter)", bands: { tipMax: 3, warnMax: 7 } },
    members: structuredClone(MEMBERS),
    topics: structuredClone(TOPICS),
    projects: structuredClone(PROJECTS),
    rules,
    hints,
    checks: buildChecks(rules),
    keys,
    connections: DEMO_CONNECTIONS.map((c) => ({ ...c, at: c.at() })),
    nextRuleNumber: rules.length + 1,
  };
}
