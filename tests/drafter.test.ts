import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/lib/server/db/client";
import { draftRule } from "@/lib/server/drafter";
import { LlmError, type Llm } from "@/lib/server/llm";
import { createTestDb } from "./helpers/db";

const input = { raw: "no friday releases unless oncall says ok", topicId: "t-releases", scope: "org" as const, projectId: null };

const fake = (draft: Record<string, unknown>, seen?: { system?: string; user?: string; name?: string }): Llm =>
  (async (req: { name: string; system: string; user: string }) => {
    if (seen) Object.assign(seen, { system: req.system, user: req.user, name: req.name });
    return {
      title: "Get on-call sign-off before Friday releases",
      text: "On Fridays, don't release until the on-call engineer has signed off.",
      appliesWhen: "Someone is about to merge, deploy or release, and it is Friday.",
      suggestedPriority: 8,
      warnings: [],
      ...draft,
    };
  }) as Llm;

let db: Db;
beforeEach(async () => {
  db = await createTestDb();
});

describe("draftRule", () => {
  it("uses the model's title, text and condition", async () => {
    const seen: { system?: string; user?: string; name?: string } = {};
    const d = await draftRule({ ...input, raw: "deploys need a rollback note" }, { llm: fake({ title: "Write a rollback note", text: "Every deploy has a rollback note.", appliesWhen: "Someone is about to deploy." }, seen), db });
    expect(d).toMatchObject({ title: "Write a rollback note", text: "Every deploy has a rollback note.", appliesWhen: "Someone is about to deploy.", suggestedPriority: 8 });
    expect(seen.name).toBe("recon_rule_draft");
    expect(seen.user).toContain("deploys need a rollback note");
    expect(seen.system).toContain("Releases");
  });

  it("clamps suggestedPriority 14 to 10", async () => {
    const d = await draftRule(input, { llm: fake({ suggestedPriority: 14 }), db });
    expect(d.suggestedPriority).toBe(10);
    expect((await draftRule(input, { llm: fake({ suggestedPriority: -3 }), db })).suggestedPriority).toBe(1);
  });

  it("adds an overlap warning when the title shares 2+ words with an existing rule", async () => {
    const d = await draftRule(input, { llm: fake({ title: "Friday releases need sign-off", warnings: ["Say who is on call.", "Model warning two.", "Model warning three."] }), db });
    expect(d.warnings).toHaveLength(3);
    expect(d.warnings[0]).toMatch(/Overlaps with rule #1, "Friday releases need on-call sign-off"/);
  });

  it("replaces a condition that is a topic, not a situation", async () => {
    const d = await draftRule(input, { llm: fake({ appliesWhen: "Releases." }), db });
    expect(d.appliesWhen).toMatch(/^(Someone is|The work)/);
  });

  it("returns the model's trigger words, cleaned: lower case, trimmed, no repeats, at most 20", async () => {
    const many = Array.from({ length: 30 }, (_, i) => `word${i}`);
    const d = await draftRule(input, { llm: fake({ triggers: ["  Deploy ", "deploy", "Go Live", "", "x".repeat(60), ...many] }), db });
    expect(d.triggers.slice(0, 2)).toEqual(["deploy", "go live"]);
    expect(d.triggers).not.toContain("");
    expect(d.triggers.every((t) => t.length <= 40)).toBe(true);
    expect(d.triggers).toHaveLength(20);
  });

  it("falls back to the heuristic when llm throws", async () => {
    const d = await draftRule(input, {
      llm: (async () => {
        throw new LlmError("down");
      }) as Llm,
      db,
    });
    expect(d.text).toBe("No friday releases unless on-call says ok.");
    expect(d.appliesWhen).toBe("Someone is about to merge to main, deploy or release, and it is Friday.");
    expect(d.suggestedPriority).toBe(9);
    expect(d.triggers).toEqual(expect.arrayContaining(["friday", "releases"]));
  });
});
