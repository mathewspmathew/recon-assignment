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

  it("sees git subcommands behind global options", () => {
    expect(bash("git -C ../billing push origin main")?.kind).toBe("push");
    expect(bash("git -c core.editor=true merge feature")?.kind).toBe("merge");
    expect(bash("env GIT_SSH_COMMAND=ssh git --no-pager push")?.kind).toBe("push");
    expect(bash("git merge-base main HEAD")).toBeNull();
    // Ambiguous mentions of push fail toward checking.
    expect(bash("git log --grep=push")?.kind).toBe("push");
  });
  it("treats SQL it can't see (a file or stdin) as a database write", () => {
    expect(bash("psql $DATABASE_URL -f drop_all.sql")?.kind).toBe("database");
    expect(bash("cat fix.sql | psql $DATABASE_URL")?.kind).toBe("database");
    expect(bash("psql $DATABASE_URL < fix.sql")?.kind).toBe("database");
  });
  it("shows the model the risky part of a long command, not just its start", () => {
    const summary = bash(`echo ${"a".repeat(900)} && git push --force origin main`)!.summary;
    expect(summary.length).toBeLessThanOrEqual(500);
    expect(summary).toContain("git push --force origin main");
  });

  it("stays fast on long adversarial commands", () => {
    for (const command of ["vercel ".repeat(20_000), `git ${"-c ".repeat(40_000)}`, "git ".repeat(40_000), 'x="'.repeat(30_000), "vercel env ".repeat(20_000), "git -C ".repeat(20_000)]) {
      const t = performance.now();
      classifyAction("Bash", { command });
      expect(performance.now() - t, command.slice(0, 10)).toBeLessThan(300);
    }
  });

  it("finds git push/merge hidden in substitutions and line continuations", () => {
    expect(bash("echo `git push origin main`")?.kind).toBe("push");
    expect(bash("out=$(git push origin main)")?.kind).toBe("push");
    expect(bash("git \\\n  push origin main")?.kind).toBe("push");
  });
  it("finds vercel deploys however long or split the command is", () => {
    expect(bash(`vercel ${"--yes ".repeat(60)}--prod`)?.kind).toBe("deploy");
    expect(bash("vercel \\\n  --prod")?.kind).toBe("deploy");
    expect(bash("vercel")?.kind).toBe("deploy");
    expect(bash("npx vercel --yes")?.kind).toBe("deploy");
    expect(bash("vercel env ls")).toBeNull();
    expect(bash("vercel whoami && npm test")).toBeNull();
  });

  it("treats state-changing and disguised vercel commands as deploys", () => {
    for (const c of ["npx vercel@latest --prod", "vercel.cmd deploy", "vercel promote dpl_123", "vercel rollback", "vercel redeploy dpl_1", "vercel alias set a b", "vercel rm my-app", "vercel --scope deploy-team --prod", "vercel --cwd apps/web"])
      expect(bash(c)?.kind, c).toBe("deploy");
    expect(bash("vercel --scope team env ls")).toBeNull();
    expect(bash("vercel logs my-app.vercel.app")).toBeNull();
  });

  it("an option value never swallows a separator, so the next command is still checked", () => {
    expect(bash("vercel whoami --scope ; vercel promote dpl_1")?.kind).toBe("deploy");
    expect(bash("vercel env ls --token\nvercel rollback")?.kind).toBe("deploy");
    expect(bash("git -C ; git push")?.kind).toBe("push");
  });
});
