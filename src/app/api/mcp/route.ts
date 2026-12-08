import type { AuthInfo } from "@modelcontextprotocol/server";
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { z } from "zod";
import { callerFromRequest, type Caller } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db/client";
import { reconCheck, reconListRules, reconRecordOutcome, SERVER_INSTRUCTIONS } from "@/lib/server/mcp/tools";
import { logConnection } from "@/lib/server/repo/keys";

type Ctx = { http?: { authInfo?: AuthInfo } };

/** Every tool call is logged so the Connect page can show the tool is connected. */
async function callerOf(ctx: Ctx, method: string): Promise<Caller> {
  const caller = ctx.http?.authInfo?.extra?.caller as Caller | undefined;
  if (!caller) throw new Error("Not authenticated.");
  await logConnection(getDb(), { keyId: caller.keyId, tool: caller.tool, method });
  return caller;
}

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "recon_check",
      {
        title: "Check a task against Northwind's rules",
        description:
          "Check a task against Northwind's rules. Call this at the start of a task (unless Recon already answered for this request) and before merging, deploying or anything hard to undo. Show the result to the user, including its questions.",
        inputSchema: z.object({
          task: z.string().describe("What the user asked for, in their words."),
          plan: z.string().optional().describe("What you plan to do, including commands such as git push or deploys."),
          check_id: z
            .string()
            .optional()
            .describe("The check_id Recon already gave for this same request. Recon reuses that answer if it is recent and nothing changed. Leave it out when you give a plan or the task is different."),
        }),
      },
      async (args, ctx) => reconCheck(await callerOf(ctx, "recon_check"), args),
    );
    server.registerTool(
      "recon_record_outcome",
      {
        title: "Record what the user chose",
        description:
          "Record what the user chose after recon_check flagged a conflict: complied, or overridden with a reason.",
        inputSchema: z.object({
          check_id: z.string().describe("The check_id from recon_check."),
          outcome: z.enum(["complied", "overridden"]),
          reason: z.string().optional().describe("Why the user is overriding. Required for priority 8 and above."),
        }),
      },
      async (args, ctx) => reconRecordOutcome(await callerOf(ctx, "recon_record_outcome"), args),
    );
    server.registerTool(
      "recon_list_rules",
      {
        title: "List the rules that apply here",
        description: "List the rules that apply to this project, optionally for one topic.",
        inputSchema: z.object({ topic: z.string().optional().describe("A topic such as Releases, Money or Security.") }),
      },
      async (args, ctx) => reconListRules(await callerOf(ctx, "recon_list_rules"), args),
    );
  },
  { serverInfo: { name: "recon", version: "0.1.0" }, instructions: SERVER_INSTRUCTIONS },
);

/** Unknown, revoked or missing keys get a 401 before any MCP handling. */
async function verifyToken(req: Request): Promise<AuthInfo | undefined> {
  const caller = await callerFromRequest(req);
  if (!caller) return undefined;
  return { token: "redacted", clientId: caller.keyId, scopes: [], extra: { caller } };
}

const authed = withMcpAuth(handler, verifyToken, { required: true });

export { authed as GET, authed as POST };
