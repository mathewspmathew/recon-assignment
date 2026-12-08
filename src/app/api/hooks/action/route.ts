import { callerFromRequest } from "@/lib/server/auth";
import { body, ok } from "@/lib/server/http";
import { actionHook, actionHookWithoutKey } from "@/lib/server/hooks";

/**
 * Claude Code PreToolUse http hook. Claude Code treats a hook error (such as a
 * 401) as non-blocking, so with no or a bad key a risky action gets "ask"
 * instead: the user decides, and nothing is logged.
 */
export async function POST(req: Request) {
  const input = await body<{ tool_name?: unknown; tool_input?: unknown }>(req);
  const caller = await callerFromRequest(req);
  if (!caller) return ok(actionHookWithoutKey(input));
  return ok(await actionHook(caller, input));
}
