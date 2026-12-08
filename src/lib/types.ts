export type Scope = "org" | "project";
export type Role = "lead" | "engineer";
export type RuleSource = "ai" | "as-written";
export type Band = "tip" | "warn" | "stop" | "block";
export type MatchStatus = "ok" | "conflict" | "unclear";
export type Verdict = "clear" | Band;
export type Outcome = "pending" | "complied" | "overridden";
export type Tool = "Claude Code" | "Cursor" | "Codex" | "Playground";

export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
  title: string;
  onCall: boolean;
}

export interface Topic {
  id: string;
  name: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  memberIds: string[];
}

export interface RuleVersion {
  version: number;
  title: string;
  text: string;
  appliesWhen: string;
  priority: number;
  source: RuleSource;
  editedBy: string;
  editedAt: string;
  note: string;
}

export interface Rule {
  id: string;
  number: number;
  scope: Scope;
  projectId: string | null;
  topicId: string;
  title: string;
  text: string;
  appliesWhen: string;
  priority: number;
  active: boolean;
  source: RuleSource;
  version: number;
  versions: RuleVersion[];
  createdBy: string;
  updatedAt: string;
  /** Words that make Recon check a prompt against this rule (the lead's list, or the derived keywords). */
  triggers?: string[];
}

/** A rule plus the counts the lists need. */
export interface RuleWithStats extends Rule {
  violationCount: number;
  projectName: string | null;
  topicName: string;
}

export interface MatchedRule {
  ruleId: string;
  ruleNumber: number;
  ruleTitle: string;
  ruleVersion: number;
  scope: Scope;
  projectName: string | null;
  priority: number;
  status: MatchStatus;
  why: string;
  quote: string;
}

export interface Check {
  id: string;
  createdAt: string;
  userId: string;
  userName: string;
  projectId: string;
  projectName: string;
  tool: Tool;
  prompt: string;
  matches: MatchedRule[];
  verdict: Verdict;
  reply: string;
  questions: string[];
  outcome: Outcome;
  reason: string | null;
  /** Set when Recon returned an earlier check for the same request instead of checking again. */
  reused?: boolean;
}

/** One row of the violations log: a check that conflicted with one rule. */
export interface ViolationRow {
  id: string;
  checkId: string;
  createdAt: string;
  userName: string;
  projectName: string;
  tool: Tool;
  prompt: string;
  ruleId: string;
  ruleNumber: number;
  ruleTitle: string;
  ruleVersion: number;
  scope: Scope;
  priority: number;
  outcome: Outcome;
  reason: string | null;
}

export interface ApiKey {
  id: string;
  projectId: string;
  userId: string;
  label: string;
  key: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface Connection {
  id: string;
  keyId: string;
  tool: Tool;
  method: string;
  at: string;
}

export interface RuleDraft {
  title: string;
  text: string;
  appliesWhen: string;
  suggestedPriority: number;
  warnings: string[];
  /** Words a prompt might contain when the rule applies. */
  triggers: string[];
}

export interface Stats {
  activeRules: number;
  checksThisWeek: number;
  violationsThisWeek: number;
  overridesThisWeek: number;
  checksByDay: number[];
  violationsByDay: number[];
  dayLabels: string[];
  mostBroken: { ruleId: string; ruleNumber: number; title: string; scope: Scope; priority: number; count: number }[];
}

export interface Settings {
  orgName: string;
  model: string;
  bands: { tipMax: number; warnMax: number };
}

/** What the rule editor sends to create a rule. */
export type SaveRuleInput = {
  scope: Scope;
  projectId: string | null;
  topicId: string;
  title: string;
  text: string;
  appliesWhen: string;
  priority: number;
  source: RuleSource;
  createdBy: string;
  triggers?: string[];
};

/** A project card: the project plus its counts. */
export type ProjectSummary = Project & { ruleCount: number; violationsThisWeek: number };

/** Filters for the violations log. `user` is a member id. */
export type ViolationQuery = { scope?: Scope | ""; projectId?: string; user?: string; outcome?: Outcome | ""; minPriority?: number; ruleId?: string };

/** Input to a check, from the Playground, MCP or hooks. */
export interface RunCheckInput {
  userId: string;
  projectId: string;
  prompt: string;
  tool: Tool;
  /** 0 = Sunday … 5 = Friday. Defaults to today. */
  weekday?: number;
  /** Allow returning a recent identical check. Default true; the action hook and the Playground never reuse. */
  reuse?: boolean;
}
