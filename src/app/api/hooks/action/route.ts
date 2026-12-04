import { callerFromRequest } from "@/lib/server/auth";
import { bad, body, ok } from "@/lib/server/http";
import { actionHook } from "@/lib/server/hooks";

/** Claude Code PreToolUse http hook. */
export async function POST(req: Request) {
  const caller = await callerFromRequest(req);
  if (!caller) return bad("A valid Recon key is required.", 401);
  return ok(await actionHook(caller, await body<{ tool_name?: unknown; tool_input?: unknown }>(req)));
}
