import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { members } from "@/lib/server/db/schema";
import { createTestDb } from "../helpers/db";

describe("schema", () => {
  it("round-trips a member on the test database", async () => {
    const db = await createTestDb({ seed: false });
    await db.insert(members).values({ id: "u-test", name: "Test Person", email: "test@example.com", role: "engineer", title: "Tester" });
    const [row] = await db.select().from(members).where(eq(members.id, "u-test"));
    expect(row.name).toBe("Test Person");
    expect(row.onCall).toBe(false);
  });
});
