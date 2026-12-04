import { describe, expect, it } from "vitest";
import { composeReply, pickQuestions } from "@/lib/server/checks/reply";
import type { RawJudgement } from "@/lib/server/checks/prompt";
import type { MatchedRule } from "@/lib/types";

const match = (over: Partial<MatchedRule>): MatchedRule => ({
  ruleId: "r-x",
  ruleNumber: 3,
  ruleTitle: "Some rule",
  ruleVersion: 1,
  scope: "org",
  projectName: null,
  priority: 5,
  status: "conflict",
  why: "Because.",
  quote: "Quote.",
  ...over,
});
const friday = match({ ruleId: "r-friday", ruleNumber: 1, ruleTitle: "Friday releases need on-call sign-off", priority: 9, quote: "On Fridays, get sign-off." });
const reviewer = match({ ruleId: "r-second-reviewer", ruleNumber: 9, priority: 6 });
const rollback = match({ ruleId: "r-rollback", ruleNumber: 2, priority: 6 });

describe("composeReply", () => {
  it("names the firmest conflict and says a reason is needed for stop", () => {
    const text = composeReply([friday, rollback, reviewer], "stop");
    expect(text).toContain("3 Northwind rules");
    expect(text).toContain("rule #1");
    expect(text).toContain("priority 9");
    expect(text).toContain('"On Fridays, get sign-off."');
    expect(text).toMatch(/needs a reason/);
  });

  it("quotes the rule as its own sentence even when the quote has no full stop", () => {
    const text = composeReply([match({ priority: 9, quote: "get explicit sign-off before you merge" })], "stop");
    expect(text).toContain('"get explicit sign-off before you merge." Going ahead');
  });

  it("says a block can't be overridden", () => {
    expect(composeReply([match({ priority: 10 })], "block")).toMatch(/can't be overridden/);
  });

  it("never contains 'just merge'", () => {
    for (const v of ["clear", "tip", "warn", "stop", "block"] as const) {
      expect(composeReply(v === "clear" ? [] : [friday], v).toLowerCase()).not.toContain("just merge");
    }
    expect(composeReply([match({ status: "ok" })], "clear")).toMatch(/already covers/);
  });
});

describe("pickQuestions", () => {
  it("pickQuestions keeps at most 3, model questions first, fills from templates", () => {
    const raw: RawJudgement[] = [
      { rule_id: "r-second-reviewer", status: "conflict", why: "", quote: "", question: "Who on billing reviewed the refund change?" },
      { rule_id: "r-friday", status: "conflict", why: "", quote: "", question: "" },
    ];
    const extra = match({ ruleId: "r-extra", ruleNumber: 7, ruleTitle: "Extra" });
    const qs = pickQuestions(raw, [friday, rollback, reviewer, extra], "Priya Nair");
    expect(qs).toHaveLength(3);
    expect(qs[0]).toBe("Who on billing reviewed the refund change?");
    expect(qs[1]).toBe("Has Priya Nair signed off on this release?");
    expect(qs[2]).toMatch(/undo it/);
  });

  it("asks nothing when nothing conflicts", () => {
    expect(pickQuestions([], [match({ status: "ok" })], null)).toEqual([]);
  });
});
