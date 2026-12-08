# What happens when a message is sent?

This page follows one message from the moment someone sends it in Claude Code until the AI acts on it. It shows every branch and which Recon tool runs in each case.

For the bigger picture (what Recon is, priorities, the guardrail layer), see the [README](../README.md).

---

## The short answer

- **With the hooks installed:** every typed message is sent to Recon. Most get the full check. Messages that share no words with any rule skip the model and get a "no rule applies" note. Every push, merge, deploy or database write is checked again before it runs, and Recon can deny it.
- **With MCP only:** Recon runs only when the AI decides to call `recon_check`. Nothing forces it to, so a message the AI treats as small talk (like "hi") is never checked.

---

## The whole path

```mermaid
flowchart TD
  M["Person sends a message<br/>in Claude Code"] --> HOOKQ{"Prompt hook<br/>installed?"}

  HOOKQ -- no --> AI
  HOOKQ -- yes --> HP["A. UserPromptSubmit hook<br/>/api/hooks/prompt"]
  HP --> PRE{"Prefilter<br/>(plain code)"}
  PRE -- "3 words or fewer" --> CHECK
  PRE -- "a rule has no words" --> CHECK
  PRE -- "a rule's word or a<br/>release word is in it" --> CHECK
  PRE -- "no words match" --> NOTE["'No rule applies' note<br/>(no model call)"]
  NOTE --> AI
  CHECK["runCheck<br/>(the full check)"] --> CTX["Recon's answer is added<br/>to the AI's context"]
  CTX --> AI

  AI["AI reads the message<br/>(+ Recon's answer, if any)"] --> CALLQ{"Recon already<br/>answered?"}
  CALLQ -- no --> RC["B. recon_check<br/>(MCP tool)"]
  CALLQ -- yes --> WORK
  RC --> CHECK2["runCheck"] --> WORK

  WORK["AI starts working:<br/>Bash, Edit, MCP tools…"] --> ACTQ{"Action hook installed<br/>and tool is Bash or mcp__*?"}
  ACTQ -- no --> RUN["Tool runs"]
  ACTQ -- yes --> RISK{"C. Risky?<br/>push, merge, deploy,<br/>database write"}
  RISK -- no --> RUN
  RISK -- yes --> CHECK3["runCheck<br/>(always fresh)"]
  CHECK3 --> V{"Verdict"}
  V -- "clear / tip" --> RUN
  V -- warn --> ASK["Ask the person"]
  V -- stop --> COVER{"Decision recorded<br/>in the last 30 min?"}
  COVER -- yes --> RUN
  COVER -- no --> DENY["Denied: follow the rule,<br/>or record an override"]
  V -- block --> DENY2["Denied: no override"]
```

---

## A. The prompt hook (every typed message)

Runs only if the hooks from the Connect page are in `.claude/settings.json`. Code: [`src/lib/server/hooks.ts`](../src/lib/server/hooks.ts), [`src/lib/server/checks/prefilter.ts`](../src/lib/server/checks/prefilter.ts).

1. **Only the person's own words are checked.** Editors add blocks around a message (the VS Code extension sends the open file, the selection and browser instructions). Recon removes these first, so "hi" is judged as "hi". If nothing is left, nothing happens.
2. A **prefilter in plain code** (no model call) decides whether the message could touch a rule. The full check runs when:
   - the message is **3 words or fewer** ("hi", "yes go ahead"), because there aren't enough words to judge;
   - **any active rule has no trigger words or keywords**, because Recon can't tell what that rule is about;
   - the message contains one of a rule's **trigger words or keywords**, or a **release word** (ship, merge, deploy, release, push, publish, go live, production, prod, migrate, drop, delete, truncate, rollback, revert).
3. If none of these match, the model is skipped and the AI gets a short note: "no rule applies; call `recon_check` before merging, deploying or anything hard to undo."
4. Either way, Recon's answer goes into the AI's context with a `check_id`. **The prompt hook never blocks a message.**

## B. `recon_check` (when the AI calls it)

The AI calls this MCP tool itself. Recon's instructions tell it to call it:

- **at the start of a task**, unless the prompt hook already answered (the context starts with "Recon checked this request");
- **always before a merge, deploy or anything hard to undo**, with the step described in `plan`.

There is no prefilter here: every call runs the full check.

## C. The action hook (before a tool runs)

Runs only if the hooks are installed, and only for `Bash` and `mcp__*` tools. Code: [`src/lib/server/checks/risky.ts`](../src/lib/server/checks/risky.ts).

1. **Plain code decides if the call is risky:**
   - `git push`, `git merge`, `gh pr merge`
   - deploys: `vercel` (except read-only subcommands like `vercel logs`), `npm run deploy`, `fly deploy`, `kubectl apply`, `terraform apply`
   - database changes: migrations (Prisma, Drizzle, Rails, Alembic, Knex), SQL writes through `psql`/`mysql`/`sqlite3`, or SQL writes through a database MCP tool
2. **Not risky:** the tool runs at once, with no check.
3. **Risky:** a full check runs. Then:

| Verdict | Priority | What happens to the command |
|---|---|---|
| Clear / Tip | — / 1–3 | Runs. |
| Warn | 4–7 | Claude Code asks the person first. |
| Stop | 8–9 | Denied, unless the person recorded "complied" or an override with a reason in the last 30 minutes. |
| Block | 10 | Denied. No override; only a lead can change the rule. |

If the key is missing or wrong, or the check fails, a risky command goes to the person to decide. It never runs silently.

---

## The full check (`runCheck`)

All three paths end here. Code: [`src/lib/server/checks/run.ts`](../src/lib/server/checks/run.ts).

1. **Redact secrets.** Keys, passwords and connection strings never reach the model or the log.
2. **Ask the model** which rules apply and whether the request conflicts with each one. If the model fails, a keyword matcher answers instead.
3. **Code verifies the answer:** the rules must exist, the quotes must really be in the rule, and priority comes from the database.
4. **Code picks the verdict** from the highest-priority conflict.
5. **Save the check.** A conflict stays "pending" until `recon_record_outcome` records what the person chose.

---

## Which tool, when

| Tool | Who calls it | When |
|---|---|---|
| `recon_check` | The AI | At the start of a task (unless the prompt hook answered), and before anything irreversible, with `plan`. |
| `recon_record_outcome` | The AI | After a conflict: "complied" if the person follows the rule, "overridden" with a reason if not (a reason is required at priority 8 and above). |
| `recon_list_rules` | The AI | When the person or the AI wants to see the active rules, optionally for one topic. |
| Prompt hook | Claude Code | On every typed message. |
| Action hook | Claude Code | Before every `Bash` or `mcp__*` tool call. |

---

## Three examples

**"hi"**
- *Hooks installed:* 1 word, so the full check runs. A greeting rule (say, priority 2) comes back as a **Tip**, and the AI replies as the rule says.
- *MCP only:* it depends on the AI. If it treats "hi" as small talk and doesn't call `recon_check`, the rule is never seen.

**"rename this variable to totalCents"**
- *Hooks installed:* no rule words and no release words, so the model is skipped (unless some rule has no words). The AI gets the "no rule applies" note and carries on.

**"ship my billing fix" on a Friday**
1. The prompt hook sees "ship", runs the full check, and returns **Stop**: Friday releases need on-call sign-off.
2. The AI shows this to the person and asks Recon's questions.
3. When the AI tries `git push`, the action hook checks again. It's denied unless the person followed the rule or gave a reason that the AI recorded with `recon_record_outcome` in the last 30 minutes.
