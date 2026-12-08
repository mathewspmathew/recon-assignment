import { connection } from "next/server";
import { getDb } from "@/lib/server/db/client";
import { requirePasscode } from "@/lib/server/passcode";
import { bad, body, ok, type IdParams } from "@/lib/server/http";
import { getRule, updateRule, type RulePatch } from "@/lib/server/repo/rules";

export async function GET(_req: Request, { params }: IdParams) {
  await connection();
  const { id } = await params;
  const found = await getRule(getDb(), id);
  if (!found) return bad("Rule not found.", 404);
  return ok(found);
}

/** Content changes create a new version; switching a rule on or off does not. */
export async function PATCH(req: Request, { params }: IdParams) {
  const denied = requirePasscode(req);
  if (denied) return denied;
  const { id } = await params;
  const patch = await body<RulePatch>(req);
  try {
    const rule = await updateRule(getDb(), id, patch);
    if (!rule) return bad("Rule not found.", 404);
    return ok(rule);
  } catch (e) {
    if (e instanceof Error && e.message === "A rule can't be empty.") return bad(e.message);
    throw e;
  }
}
