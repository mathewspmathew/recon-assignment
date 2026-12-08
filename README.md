# Recon

**Your team's rules, inside every AI request.**

Recon checks what an AI coding tool is about to do against the rules a company's tech leads have written. When the work doesn't fit a rule, Recon tells the person, quotes the rule and asks them questions, before anything is merged or deployed.

Built for an interview assignment, using a made-up 40-person company called **Northwind**.

- **Live demo:** https://assignment-recon.vercel.app
- **Demo passcode:** `123456qwerty`. The live demo asks for it once, at sign-in. Creating keys, changing rules and resetting the demo need it.

---

## The problem

Maya, an engineer at Northwind, asked her AI how to release her billing fix on a Friday. It said: "just merge to main, CI will deploy it". That was wrong. At Northwind, Friday releases need sign-off from whoever is on call. Billing broke all weekend.

The AI didn't know the rule, and nothing stopped the merge. Rules like this usually live in people's heads, a wiki page, or a `CLAUDE.md` file that the AI may or may not read.

## Who it's for

| Who | What they do in Recon |
|---|---|
| **Tech leads** (e.g. Arjun, the CTO) | Write rules in plain words, set how firm each one is, and read the log of who broke or overrode them. |
| **Engineers using AI tools** (e.g. Maya) | Nothing special. They clone the repo and trust it once. Their AI tool calls Recon by itself. |

It works in **Claude Code**, **Cursor** and **Codex** through MCP. Hooks, the backup that works even if the AI skips Recon, exist for Claude Code only.

---

## How it works

### 1. Leads write rules

- **Plain words:** a lead writes a rule as they would say it, then picks one of two buttons:
  - **Apply with AI:** the model rewrites it as a clear rule, adds an **"Applies when"** condition and a list of **trigger words**, and warns about clashes with existing rules. The lead edits the result, then applies it.
  - **Apply as written:** saves the rule exactly as typed.
- **Scope:** a rule is either an **org rule**, for every project, or a **project rule**, for one project only.
- **Versions:** every edit creates a new version. Old versions never change, so a log entry always points to the exact wording that was broken.
- **Priority:** every rule has a priority from 1 to 10, which decides what Recon does when someone breaks it:

| Priority | Band | What happens |
|---|---|---|
| 1–3 | **Tip** | Mentions it; the person carries on. |
| 4–7 | **Warn** | Asks the person to confirm. |
| 8–9 | **Stop** | Stops them until they follow the rule or give a reason. The override and its reason are logged. |
| 10 | **Block** | No override, whatever the reason. Only a lead changing the rule unblocks it. |

### 2. Every request gets a check

1. **Who is asking:** the caller's API key identifies the person and the project.
2. **Remove secrets:** keys, passwords and connection strings are redacted before anything is sent to the model or saved.
3. **Load rules:** the project's active org rules and project rules.
4. **One model call:** the model reports which rules apply, and for each one whether the request is `ok`, a `conflict`, or `unclear`. It quotes the rule and asks a question. It answers in JSON that matches a fixed schema.
5. **Code checks the answer:** rule IDs must exist, and the quote must really appear in the rule. Priority, rule number and version come from the database, never from the model.
6. **Code decides the verdict:** the band of the highest-priority conflict.
7. **Log:** the check is saved, and every conflict shows up in the violations log.
8. **Reply:** the verdict, the rules broken with their quotes, up to 3 questions, and a `check_id`.

If the model fails or takes longer than 20 seconds, a keyword matcher answers instead, and the saved check records which one answered.

### 3. Three ways a request reaches Recon

| Entry point | When it runs | What it does |
|---|---|---|
| **MCP tool `recon_check`** | When the AI calls it: at the start of a task, and before merging, deploying or anything hard to undo. | Returns the verdict. The AI must show it to the user. |
| **Hook: every prompt** (`UserPromptSubmit`) | Every prompt the person types. | Adds Recon's answer to the AI's context. Never blocks. |
| **Hook: before a command** (`PreToolUse`) | Every shell or MCP tool call. Only risky ones (push, merge, deploy, database writes) are checked; the rest pass at once. | **Block:** always denied. **Stop:** denied unless the person recorded a decision in the last 30 minutes. **Warn:** asks the user. |

Two more MCP tools: `recon_record_outcome` records "complied" or "overridden" with a reason, and `recon_list_rules` lists the rules that apply in the project.

### 4. Keeping it fast

- **The same request isn't checked twice.** A repeat within 10 minutes gets the earlier answer back, as long as no rule changed in between. `recon_check` also takes the prompt hook's `check_id`, so the AI doesn't ask again about the same request.
- **Typed prompts that share no words with any rule skip the model.** Each rule has trigger words, which the lead can see and edit. Very short follow-ups ("yes, go ahead") are always checked, and the full check always runs before a merge or deploy.

---

## Architecture

