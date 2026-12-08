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

  it("redacts long names, long values, quoted JSON keys and multiline separators in full", () => {
    const longName = `MY_${"VERY_".repeat(12)}LONG_DATABASE_PASSWORD=hunter2hunter2`;
    expect(redactSecrets(longName)).toBe(`MY_${"VERY_".repeat(12)}LONG_DATABASE_PASSWORD=[redacted]`);
    const longValue = `api_key=${"x".repeat(500)}`;
    expect(redactSecrets(longValue)).toBe("api_key=[redacted]");
    expect(redactSecrets('{"password": "hunter2hunter2"}')).toBe('{"password": "[redacted]"}');
    expect(redactSecrets("SECRET\n=\nabcdef123456")).toBe("SECRET\n=\n[redacted]");
  });

  it("doesn't let a harmless pair swallow the secret after it", () => {
    expect(redactSecrets("curl 'https://x.io/login?user=bob&password=hunter2hunter2'")).toBe("curl 'https://x.io/login?user=bob&password=[redacted]'");
    expect(redactSecrets("Host=db;Username=sa;Password=hunter2hunter2;")).toBe("Host=db;Username=sa;Password=[redacted];");
    expect(redactSecrets("name=x,api_key=abcdef123456")).toBe("name=x,api_key=[redacted]");
  });

  it("redacts quoted values with spaces and short secrets in full", () => {
    expect(redactSecrets('password: "correct horse battery staple"')).toBe('password: "[redacted]"');
    expect(redactSecrets("secret='a b c d'")).toBe("secret='[redacted]'");
    expect(redactSecrets("PASSWORD=abc next")).toBe("PASSWORD=[redacted] next");
  });

  it("redacts quoted values with escaped quotes, no closing quote, or over 1000 chars", () => {
    expect(redactSecrets('password="abc\\"def ghi" next')).toBe('password="[redacted]" next');
    expect(redactSecrets('token="unterminated secret value')).not.toContain("secret value");
    expect(redactSecrets(`api_key='${"z".repeat(1500)}'`)).not.toContain("zzzz");
  });

  it("a harmless pair with an unclosed quote can't hide a secret later on the line", () => {
    expect(redactSecrets('note="it said PASSWORD=hunter2hunter2 here')).toBe('note="it said PASSWORD=[redacted] here');
  });

  it("redacts secrets passed as command-line flags", () => {
    expect(redactSecrets("vercel deploy --prod --token=abcd1234efgh5678")).toBe("vercel deploy --prod --token=[redacted]");
    expect(redactSecrets("vercel --token abcd1234efgh5678 --prod")).toBe("vercel --token [redacted] --prod");
    expect(redactSecrets("mysql -u root --password=hunter2 -e 'DROP TABLE x'")).toBe("mysql -u root --password=[redacted] -e 'DROP TABLE x'");
    expect(redactSecrets("mysql -u root -phunter2 -e 'DROP TABLE x'")).toBe("mysql -u root -p[redacted] -e 'DROP TABLE x'");
    expect(redactSecrets("the token is in the vault")).toBe("the token is in the vault");
    expect(redactSecrets("git push --set-upstream origin main")).toBe("git push --set-upstream origin main");
  });

  it("redacts before cutting long input, including a private key with no end marker", () => {
    const text = `${"a ".repeat(9_000)}-----BEGIN PRIVATE KEY-----\n${"M".repeat(5000)}`;
    const out = redactSecrets(text);
    expect(out).not.toContain("MMMM");
    expect(out.length).toBeLessThanOrEqual(20_000);
  });

  it("stays fast on other adversarial shapes", () => {
    for (const evil of ["--token ".repeat(30_000), "-".repeat(100_000), "mysql -p".repeat(20_000), "-----BEGIN PRIVATE KEY-----".repeat(40_000), "a-".repeat(50_000), "token-".repeat(20_000), `${"a".repeat(200_000)}`, `${"password ".repeat(50_000)}`]) {
      const t = performance.now();
      redactSecrets(evil);
      expect(performance.now() - t).toBeLessThan(300);
    }
  });
});
