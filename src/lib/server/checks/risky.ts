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
const DEPLOY =
  /\bvercel\b[^|;&\n]{0,200}?(\bdeploy\b|--prod\b)|\b(npm|pnpm|yarn)\s+run\s+deploy\b|\bfly\s+deploy\b|\bkubectl\s+apply\b|\bterraform\s+apply\b/i;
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

/** Finds `git [global options] push|merge` in any segment of a shell command. */
function gitSubcommand(command: string): { sub: "push" | "merge"; index: number } | null {
  const tokens = [...command.matchAll(/[^\s;&|()]+|[;&|()\n]/g)];
  for (let i = 0; i < tokens.length; i++) {
    const word = tokens[i][0].replace(/^['"]+|['"]+$/g, "");
    if (!/(^|\/)git$/.test(word)) continue;
    let j = i + 1;
    while (j < tokens.length) {
      const t = tokens[j][0].replace(/^['"]+|['"]+$/g, "");
      if (!t.startsWith("-")) break;
      j += GIT_OPTS_WITH_VALUE.has(t) ? 2 : 1;
    }
    const sub = tokens[j]?.[0].replace(/^['"]+|['"]+$/g, "");
    if (sub === "push" || sub === "merge") return { sub, index: tokens[j].index ?? 0 };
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
    const command = raw.trim();
    if (MIGRATION.test(command)) return { kind: "database", summary: around(command, indexOf(MIGRATION, command)) };
    if (SQL_CLIENT.test(command) && (SQL_WRITE.test(command) || HIDDEN_SQL.test(command)))
      return { kind: "database", summary: around(command, indexOf(SQL_CLIENT, command)) };
    if (DEPLOY.test(command)) return { kind: "deploy", summary: around(command, indexOf(DEPLOY, command)) };
    if (GH_MERGE.test(command)) return { kind: "merge", summary: around(command, indexOf(GH_MERGE, command)) };
    const git = gitSubcommand(command);
    if (git) return { kind: git.sub, summary: around(command, git.index) };
    return null;
  }
  if (DB_MCP_TOOL.test(toolName)) {
    const sql = strings(toolInput).find((s) => SQL_WRITE.test(s));
    return sql ? { kind: "database", summary: around(sql.trim(), indexOf(SQL_WRITE, sql.trim())) } : null;
  }
  return null;
}
