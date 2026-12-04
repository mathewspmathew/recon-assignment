import { describe, expect, it } from "vitest";
import { bandOf } from "@/lib/priority";
import { POST as recordOutcome } from "@/app/api/checks/[id]/outcome/route";
import { db } from "@/lib/server/db";

describe("priority bands", () => {
  it("bandOf: 3 tip, 4 warn, 7 warn, 8 stop, 9 stop, 10 block", () => {
    expect([3, 4, 7, 8, 9, 10].map(bandOf)).toEqual(["tip", "warn", "warn", "stop", "stop", "block"]);
  });

  it("overriding a check with a priority-10 conflict returns 400", async () => {
    const check = db().checks.find((c) => c.matches.some((m) => m.status === "conflict" && m.priority === 10))!;
    expect(check).toBeDefined();
    check.outcome = "pending";
    const res = await recordOutcome(
      new Request("http://test/api/checks/x/outcome", {
        method: "POST",
        body: JSON.stringify({ outcome: "overridden", reason: "I have a very good reason." }),
      }),
      { params: Promise.resolve({ id: check.id }) },
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Priority 10 rules can't be overridden." });
    expect(check.outcome).toBe("pending");
  });
});