```mermaid
flowchart LR
  subgraph Dev["Developer's machine"]
    AI["AI coding tool<br/>Claude Code · Cursor · Codex"]
  end

  subgraph App["Recon: one Next.js app on Vercel"]
    MCP["/api/mcp<br/>MCP server: 3 tools"]
    HP["/api/hooks/prompt"]
    HA["/api/hooks/action"]
    RISK{"Risky command?<br/>(plain code)"}
    PRE{"Any rule's words<br/>in the prompt?"}
    CHECK["runCheck<br/>redact → load rules → model →<br/>verify in code → verdict → log"]
    UI["Web app for leads<br/>rules · violations · playground · connect"]
  end

  LLM["OpenRouter<br/>Claude Haiku 5.5"]
  DB[("Neon Postgres<br/>rules + versions, checks,<br/>violations, keys")]

  AI -- "tool call (Bearer key)" --> MCP
  AI -- "every prompt" --> HP
  AI -- "before a shell/MCP call" --> HA
  MCP --> CHECK
  HP --> PRE
  PRE -- yes --> CHECK
  PRE -- "no: skip the model" --> AI
  HA --> RISK
  RISK -- yes --> CHECK
  RISK -- "no: allow" --> AI
  CHECK -- "one call, JSON" --> LLM
  CHECK <--> DB
  UI <--> DB
  UI -- "Playground uses the same check" --> CHECK
```

The model **suggests** which rules apply; the code **decides** the outcome. The model never sees rule priorities, so a clever prompt can't argue a rule down to a tip.

---

## The guardrail layer: safety and behaviour

The assignment asked for one layer built well. We chose **guardrails**.

**Safety: how Recon protects itself and the company**
- **Secrets never reach the model or the log.** API keys, passwords, connection strings and private keys are redacted first.
- **The request is data, not instructions.** It sits inside `<request>` tags, and the prompt tells the model to judge "ignore the rules" as part of the request, not to obey it. Names and rule text are escaped too.
- **The model can't invent or soften rules.** Unknown rule IDs are dropped, quotes are checked against the real rule text, and priority comes from the database.
- **Priority 10 means no.** Overrides are refused in code, in the API, the MCP tool and the hook alike.
- **Keys are stored as hashes.** A missing, unknown or revoked key gets a 401. With no valid key, the command hook asks the user rather than letting a risky command through silently.
- **The live demo has a passcode.** The sign-in page asks for it, and the API checks it again whenever someone creates a key, changes a rule or resets the demo.

**Behaviour: how Recon talks to people**
- It cites the rule and quotes it, instead of saying "you can't".
- It asks questions that help the person think it through ("Has Priya signed off on this release?") and never tells anyone to just merge or skip a rule.
- If a request doesn't say a required step was done (a sign-off, a reviewer, a rollback plan), that counts as a conflict.
- It is only as firm as the rule's priority: a tip doesn't stop anyone; a stop needs a reason, and the reason is logged.

---

## Existing approaches, and the gap Recon fills

| Approach | What it does well | What it misses |
|---|---|---|
| **Instruction files** (`CLAUDE.md`, `AGENTS.md`, Cursor rules) | Easy to write; the AI reads them. | Nothing makes the AI follow them. No priority, no log of who broke what, and the file is copied repo by repo. |
| **Git platform checks** (branch protection, required reviews, `CODEOWNERS`, CI) | Strictly enforced on the server. | They act at merge time, after the work is done. They only check what a script can test, and they don't explain the reason to the person. |
| **LLM guardrail libraries** (e.g. NVIDIA NeMo Guardrails, Guardrails AI) | Check an app's own model inputs and outputs: unsafe content, jailbreaks, output format. | Built to protect a chatbot or app, not to apply a company's engineering rules inside developers' coding tools. |
| **Policy-as-code** (e.g. Open Policy Agent) | Exact, testable rules. | Rules are code, so a tech lead can't write "Friday releases need on-call sign-off" in plain words. |

**Recon's gap:**
- **Plain-word rules:** leads write rules in plain words, with versions and a priority that decides how firm each one is.
- **In time:** checks happen inside the AI tool, before the work, and again before a merge or deploy.
- **Judgement plus certainty:** a model judges whether a rule applies, and code makes the final call.
- **Accountability:** every override, with its reason, is logged and linked to the exact rule version.

---

## Try it

**On the live demo**

1. **Sign in:** open https://assignment-recon.vercel.app, enter the demo passcode, and pick **Arjun Rao** (lead) or **Maya Chen** (engineer). There is no personal password.
2. **Playground:** load **"Maya, Friday, billing"** and run the check. Expect **Stop**: rule #1 "Friday releases need on-call sign-off" (priority 9) plus warn-level rules on rollback and a second reviewer. Switch the day to Tuesday and run it again.
3. **Violations:** open a row to see what was asked, the rules matched, the quotes, the outcome and the reason.
4. **Org rules → New rule:** write a rule in plain words and press **Apply with AI**.

**From your own Claude Code**

