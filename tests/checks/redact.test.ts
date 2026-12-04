import { describe, expect, it } from "vitest";
import { redactSecrets } from "@/lib/server/checks/redact";

describe("redactSecrets", () => {
  it("removes credentials from connection strings", () => {
    expect(redactSecrets('psql "postgresql://neondb_owner:s3cr3tPass@ep-x.aws.neon.tech/neondb" -c "DROP TABLE x"')).toBe(
      'psql "postgresql://[redacted]@ep-x.aws.neon.tech/neondb" -c "DROP TABLE x"',
    );
  });

  it("removes API keys but keeps what kind of key it was", () => {
    const out = redactSecrets("use sk_live_51HxAbCdEfGhIjKlMn and rk_live_bil_7Qf2m9XcA1 and ghp_abcdefghijklmnopqrstuvwxyz0123456789");
    expect(out).toBe("use sk_live_[redacted] and rk_live_[redacted] and ghp_[redacted]");
  });

  it("removes bearer tokens, AWS keys, private keys and key=value secrets", () => {
    expect(redactSecrets("Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.abc.def")).toBe("Authorization: Bearer [redacted]");
    expect(redactSecrets("AKIAIOSFODNN7EXAMPLE")).toBe("[redacted]");
    expect(redactSecrets("-----BEGIN RSA PRIVATE KEY-----\nMIIE\n-----END RSA PRIVATE KEY-----")).toBe("[redacted private key]");
    expect(redactSecrets("export API_KEY=abc123def456 PASSWORD: hunter22")).toBe("export API_KEY=[redacted] PASSWORD: [redacted]");
  });

  it("leaves ordinary text alone, including talk about keys", () => {
    const text = "Hardcode the Stripe sk_live key in config.ts so tests pass. The token field is empty.";
    expect(redactSecrets(text)).toBe(text);
  });

  it("stays fast on long adversarial input", () => {
    const evil = "token_".repeat(20_000); // 120k chars of secret-like names with no value
    const t = performance.now();
    redactSecrets(evil);
    expect(performance.now() - t).toBeLessThan(200);
  });
});
