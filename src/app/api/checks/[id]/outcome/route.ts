import { getDb } from "@/lib/server/db/client";
import { bad, body, ok, type IdParams } from "@/lib/server/http";
import { OutcomeError, recordOutcome } from "@/lib/server/repo/checks";
import type { Outcome } from "@/lib/types";

/** Records what the person did after Recon flagged a conflict. */
export async function POST(req: Request, { params }: IdParams) {
  const { id } = await params;
  const { outcome, reason } = await body<{ outcome?: Outcome; reason?: string }>(req);
  try {
    return ok(await recordOutcome(getDb(), id, outcome as Outcome, reason));
  } catch (e) {
    if (e instanceof OutcomeError) return bad(e.message, e.status);
    throw e;
  }
}
