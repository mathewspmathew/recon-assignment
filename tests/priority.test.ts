import { describe, expect, it } from "vitest";
import { bandOf } from "@/lib/priority";

describe("priority bands", () => {
  it("bandOf: 3 tip, 4 warn, 7 warn, 8 stop, 9 stop, 10 block", () => {
    expect([3, 4, 7, 8, 9, 10].map(bandOf)).toEqual(["tip", "warn", "warn", "stop", "stop", "block"]);
  });
});
