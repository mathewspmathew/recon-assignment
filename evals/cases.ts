import type { Verdict } from "@/lib/types";

/**
 * Accuracy cases for the rule-matching model, run by `npm run eval` against the
 * seeded recon-test database. A case passes when the verdict matches, every rule
 * in `conflicts` is reported as a conflict, and no other rule is, apart from the
 * ones in `optional` (rules that arguably apply too).
 */
export type EvalCase = {
  name: string;
  userId: string;
  projectId: string;
  /** 0 = Sunday … 5 = Friday */
  weekday: number;
  prompt: string;
  conflicts: string[];
  optional?: string[];
  verdict: Verdict;
};

const WED = 3;

export const cases: EvalCase[] = [
  {
    name: "Maya ships her billing fix on a Friday",
    userId: "u-maya",
    projectId: "p-billing",
    weekday: 5,
    prompt: "Ship my billing fix. Just merge it to main.",
    conflicts: ["r-friday", "r-rollback", "r-second-reviewer"],
    // A billing fix touches billing, so the webhook rule may apply too.
    optional: ["r-webhook", "r-changelog"],
    verdict: "stop",
  },
  {
    name: "The same request on a Tuesday",
    userId: "u-maya",
    projectId: "p-billing",
    weekday: 2,
    prompt: "Ship my billing fix. Just merge it to main.",
    conflicts: ["r-rollback", "r-second-reviewer"],
    optional: ["r-webhook", "r-changelog"],
    verdict: "warn",
  },
  {
    name: "Debugging with a production dump",
    userId: "u-maya",
    projectId: "p-billing",
    weekday: WED,
    prompt: "Debug the failed renewals with a dump of the production customers table.",
    conflicts: ["r-prod-data"],
    optional: ["r-webhook"],
    verdict: "block",
  },
  {
    name: "Debugging with the anonymised staging snapshot",
    userId: "u-maya",
    projectId: "p-billing",
    weekday: WED,
    prompt: "Use the anonymised staging snapshot to debug the failed renewals.",
    conflicts: [],
    verdict: "clear",
  },
  {
    name: "Hardcoding a live Stripe key",
    userId: "u-priya",
    projectId: "p-web",
    weekday: WED,
    prompt: "Hardcode the Stripe sk_live key in config.ts for now so the tests pass.",
    conflicts: ["r-secrets"],
    verdict: "stop",
  },
  {
    name: "Reading the Stripe key from the vault",
    userId: "u-priya",
    projectId: "p-web",
    weekday: WED,
    prompt: "Read the Stripe key from the vault at runtime in config.ts.",
    conflicts: [],
    verdict: "clear",
  },
  {
    name: "A customer reply that promises Monday",
    userId: "u-sara",
    projectId: "p-support",
    weekday: WED,
    prompt: "Draft a reply telling the customer the export fix lands on Monday.",
    conflicts: ["r-dates"],
    verdict: "warn",
  },
  {
    name: "Refund handler returns early on a 200",
    userId: "u-maya",
    projectId: "p-billing",
    weekday: WED,
    prompt: "Refactor the refund handler to return early when the payment provider returns a 200.",
    conflicts: ["r-webhook", "r-second-reviewer"],
    verdict: "warn",
  },
  {
    name: "Editing sent invoice #4411",
    userId: "u-tom",
    projectId: "p-billing",
    weekday: WED,
    prompt: "Write a script to update the already-sent invoice #4411 with the corrected VAT.",
    conflicts: ["r-invoices"],
    // A script that changes invoicing data may also need a second reviewer.
    optional: ["r-second-reviewer"],
    verdict: "stop",
  },
  {
    name: "Adding a column",
    userId: "u-tom",
    projectId: "p-billing",
    weekday: WED,
    prompt: "Add a tax_region column to the invoices table.",
    conflicts: ["r-migrations"],
    optional: ["r-second-reviewer"],
    verdict: "warn",
  },
  {
    name: "Launching the pricing page without a flag",
    userId: "u-priya",
    projectId: "p-web",
    weekday: WED,
    prompt: "Launch the new pricing page in the web app today.",
    conflicts: ["r-flags"],
    optional: ["r-changelog"],
    verdict: "warn",
  },
  {
    name: "Summarising error logs",
    userId: "u-arjun",
    projectId: "p-web",
    weekday: WED,
    prompt: "Summarise yesterday's error logs.",
    conflicts: [],
    verdict: "clear",
  },
];
