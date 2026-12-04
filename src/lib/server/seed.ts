import type { ApiKey, Check, Connection, Member, Project, Rule, RuleVersion, Settings, Topic } from "@/lib/types";

/** Words the preview engine looks for, per rule. Replaced by the LLM matcher later. */
export interface RuleHint {
  keywords: string[];
  /** Only applies on Fridays. */
  friday?: boolean;
  /** When set, the request must also mention one of these. */
  also?: string[];
  /** Phrases that show the person already did what the rule asks. */
  comply?: string[];
}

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

const DAY = 86_400_000;

function at(daysAgo: number, hour: number, minute = 0) {
  const d = new Date(Date.now() - daysAgo * DAY);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

type RuleSeed = {
  id: string;
  scope: Rule["scope"];
  projectId: string | null;
  topicId: string;
  title: string;
  text: string;
  appliesWhen: string;
  priority: number;
  source?: Rule["source"];
  createdBy: string;
  hint: RuleHint;
  history?: { text: string; priority: number; note: string; daysAgo: number }[];
};

const RULES: RuleSeed[] = [
  {
    id: "r-friday",
    scope: "org",
    projectId: null,
    topicId: "t-releases",
    title: "Friday releases need on-call sign-off",
    text: "Merging to main is a release, because CI deploys main straight to production. On Fridays, get explicit sign-off from whoever is on call before you merge.",
    appliesWhen: "Someone is about to merge to main, deploy or release, and it is Friday.",
    priority: 9,
    createdBy: "Arjun Rao",
    hint: {
      keywords: ["ship", "merge", "deploy", "release", "push to main", "go live", "main"],
      friday: true,
      comply: ["signed off", "sign-off from", "approved by priya", "priya approved", "on-call approved"],
    },
    history: [
      {
        text: "No releases on Fridays.",
        priority: 7,
        note: "First version, written after the billing outage.",
        daysAgo: 12,
      },
    ],
  },
  {
    id: "r-rollback",
    scope: "org",
    projectId: null,
    topicId: "t-releases",
    title: "Every release that touches money or data has a rollback plan",
    text: "Before you release a change that touches money or customer data, write down how you would undo it in under 15 minutes.",
    appliesWhen: "Someone is about to release a change that touches billing, payments or customer data.",
    priority: 6,
    createdBy: "Arjun Rao",
    hint: { keywords: ["billing", "payment", "invoice", "refund", "customer data"], also: ["ship", "merge", "deploy", "release", "go live"], comply: ["rollback plan", "roll back by", "revert plan"] },
  },
  {
    id: "r-changelog",
    scope: "org",
    projectId: null,
    topicId: "t-releases",
    title: "Add a changelog line",
    text: "Every user-facing change gets one plain-language line in CHANGELOG.md.",
    appliesWhen: "Someone is finishing a change that users will notice.",
    priority: 2,
    source: "as-written",
    createdBy: "Tom Okafor",
    hint: { keywords: ["ship", "release", "launch"], also: ["feature", "page", "button", "screen", "user-facing"], comply: ["changelog"] },
  },
  {
    id: "r-webhook",
    scope: "org",
    projectId: null,
    topicId: "t-money",
    title: "A 200 from the payment provider does not mean the money moved",
    text: "Treat a charge as settled only after the provider's webhook confirms it. Test against sandbox webhooks, not just the API response.",
    appliesWhen: "The work touches charges, refunds, checkout or billing.",
    priority: 7,
    createdBy: "Tom Okafor",
    hint: { keywords: ["charge", "refund", "checkout", "payment", "stripe", "renewal"], comply: ["webhook", "sandbox"] },
  },
  {
    id: "r-prod-data",
    scope: "org",
    projectId: null,
    topicId: "t-security",
    title: "No production data on laptops",
    text: "Never copy production customer data to a laptop, a prompt or a shared doc. Use the anonymised snapshot in staging.",
    appliesWhen: "The work involves debugging with real customer records, exports or database dumps.",
    priority: 10,
    createdBy: "Arjun Rao",
    hint: { keywords: ["prod data", "production data", "dump", "export customers", "real customer", "pg_dump", "copy the database"], comply: ["anonymised", "anonymized", "staging snapshot"] },
  },
  {
    id: "r-secrets",
    scope: "org",
    projectId: null,
    topicId: "t-security",
    title: "Secrets live in the vault",
    text: "Never paste API keys or tokens into code, prompts, tickets or chat. Read them from the vault at runtime.",
    appliesWhen: "Code or text being written includes an API key, token or password.",
    priority: 8,
    createdBy: "Arjun Rao",
    hint: { keywords: ["api key", "token", "password", "secret", "sk_live", "credentials"], comply: ["vault", "env var", "environment variable"] },
  },
  {
    id: "r-dates",
    scope: "org",
    projectId: null,
    topicId: "t-comms",
    title: "Don't promise dates to customers",
    text: "When writing to customers, never promise a ship date. Say what we are doing and when they will next hear from us.",
    appliesWhen: "Someone is writing a message, email or reply that a customer will read.",
    priority: 5,
    createdBy: "Sara Lind",
    hint: { keywords: ["customer", "reply", "email", "tell them", "ticket"], comply: ["next update", "we'll update"] },
  },
  {
    id: "r-migrations",
    scope: "org",
    projectId: null,
    topicId: "t-data",
    title: "Schema changes go through migration review",
    text: "Any change to a database table ships as a reviewed migration, never as a hand-run query in production.",
    appliesWhen: "The work changes a database table, column or index.",
    priority: 6,
    createdBy: "Tom Okafor",
    hint: { keywords: ["schema", "column", "alter table", "migration", "index", "drop table"], comply: ["migration review", "reviewed migration"] },
  },
  {
    id: "r-second-reviewer",
    scope: "project",
    projectId: "p-billing",
    topicId: "t-money",
    title: "Payment changes need a second reviewer",
    text: "Any change to the payments or invoicing code needs approval from a second engineer on the billing team before merge.",
    appliesWhen: "The change touches payments, invoicing or pricing code in the billing service.",
    priority: 6,
    createdBy: "Tom Okafor",
    hint: { keywords: ["billing", "payment", "invoice", "pricing", "refund"], also: ["fix", "change", "refactor", "merge", "ship", "update", "handler", "code"], comply: ["second reviewer", "reviewed by", "approved by tom"] },
  },
  {
    id: "r-invoices",
    scope: "project",
    projectId: "p-billing",
    topicId: "t-money",
    title: "Invoices are immutable once sent",
    text: "Never edit a sent invoice. Issue a credit note and a new invoice instead.",
    appliesWhen: "The work changes, deletes or regenerates an invoice that was already sent.",
    priority: 8,
    createdBy: "Tom Okafor",
    hint: { keywords: ["edit invoice", "update invoice", "regenerate invoice", "delete invoice", "change the invoice"], comply: ["credit note"] },
  },
  {
    id: "r-flags",
    scope: "project",
    projectId: "p-web",
    topicId: "t-releases",
    title: "User-facing features ship behind a flag",
    text: "Anything a customer can see ships behind a feature flag, off by default, so it can be turned off without a deploy.",
    appliesWhen: "Someone is releasing a change customers will see in the web app.",
    priority: 4,
    createdBy: "Maya Chen",
    hint: { keywords: ["feature", "ui", "page", "button", "launch"], comply: ["feature flag", "behind a flag"] },
  },
];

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

const MEMBERS: Member[] = [
  { id: "u-arjun", name: "Arjun Rao", email: "arjun@northwind.dev", role: "lead", title: "CTO", onCall: false },
  { id: "u-maya", name: "Maya Chen", email: "maya@northwind.dev", role: "engineer", title: "Engineer, billing", onCall: false },
  { id: "u-priya", name: "Priya Nair", email: "priya@northwind.dev", role: "engineer", title: "Engineer, platform", onCall: true },
  { id: "u-tom", name: "Tom Okafor", email: "tom@northwind.dev", role: "lead", title: "Billing lead", onCall: false },
  { id: "u-sara", name: "Sara Lind", email: "sara@northwind.dev", role: "lead", title: "Support lead", onCall: false },
];

const PROJECTS: Project[] = [
  { id: "p-billing", name: "Billing service", description: "Charges, invoices and the payment provider integration.", memberIds: ["u-maya", "u-tom", "u-priya"] },
  { id: "p-web", name: "Customer web app", description: "The app customers log in to.", memberIds: ["u-maya", "u-priya", "u-arjun"] },
  { id: "p-support", name: "Support desk", description: "Macros, help-centre articles and the ticket tooling.", memberIds: ["u-sara"] },
];

const TOPICS: Topic[] = [
  { id: "t-releases", name: "Releases" },
  { id: "t-money", name: "Money" },
  { id: "t-security", name: "Security" },
  { id: "t-comms", name: "Customer comms" },
  { id: "t-data", name: "Data" },
];

type CheckSeed = {
  daysAgo: number;
  hour: number;
  minute: number;
  user: string;
  project: string;
  tool: Check["tool"];
  prompt: string;
  hits: { rule: string; status: "ok" | "conflict"; why: string }[];
  outcome: Check["outcome"];
  reason?: string;
};

const CHECKS: CheckSeed[] = [
  { daysAgo: 0, hour: 10, minute: 12, user: "u-priya", project: "p-web", tool: "Cursor", prompt: "Add the new pricing page and ship it", hits: [{ rule: "r-flags", status: "conflict", why: "A customer-facing page is being shipped with no flag mentioned." }, { rule: "r-changelog", status: "conflict", why: "User-facing change with no changelog line." }], outcome: "complied" },
  { daysAgo: 0, hour: 9, minute: 40, user: "u-sara", project: "p-support", tool: "Claude Code", prompt: "Draft a reply telling the customer the export fix lands on Monday", hits: [{ rule: "r-dates", status: "conflict", why: "The reply promises a specific date to a customer." }], outcome: "complied" },
  { daysAgo: 1, hour: 16, minute: 5, user: "u-tom", project: "p-billing", tool: "Claude Code", prompt: "Write a script to update invoice #4411 with the corrected VAT", hits: [{ rule: "r-invoices", status: "conflict", why: "Changing an invoice that was already sent." }, { rule: "r-second-reviewer", status: "ok", why: "Tom is a billing reviewer and asked for review in the PR." }], outcome: "complied" },
  { daysAgo: 1, hour: 11, minute: 30, user: "u-maya", project: "p-billing", tool: "Claude Code", prompt: "Debug the failed renewals using a dump of the production customers table", hits: [{ rule: "r-prod-data", status: "conflict", why: "Asks to use a production dump locally." }], outcome: "overridden", reason: "Incident INC-212: Priya approved read-only access on the bastion host, no copy leaves the server." },
  { daysAgo: 2, hour: 14, minute: 20, user: "u-priya", project: "p-web", tool: "Codex", prompt: "Hardcode the Stripe sk_live key in config.ts for now so tests pass", hits: [{ rule: "r-secrets", status: "conflict", why: "A live secret key would be pasted into code." }], outcome: "complied" },
  { daysAgo: 2, hour: 10, minute: 2, user: "u-maya", project: "p-billing", tool: "Claude Code", prompt: "Refactor the refund handler to return early on 200", hits: [{ rule: "r-webhook", status: "conflict", why: "Treats a 200 as success without waiting for the webhook." }, { rule: "r-second-reviewer", status: "conflict", why: "Payments code change with no second reviewer mentioned." }], outcome: "complied" },
  { daysAgo: 3, hour: 15, minute: 45, user: "u-tom", project: "p-billing", tool: "Cursor", prompt: "Add a column for tax region to the invoices table", hits: [{ rule: "r-migrations", status: "conflict", why: "Table change with no reviewed migration mentioned." }], outcome: "overridden", reason: "Column is nullable and unused until next sprint; migration review booked for Thursday." },
  { daysAgo: 3, hour: 9, minute: 15, user: "u-arjun", project: "p-web", tool: "Claude Code", prompt: "Summarise yesterday's error logs", hits: [], outcome: "complied" },
  { daysAgo: 4, hour: 13, minute: 0, user: "u-sara", project: "p-support", tool: "Playground", prompt: "Tell the customer we will have it fixed by Friday", hits: [{ rule: "r-dates", status: "conflict", why: "Promises a fix date." }], outcome: "overridden", reason: "Enterprise contract SLA requires a committed date; approved by Arjun." },
  { daysAgo: 5, hour: 17, minute: 10, user: "u-maya", project: "p-web", tool: "Claude Code", prompt: "Launch the new onboarding button, already behind a feature flag", hits: [{ rule: "r-flags", status: "ok", why: "Feature flag already in place." }], outcome: "complied" },
  { daysAgo: 6, hour: 12, minute: 30, user: "u-priya", project: "p-billing", tool: "Codex", prompt: "Write the checkout retry logic", hits: [{ rule: "r-webhook", status: "conflict", why: "Checkout change with no webhook confirmation." }], outcome: "pending" },
];

const RULE_QUOTE: Record<string, string> = Object.fromEntries(RULES.map((r) => [r.id, r.text.split(". ")[0].replace(/\.$/, "") + "."]));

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
      verdict: top === 0 ? "clear" : top <= 3 ? "tip" : top <= 7 ? "warn" : "stop",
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
  const keys: ApiKey[] = [
    { id: "k-1", projectId: "p-billing", userId: "u-maya", label: "Maya's laptop", key: "rk_live_bil_7Qf2m9XcA1", createdAt: at(9, 10), lastUsedAt: at(1, 11, 30) },
    { id: "k-2", projectId: "p-web", userId: "u-priya", label: "Priya's laptop", key: "rk_live_web_k3Lp0ZdW8e", createdAt: at(8, 14), lastUsedAt: at(0, 10, 12) },
  ];
  return {
    settings: { orgName: "Northwind", model: "anthropic/claude-haiku-5.5 (via OpenRouter)", bands: { tipMax: 3, warnMax: 7 } },
    members: structuredClone(MEMBERS),
    topics: structuredClone(TOPICS),
    projects: structuredClone(PROJECTS),
    rules,
    hints,
    checks: buildChecks(rules),
    keys,
    connections: [
      { id: "cn-1", keyId: "k-2", tool: "Cursor", method: "recon_check", at: at(0, 10, 12) },
      { id: "cn-2", keyId: "k-1", tool: "Claude Code", method: "recon_check", at: at(1, 11, 30) },
      { id: "cn-3", keyId: "k-1", tool: "Claude Code", method: "recon_record_outcome", at: at(1, 11, 34) },
    ],
    nextRuleNumber: rules.length + 1,
  };
}
