import { callerFromRequest } from "@/lib/server/auth";
import { bad, body, ok } from "@/lib/server/http";
import { promptHook } from "@/lib/server/hooks";

/** Claude Code UserPromptSubmit http hook. */
export async function POST(req: Request) {
  const caller = await callerFromRequest(req);
  if (!caller) return bad("A valid Recon key is required.", 401);
  return ok(await promptHook(caller, await body<{ prompt?: unknown }>(req)));
}
