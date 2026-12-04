import { describe, expect, it } from "vitest";
import { classifyAction } from "@/lib/server/checks/risky";

const bash = (command: string) => classifyAction("Bash", { command });

describe("classifyAction", () => {
  it("git push origin main → push", () => expect(bash("git push origin main")).toEqual({ kind: "push", summary: "git push origin main" }));
  it("gh pr merge 12 → merge", () => expect(bash("gh pr merge 12 --squash")?.kind).toBe("merge"));
  it("git merge feature → merge", () => expect(bash("git merge feature/billing")?.kind).toBe("merge"));
  it("vercel --prod → deploy", () => expect(bash("vercel --prod")?.kind).toBe("deploy"));
  it("other deploy commands → deploy", () => {
    for (const c of ["npx vercel deploy", "npm run deploy", "pnpm run deploy", "yarn run deploy", "fly deploy", "kubectl apply -f k8s/", "terraform apply -auto-approve"])
      expect(bash(c)?.kind, c).toBe("deploy");
  });
  it("npx drizzle-kit push → database", () => expect(bash("npx drizzle-kit push")?.kind).toBe("database"));
  it("migration commands → database", () => {
    for (const c of ["npx prisma migrate deploy", "npm run db:migrate", "pnpm run migrate", "rails db:migrate", "alembic upgrade head", "npx knex migrate:latest", "drizzle-kit migrate"])
      expect(bash(c)?.kind, c).toBe("database");
  });
  it("psql -c 'DROP TABLE invoices' → database", () => expect(bash("psql -c 'DROP TABLE invoices'")?.kind).toBe("database"));
  it("psql -c 'select 1' → null", () => expect(bash("psql -c 'select 1'")).toBeNull());
  it("mysql with a lowercase update → database", () => expect(bash('mysql -e "update users set plan=1"')?.kind).toBe("database"));
  it("mcp__postgres__query with UPDATE → database", () =>
    expect(classifyAction("mcp__postgres__query", { sql: "UPDATE invoices SET total = 0" })).toEqual({ kind: "database", summary: "UPDATE invoices SET total = 0" }));
  it("mcp__postgres__query with SELECT → null", () => expect(classifyAction("mcp__postgres__query", { sql: "SELECT * FROM invoices" })).toBeNull());
  it("a write inside nested MCP arguments → database", () =>
    expect(classifyAction("mcp__supabase__execute_sql", { params: { query: "delete from sessions" } })?.kind).toBe("database"));
  it("a non-database MCP tool → null", () => expect(classifyAction("mcp__github__create_issue", { body: "DROP TABLE is mentioned here" })).toBeNull());
  it("npm test → null", () => expect(bash("npm test")).toBeNull());
  it("Edit tool → null", () => expect(classifyAction("Edit", { file_path: "a.ts", old_string: "git push", new_string: "x" })).toBeNull());
  it("cuts the summary to 500 characters", () => expect(bash(`git push ${"x".repeat(900)}`)!.summary).toHaveLength(500));
});
