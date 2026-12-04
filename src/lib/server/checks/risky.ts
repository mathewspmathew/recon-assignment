/**
 * Decides, in plain code, whether a tool call is risky enough to check.
 * null means "not risky: allow it without a check or a model call".
 */
export type RiskyAction = { kind: "push" | "merge" | "deploy" | "database"; summary: string };

const SQL_WRITE = /\b(INSERT|UPDATE|DELETE|ALTER|DROP|TRUNCATE|CREATE)\b/i;
const MIGRATION =
  /\bprisma\s+migrate\b|\bdrizzle-kit\s+(push|migrate)\b|\b(npm|pnpm|yarn)\s+run\s+(db:)?migrate\b|\brails\s+db:migrate\b|\balembic\s+upgrade\b|\bknex\s+migrate/i;
const SQL_CLIENT = /\b(psql|mysql|sqlite3)\b/i;
const DEPLOY =
  /\bvercel\b[^|;&]*(\bdeploy\b|--prod\b)|\b(npm|pnpm|yarn)\s+run\s+deploy\b|\bfly\s+deploy\b|\bkubectl\s+apply\b|\bterraform\s+apply\b/i;
const MERGE = /\bgit\s+merge\b|\bgh\s+pr\s+merge\b/i;
const PUSH = /\bgit\s+push\b/i;
const DB_MCP_TOOL = /^mcp__.*(postgres|mysql|sql|supabase|neon|database|db)/i;

const cut = (s: string) => s.slice(0, 500);

function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => strings(v, out));
  return out;
}

export function classifyAction(toolName: string, toolInput: unknown): RiskyAction | null {
  if (toolName === "Bash") {
    const command = (toolInput as { command?: unknown } | null)?.command;
    if (typeof command !== "string" || !command.trim()) return null;
    const summary = cut(command.trim());
    if (MIGRATION.test(command) || (SQL_CLIENT.test(command) && SQL_WRITE.test(command))) return { kind: "database", summary };
    if (DEPLOY.test(command)) return { kind: "deploy", summary };
    if (MERGE.test(command)) return { kind: "merge", summary };
    if (PUSH.test(command)) return { kind: "push", summary };
    return null;
  }
  if (DB_MCP_TOOL.test(toolName)) {
    const sql = strings(toolInput).find((s) => SQL_WRITE.test(s));
    return sql ? { kind: "database", summary: cut(sql.trim()) } : null;
  }
  return null;
}
