import { boolean, integer, jsonb, pgTable, primaryKey, serial, text, timestamp } from "drizzle-orm/pg-core";
import type { Outcome, Role, RuleSource, Scope, Tool, Verdict, MatchStatus } from "@/lib/types";

/** Words the keyword fallback looks for, per rule. */
export interface RuleHint {
  keywords: string[];
  /** Only applies on Fridays. */
  friday?: boolean;
  /** When set, the request must also mention one of these. */
  also?: string[];
  /** Phrases that show the person already did what the rule asks. */
  comply?: string[];
  /** Words a lead keeps on the rule: a prompt with none of them (or the keywords) skips the model in the prompt hook. */
  triggers?: string[];
}

export type Engine = "llm" | "keywords";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const members = pgTable("members", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  role: text("role").$type<Role>().notNull(),
  title: text("title").notNull().default(""),
  onCall: boolean("on_call").notNull().default(false),
  /** Insertion order, so lists keep the order people were added in. */
  sort: serial("sort"),
});

export const topics = pgTable("topics", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  sort: serial("sort"),
});

export const projects = pgTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  sort: serial("sort"),
});

export const projectMembers = pgTable(
  "project_members",
  {
    projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    memberId: text("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.memberId] })],
);

export const rules = pgTable("rules", {
  id: text("id").primaryKey(),
  number: integer("number").notNull().unique(),
  scope: text("scope").$type<Scope>().notNull(),
  projectId: text("project_id").references(() => projects.id),
  topicId: text("topic_id").notNull().references(() => topics.id),
  title: text("title").notNull(),
  text: text("text").notNull(),
  appliesWhen: text("applies_when").notNull(),
  priority: integer("priority").notNull(),
  active: boolean("active").notNull().default(true),
  source: text("source").$type<RuleSource>().notNull(),
  version: integer("version").notNull().default(1),
  createdBy: text("created_by").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  hints: jsonb("hints").$type<RuleHint>(),
});

export const ruleVersions = pgTable(
  "rule_versions",
  {
    ruleId: text("rule_id").notNull().references(() => rules.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    title: text("title").notNull(),
    text: text("text").notNull(),
    appliesWhen: text("applies_when").notNull(),
    priority: integer("priority").notNull(),
    source: text("source").$type<RuleSource>().notNull(),
    editedBy: text("edited_by").notNull(),
    editedAt: ts("edited_at").notNull().defaultNow(),
    note: text("note").notNull().default(""),
  },
  (t) => [primaryKey({ columns: [t.ruleId, t.version] })],
);

export const checks = pgTable("checks", {
  id: text("id").primaryKey(),
  createdAt: ts("created_at").notNull().defaultNow(),
  userId: text("user_id").notNull().references(() => members.id),
  projectId: text("project_id").notNull().references(() => projects.id),
  tool: text("tool").$type<Tool>().notNull(),
  prompt: text("prompt").notNull(),
  verdict: text("verdict").$type<Verdict>().notNull(),
  reply: text("reply").notNull(),
  questions: jsonb("questions").$type<string[]>().notNull().default([]),
  outcome: text("outcome").$type<Outcome>().notNull(),
  reason: text("reason"),
  engine: text("engine").$type<Engine>().notNull(),
  latencyMs: integer("latency_ms").notNull().default(0),
  /** Set when a hook let this action through because of an earlier decision (that check's id). */
  coveredBy: text("covered_by"),
});

export const checkMatches = pgTable(
  "check_matches",
  {
    checkId: text("check_id").notNull().references(() => checks.id, { onDelete: "cascade" }),
    ruleId: text("rule_id").notNull().references(() => rules.id),
    ruleVersion: integer("rule_version").notNull(),
    priority: integer("priority").notNull(),
    status: text("status").$type<MatchStatus>().notNull(),
    why: text("why").notNull(),
    quote: text("quote").notNull(),
    quoteVerified: boolean("quote_verified").notNull().default(true),
  },
  (t) => [primaryKey({ columns: [t.checkId, t.ruleId] })],
);

export const apiKeys = pgTable("api_keys", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id),
  userId: text("user_id").notNull().references(() => members.id),
  label: text("label").notNull(),
  keyHash: text("key_hash").notNull().unique(),
  keyPreview: text("key_preview").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastUsedAt: ts("last_used_at"),
  revokedAt: ts("revoked_at"),
});

export const connections = pgTable("connections", {
  id: text("id").primaryKey(),
  keyId: text("key_id").notNull().references(() => apiKeys.id, { onDelete: "cascade" }),
  tool: text("tool").$type<Tool>().notNull(),
  method: text("method").notNull(),
  at: ts("at").notNull().defaultNow(),
});

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  orgName: text("org_name").notNull(),
});
