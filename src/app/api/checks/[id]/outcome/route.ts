import { db } from "@/lib/server/db";
import { bad, body, ok, type IdParams } from "@/lib/server/http";

/** Records what the person did after Recon flagged a conflict. */
export async function POST(req: Request, { params }: IdParams) {
  const { id } = await params;
  const { outcome, reason } = await body<{ outcome?: "complied" | "overridden"; reason?: string }>(req);
  const check = db().checks.find((c) => c.id === id);
  if (!check) return bad("Check not found.", 404);
  if (outcome !== "complied" && outcome !== "overridden") return bad("Outcome must be complied or overridden.");

  const top = Math.max(0, ...check.matches.filter((m) => m.status === "conflict").map((m) => m.priority));
  if (outcome === "overridden" && top >= 10) return bad("Priority 10 rules can't be overridden.");
  if (outcome === "overridden" && top >= 8 && !reason?.trim())
    return bad("This rule is priority 8 or higher, so overriding it needs a reason.");

  check.outcome = outcome;
  check.reason = outcome === "overridden" ? (reason?.trim() ?? null) : null;
  return ok(check);
}
