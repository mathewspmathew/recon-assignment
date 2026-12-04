/**
 * Decides, in plain code, whether a tool call is risky enough to check.
 * null means "not risky: allow it without a check or a model call".
 */
export type RiskyAction = { kind: "push" | "merge" | "deploy" | "database"; summary: string };

const MAX_SUMMARY = 500;
const SQL_WRITE = /\b(INSERT|UPDATE|DELETE|ALTER|DROP|TRUNCATE|CREATE)\b/i;
const MIGRATION =
  /\bprisma\s+migrate\b|\bdrizzle-kit\s+(push|migrate)\b|\b(npm|pnpm|yarn)\s+run\s+(db:)?migrate\b|\brails\s+db:migrate\b|\balembic\s+upgrade\b|\bknex\s+migrate/i;
const SQL_CLIENT = /\b(psql|mysql|sqlite3)\b/i;
/** SQL the hook can't read: a file, a redirect, or a pipe into the client. */
const HIDDEN_SQL = /\s(-f|--file)[\s=]|<|\|\s*(psql|mysql|sqlite3)\b/i;
const DEPLOY = /\b(npm|pnpm|yarn)\s+run\s+deploy\b|\bfly\s+deploy\b|\bkubectl\s+apply\b|\bterraform\s+apply\b/i;
/** Fallback for git push/merge the tokenizer can't see (substitutions, quoting): fail toward checking. */
const GIT_FALLBACK = /\bgit\b[^\n;&|]{0,200}?\b(push|merge)(?![-\w])/i;
/** vercel subcommands that neither deploy nor change what is live. */
const VERCEL_READ_ONLY = new Set(["env", "ls", "list", "logs", "inspect", "whoami", "login", "logout", "link", "pull", "dev", "help", "domains", "dns", "certs", "teams", "switch", "project", "projects", "integration", "git", "build", "init", "bisect", "--version", "-v", "--help", "-h"]);
/** vercel options whose value is a separate token. */
const VERCEL_OPTS_WITH_VALUE = new Set(["--scope", "-S", "--cwd", "--token", "-t", "--team", "-T", "--local-config", "-A", "--global-config", "-Q", "--target", "--env", "-e", "--build-env", "-b", "--meta", "-m", "--regions"]);
const VERCEL_BIN = /(^|\/)vercel(@\S*)?(\.cmd|\.exe)?$/i;
/** Fallback for vercel deploys the tokenizer can't see: fail toward checking. */
const VERCEL_FALLBACK = /\bvercel\b[^\n;&|]{0,200}?(\bdeploy\b|--prod\b)/i;
const GH_MERGE = /\bgh\s+pr\s+merge\b/i;
const DB_MCP_TOOL = /^mcp__.*(postgres|mysql|sql|supabase|neon|database|db)/i;
/** git global options that take a separate value. */
const GIT_OPTS_WITH_VALUE = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path", "--config-env"]);

/** Up to 500 characters, centred on the risky part when the command is long. */
function around(command: string, index: number): string {
  if (command.length <= MAX_SUMMARY) return command;
  const start = Math.max(0, Math.min(index - 200, command.length - MAX_SUMMARY));
  return command.slice(start, start + MAX_SUMMARY);
}

/** Joins backslash-newline continuations so a split command reads as one line. */
const joinLines = (command: string) => command.replace(/\\\r?\n/g, " ");

const SEPARATOR = /^[;&|()\n]$/;
const isSep = (tok: RegExpMatchArray | undefined) => Boolean(tok && SEPARATOR.test(tok[0]));

const clean = (t: string) => t.replace(/^[`'"\\$(]+|[`'"\\)]+$/g, "");

/** A vercel invocation that deploys or changes what is live: anything but a read-only subcommand. */
function vercelDeploy(command: string): number | null {
  const tokens = [...command.matchAll(/[^\s;&|()]+|[;&|()\n]/g)];
  for (let i = 0; i < tokens.length; i++) {
    if (!VERCEL_BIN.test(clean(tokens[i][0]))) continue;
    let sub: string | null = null;
    let prod = false;
    let j = i + 1;
    for (; j < tokens.length && !isSep(tokens[j]); j++) {
      const t = clean(tokens[j][0]);
      if (t === "--prod" || t.startsWith("--prod=") || t === "--target=production" || t === "deploy") prod = true;
      // An option's value never crosses into the next command.
      else if (VERCEL_OPTS_WITH_VALUE.has(t)) j += isSep(tokens[j + 1]) ? 0 : 1;
      else if (sub === null && !t.startsWith("-")) sub = t;
    }
    if (prod || sub === null || !VERCEL_READ_ONLY.has(sub)) return tokens[i].index ?? 0;
    // This segment is done; resume at its separator, not inside it (keeps this linear).
    i = j - 1;
  }
  return VERCEL_FALLBACK.test(command) ? Math.max(0, command.search(VERCEL_FALLBACK)) : null;
}

/** Finds `git [global options] push|merge` in any segment of a shell command. */
function gitSubcommand(command: string): { sub: "push" | "merge"; index: number } | null {
  const tokens = [...command.matchAll(/[^\s;&|()]+|[;&|()\n]/g)];
  for (let i = 0; i < tokens.length; i++) {
    const word = clean(tokens[i][0]);
    if (!/(^|\/)git$/.test(word)) continue;
    let j = i + 1;
    while (j < tokens.length && !isSep(tokens[j])) {
      const t = clean(tokens[j][0]);
      if (!t.startsWith("-")) break;
      j += GIT_OPTS_WITH_VALUE.has(t) && !isSep(tokens[j + 1]) ? 2 : 1;
    }
    const sub = tokens[j] ? clean(tokens[j][0]) : undefined;
    if (sub === "push" || sub === "merge") return { sub, index: tokens[j].index ?? 0 };
    // Options already scanned are not git commands; continue after them (keeps this linear).
    i = Math.max(i, j - 1);
  }
  return null;
}

function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => strings(v, out));
  return out;
}

const indexOf = (re: RegExp, s: string) => Math.max(0, s.search(re));

export function classifyAction(toolName: string, toolInput: unknown): RiskyAction | null {
  if (toolName === "Bash") {
    const raw = (toolInput as { command?: unknown } | null)?.command;
    if (typeof raw !== "string" || !raw.trim()) return null;
    const command = joinLines(raw.trim());
    if (MIGRATION.test(command)) return { kind: "database", summary: around(command, indexOf(MIGRATION, command)) };
    if (SQL_CLIENT.test(command) && (SQL_WRITE.test(command) || HIDDEN_SQL.test(command)))
      return { kind: "database", summary: around(command, indexOf(SQL_CLIENT, command)) };
    if (DEPLOY.test(command)) return { kind: "deploy", summary: around(command, indexOf(DEPLOY, command)) };
    const vercel = vercelDeploy(command);
    if (vercel !== null) return { kind: "deploy", summary: around(command, vercel) };
    if (GH_MERGE.test(command)) return { kind: "merge", summary: around(command, indexOf(GH_MERGE, command)) };
    const git = gitSubcommand(command);
    if (git) return { kind: git.sub, summary: around(command, git.index) };
    const loose = GIT_FALLBACK.exec(command);
    if (loose) return { kind: loose[1].toLowerCase() === "merge" ? "merge" : "push", summary: around(command, loose.index) };
    return null;
  }
  if (DB_MCP_TOOL.test(toolName)) {
    const sql = strings(toolInput).find((s) => SQL_WRITE.test(s));
    return sql ? { kind: "database", summary: around(sql.trim(), indexOf(SQL_WRITE, sql.trim())) } : null;
  }
  return null;
}
