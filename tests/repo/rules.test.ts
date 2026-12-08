import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/server/db/client";
import { activeRulesFor, createRule, getRule, listRules, updateRule } from "@/lib/server/repo/rules";
import { createTestDb } from "../helpers/db";

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

describe("rules repo", () => {
  it("lists 8 org rules sorted by priority desc", async () => {
    const rules = await listRules(db, { scope: "org" });
    expect(rules).toHaveLength(8);
    expect(rules[0].id).toBe("r-prod-data");
    expect(rules[0].priority).toBe(10);
    expect(rules.map((r) => r.priority)).toEqual([...rules.map((r) => r.priority)].sort((a, b) => b - a));
    expect(rules.find((r) => r.id === "r-friday")!.versions).toHaveLength(2);
  });

  it("updateRule with new text adds version 2 and keeps v1", async () => {
    const before = (await getRule(db, "r-secrets"))!.rule;
    expect(before.version).toBe(1);
    const after = await updateRule(db, "r-secrets", { text: "Keys live in the vault. Never in code.", editedBy: "Arjun Rao", note: "Shorter." });
    expect(after!.version).toBe(2);
    expect(after!.text).toBe("Keys live in the vault. Never in code.");
    expect(after!.versions.map((v) => v.version)).toEqual([1, 2]);
    expect(after!.versions[0].text).toBe(before.text);
    expect(after!.versions[1].note).toBe("Shorter.");
  });

  it("toggling active does not add a version", async () => {
    const after = await updateRule(db, "r-secrets", { active: false });
    expect(after!.active).toBe(false);
    expect(after!.version).toBe(1);
    expect(after!.versions).toHaveLength(1);
    const active = await activeRulesFor(db, "p-billing");
    expect(active.some((r) => r.id === "r-secrets")).toBe(false);
  });

  it("activeRulesFor returns org rules plus only this project's rules", async () => {
    const ids = (await activeRulesFor(db, "p-billing")).map((r) => r.id);
    expect(ids).toContain("r-friday");
    expect(ids).toContain("r-second-reviewer");
    expect(ids).not.toContain("r-flags");
  });

  it("toggling active marks the rule as updated, so a reused check can't miss it", async () => {
    const before = (await getRule(db, "r-secrets"))!.rule.updatedAt;
    const after = await updateRule(db, "r-secrets", { active: false });
    expect(Date.parse(after!.updatedAt)).toBeGreaterThan(Date.parse(before));
  });

  it("stores a lead's trigger words, and edits them without adding a version", async () => {
    const created = await createRule(db, {
      scope: "org",
      projectId: null,
      topicId: "t-security",
      title: "Ask legal before changing legal pages",
      text: "Don't change anything under legal/ without asking the legal team.",
      appliesWhen: "The work changes legal pages or contracts.",
      priority: 6,
      source: "ai",
      createdBy: "Arjun Rao",
      triggers: [" Legal/ ", "contract", "contract"],
    });
    expect(created.triggers).toEqual(["legal/", "contract"]);
    const edited = await updateRule(db, created.id, { triggers: ["legal/", "terms of service"] });
    expect(edited!.triggers).toEqual(["legal/", "terms of service"]);
    expect(edited!.version).toBe(1);
    const active = (await activeRulesFor(db, "p-billing")).find((r) => r.id === created.id)!;
    expect(active.hints?.triggers).toEqual(["legal/", "terms of service"]);
    expect(active.hints?.keywords.length).toBeGreaterThan(0);
  });

  it("a rule saved without trigger words shows its derived keywords as the starting list", async () => {
    const rule = (await getRule(db, "r-friday"))!.rule;
    expect(rule.triggers).toEqual(["ship", "merge", "deploy", "release", "push to main", "go live", "main"]);
  });

  it("editing a rule's text adds the new text's keywords and keeps the old ones", async () => {
    await updateRule(db, "r-friday", { text: "Releases on any weekday need sign-off from the incident commander before deployment.", appliesWhen: "Someone is about to deploy or release.", editedBy: "Arjun Rao" });
    const hints = (await activeRulesFor(db, "p-billing")).find((r) => r.id === "r-friday")!.hints!;
    expect(hints.keywords).toEqual(expect.arrayContaining(["ship", "merge", "incident", "commander"]));
    expect(hints.friday).toBe(false); // the new wording no longer says Friday
    expect(hints.comply).toContain("signed off"); // hand-written lists are kept
  });
});
