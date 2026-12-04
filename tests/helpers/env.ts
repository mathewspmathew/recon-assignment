import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

/**
 * Reads only .env.test.local (the recon-test Neon database). .env.local, which
 * holds the dev database and the OpenRouter key, is never loaded in tests.
 */
export function testEnv(): Record<string, string> {
  let text: string;
  try {
    text = readFileSync(new URL("../../.env.test.local", import.meta.url), "utf8");
  } catch {
    throw new Error("Tests need .env.test.local with DATABASE_URL and TEST_DATABASE_HOST for the recon-test database.");
  }
  const env = parseEnv(text) as Record<string, string>;
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is missing from .env.test.local.");
  if (!env.TEST_DATABASE_HOST) throw new Error("TEST_DATABASE_HOST is missing from .env.test.local.");
  if (!env.DATABASE_URL.includes(env.TEST_DATABASE_HOST))
    throw new Error("DATABASE_URL in .env.test.local does not point at TEST_DATABASE_HOST. Refusing to run.");
  return env;
}
