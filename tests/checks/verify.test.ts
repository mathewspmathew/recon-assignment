import { describe, expect, it } from "vitest";
import type { RawJudgement } from "@/lib/server/checks/prompt";
import { decideVerdict, verifyMatches } from "@/lib/server/checks/verify";
import type { MatchedRule } from "@/lib/types";
import { rule } from "../helpers/rules";

const rules = [
  rule({ id: "r-a", number: 1, priority: 9, version: 2, text: "On Fridays, get explicit sign-off   from whoever is on call. Then merge." }),
  rule({ id: "r-b", number: 2, priority: 6 }),
  rule({ id: "r-p", number: 9, priority: 6, scope: "project", projectId: "p-billing" }),
];
const names = new Map([["p-billing", "Billing service"]]);
const raw = (over: Partial<RawJudgement> & Pick<RawJudgement, "rule_id">): RawJudgement => ({
  status: "conflict",
  why: "Because.",
  quote: "",
  question: "",
  ...over,
});

describe("verifyMatches", () => {
  it("drops rule ids not in the active set", () => {
    const out = verifyMatches([raw({ rule_id: "r-a" }), raw({ rule_id: "r-invented" })], rules, names);
    expect(out.map((m) => m.ruleId)).toEqual(["r-a"]);
  });

  it("keeps a quote found in the rule text (whitespace-insensitive), marks quoteVerified true", () => {
    const [m] = verifyMatches([raw({ rule_id: "r-a", quote: "get explicit sign-off from\nwhoever is on call" })], rules, names);
    expect(m.quoteVerified).toBe(true);
    expect(m.quote).toBe("get explicit sign-off from whoever is on call");
  });

  it("replaces an invented quote with the rule's first sentence and marks quoteVerified false", () => {
    const [m] = verifyMatches([raw({ rule_id: "r-a", quote: "Releases on Friday are always fine." })], rules, names);
    expect(m.quoteVerified).toBe(false);
    expect(m.quote).toBe("On Fridays, get explicit sign-off   from whoever is on call.");
  });

  it("takes priority and version from the rule, ignoring anything the model said", () => {
    const sneaky = { ...raw({ rule_id: "r-a" }), priority: 1, version: 99, rule_number: 42 } as RawJudgement;
    const [m] = verifyMatches([sneaky], rules, names);
    expect(m).toMatchObject({ priority: 9, ruleVersion: 2, ruleNumber: 1, ruleTitle: "Title of r-a", scope: "org", projectName: null });
  });

  it("dedupes repeated rule ids", () => {
    const out = verifyMatches([raw({ rule_id: "r-b", why: "first" }), raw({ rule_id: "r-b", why: "second" })], rules, names);
    expect(out).toHaveLength(1);
    expect(out[0].why).toBe("first");
  });

  it("sorts by priority desc, org before project on ties", () => {
    const out = verifyMatches([raw({ rule_id: "r-p" }), raw({ rule_id: "r-b" }), raw({ rule_id: "r-a" })], rules, names);
    expect(out.map((m) => m.ruleId)).toEqual(["r-a", "r-b", "r-p"]);
    expect(out[2].projectName).toBe("Billing service");
  });
});

describe("decideVerdict", () => {
  const m = (priority: number, status: MatchedRule["status"] = "conflict") => ({ priority, status }) as MatchedRule;
  it("decideVerdict: no conflicts → clear; top conflict 6 → warn; 9 → stop; 10 → block; unclear-only → clear", () => {
    expect(decideVerdict([])).toBe("clear");
    expect(decideVerdict([m(9, "ok")])).toBe("clear");
    expect(decideVerdict([m(6), m(2)])).toBe("warn");
    expect(decideVerdict([m(6), m(9)])).toBe("stop");
    expect(decideVerdict([m(10), m(9)])).toBe("block");
    expect(decideVerdict([m(2)])).toBe("tip");
    expect(decideVerdict([m(10, "unclear")])).toBe("clear");
  });
});

describe("verifyMatches with escaped quotes", () => {
  it("accepts a quote the model copied in its escaped form", () => {
    const r = rule({ id: "r-amp", text: "Payments & invoices need <two> reviewers." });
    const [m] = verifyMatches([{ rule_id: "r-amp", status: "conflict", why: "w", quote: "Payments &amp; invoices need &lt;two&gt; reviewers", question: "" }], [r], new Map());
    expect(m.quoteVerified).toBe(true);
    expect(m.quote).toBe("Payments & invoices need <two> reviewers");
  });
});
