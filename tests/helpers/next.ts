import { vi } from "vitest";

/** Route handlers call `await connection()`; outside Next it just resolves. */
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));