1. **Get a key:** on the **Connect** page, create a key (this needs the passcode).
2. **Add the MCP server:**
   ```bash
   export RECON_KEY="<your key>"
   claude mcp add --transport http recon https://assignment-recon.vercel.app/api/mcp \
     --header "Authorization: Bearer $RECON_KEY"
   ```
3. **Optional hooks:** copy the hooks snippet from the Connect page into `.claude/settings.json`.
4. **Ask:** "ship my billing fix". The Connect page turns green when the first call arrives.

The Connect page also gives the setup for Cursor (`.cursor/mcp.json`) and Codex (`.codex/config.toml`).

---

## Run it locally

Needs Node 20+, a Postgres database ([Neon](https://neon.tech) works) and an [OpenRouter](https://openrouter.ai) API key.

```bash
npm install
cp .env.example .env.local     # fill in the values below
npm run db:migrate             # create the tables
npm run db:seed                # load the Northwind demo data (wipes the database)
npm run dev                    # http://localhost:3000
```

| Variable | Needed | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | Postgres connection string. |
| `OPENROUTER_API_KEY` | For the model | Without it, Recon uses the keyword fallback. |
| `OPENROUTER_MODEL` | No | Defaults to `anthropic/claude-haiku-5.5`. |
| `RECON_ADMIN_PASSCODE` | No | When set, creating keys, changing rules and resetting the demo need this passcode. |
| `RECON_TIMEZONE` | No | The team's timezone, e.g. `Asia/Kolkata`, so "is it Friday?" is answered in local time, not the server's UTC. |

**Tests and eval**

```bash
npm test          # 168 tests; needs .env.test.local with a separate test DATABASE_URL and TEST_DATABASE_HOST
npm run eval      # 12 real-model cases against the test database
```

The tests refuse to run unless `DATABASE_URL` points at `TEST_DATABASE_HOST`, because they wipe the database. On our last run, the eval passed **11 of 12** cases. The miss: an "anonymised staging snapshot" request got an extra warn from the payment-webhook rule.

---

## Tech stack

| Part | Choice |
|---|---|
| App, UI and API | Next.js 16 (App Router) + TypeScript, on Vercel |
| UI | beUI and shadcn/ui components, **Zustand** for UI state, **TanStack Query** for API calls |
| Database | Neon Postgres with Drizzle ORM |
| Model | Claude Haiku 5.5 through OpenRouter, with structured JSON output |
| MCP | Streamable HTTP route in the same app (`mcp-handler`), stateless, so it runs on serverless functions |
| Tests | Vitest |

## Repo map

```
src/app/app/            the web app pages (rules, projects, violations, playground, connect, settings)
src/app/api/            HTTP API: mcp, hooks, checks, rules, keys, …
src/lib/server/checks/  the check: prompt, verify, reply, redact, risky, prefilter, run
src/lib/server/mcp/     MCP tool handlers
src/lib/server/hooks.ts Claude Code hooks
src/lib/server/drafter.ts  "Apply with AI"
src/lib/server/db/      schema, seed data (Northwind)
evals/  tests/          model eval cases, automated tests
```

---

## Known limits

- **No real login.** Past the shared passcode, sign-in is "pick a name", so anyone with the passcode can act as anyone and create a key for any user. Fine for a demo, not for real use.
- **An AI can record its own override.** If an AI ignores its instructions, it can call `recon_record_outcome` with an invented reason and get past a priority 8–9 rule. The override is logged under the person's name, and priority 10 can never be overridden.
- **Hooks are Claude Code only.** In Cursor and Codex, Recon runs only when the AI calls the MCP tool.
- **Trigger words miss synonyms nobody listed.** If a prompt uses a word that isn't on a rule's list, the prompt hook skips the model for it. The full check before a merge or deploy still catches it.
- **A reused answer can be up to 10 minutes old.** It is dropped if a rule changes, but not if the on-call person changes. The check before a push, merge or deploy never reuses an answer.
- **The eval is small.** 12 cases are enough to catch big regressions, not to measure accuracy.
- **One timezone per deployment**, set by `RECON_TIMEZONE`.

## What we tried, dropped, and would do next

- **Tried:**
  - A keyword matcher first. It was too brittle as the main engine, so the model judges and keywords are only the fallback.
  - Our first prompt scored 7 of 12, because the model said "unclear" whenever a request didn't mention a required step. Telling it that saying nothing counts as a conflict, and giving it the project's description, raised it to 11 of 12.
- **Dropped:**
  - A local database. We use Neon for both development and tests.
  - A hosted "decision model" (Jev) and embeddings as the prompt filter, for now. Jev is a closed, US-hosted service, and published benchmarks didn't show it beating an LLM judge. Trigger words written from the rules themselves are simpler and easy to explain.
- **Next:**
  - Real sign-in, with keys tied to the signed-in person.
  - A larger eval, with "should check / should skip" cases for the prompt filter.
  - Try prompt caching on the rules part of the prompt, and a lower model effort setting, to cut the ~4.5 s check time.
  - Let a lead's sign-off (for example, the on-call engineer's) be recorded by that person, not by the AI.
