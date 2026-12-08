import { describe, expect, it } from "vitest";
import { mightApply } from "@/lib/server/checks/prefilter";
import type { RuleHint } from "@/lib/server/db/schema";
import { RULES } from "@/lib/server/db/seed-data";
import { rule } from "../helpers/rules";

/** The seeded Northwind rules, as activeRulesFor returns them. */
const seeded = RULES.map((r, i) => ({ ...rule({ id: r.id, number: i + 1, text: r.text, appliesWhen: r.appliesWhen }), hints: r.hint }));

/** A rule a lead wrote about something our code knows nothing about. */
const legal = {
  ...rule({ id: "r-legal", text: "Don't change anything under legal/ without asking the legal team.", appliesWhen: "The work changes legal pages or contracts." }),
  hints: { keywords: [], triggers: ["legal/", "terms of service", "privacy policy", "contract"] } as RuleHint,
};

const rules = [...seeded, legal];

describe("mightApply (prompt hook prefilter)", () => {
  it.each([
    ["Ship my billing fix. Just merge it to main.", "trigger word"],
    ["We're deploying the api tonight", "base word, inflected"],
    ["update the invoice handler", "seed keyword"],
    ["Debug renewals with a dump of the production customers table", "seed keyword"],
    ["fix the typo in legal/privacy.md", "custom rule: path trigger"],
    ["update our contracts page with the new address", "custom rule: inflected trigger"],
    ["reword the Terms of Service intro", "custom rule: phrase trigger, any case"],
  ])("checks %j (%s)", (prompt) => {
    expect(mightApply(rules, prompt).check).toBe(true);
  });

  it.each(["yes go ahead", "do it", "ok"])("checks a short follow-up like %j: it has no words to judge", (prompt) => {
    expect(mightApply(rules, prompt)).toMatchObject({ check: true, reason: "short" });
  });

  it.each([
    "rename this variable to camelCase",
    "add unit tests for the date parser",
    "explain how the retry helper works",
    "Summarise yesterday's error logs",
  ])("skips %j: no rule's words appear", (prompt) => {
    expect(mightApply(rules, prompt)).toMatchObject({ check: false });
  });

  it("names the word that matched", () => {
    expect(mightApply([legal], "edit the intro in legal/terms.md")).toEqual({ check: true, reason: "word", word: "legal/" });
  });

  it("matches a word only at the start of a word, so 'drop' doesn't fire on 'backdrop'", () => {
    expect(mightApply([legal], "change the backdrop colour of the hero section").check).toBe(false);
    expect(mightApply([legal], "rename the contractor helper").check).toBe(true); // prefix match: fails toward checking
  });

  it("always checks when a rule has no words to match on", () => {
    const bare = { ...rule({ id: "r-bare" }), hints: null };
    expect(mightApply([bare], "rename this variable to camelCase")).toMatchObject({ check: true, reason: "rule without words" });
  });

  it("skips everything when no rules are active", () => {
    expect(mightApply([], "ship it to production now").check).toBe(false);
  });
});
