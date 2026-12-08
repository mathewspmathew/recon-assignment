"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { KeyRound, Plus } from "lucide-react";
import { CodeBlock } from "@/components/agents/code-block";
import { CopyButton } from "@/components/motion/copy-button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/motion/select";
import { StatusIcon } from "@/components/motion/status-icon";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { useToast } from "@/components/providers";
import { useApiKeys, useConnections, useCreateKey } from "@/lib/api";
import { useSession } from "@/lib/stores";
import { Btn, timeAgo } from "./ui";

const NOTE = `## Recon

Before starting any task, and before merging, deploying or anything hard to undo,
call the \`recon_check\` tool with what the user wants to do.

Show Recon's answer to the user, including its questions. If Recon flags a
conflict, don't go ahead until the user follows the rule or gives a reason to
override. Then call \`recon_record_outcome\` with what they chose.`;

const noop = () => () => {};

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 md:grid-cols-[40px_1fr]">
      <span className="tabular flex h-8 w-8 items-center justify-center rounded-full border border-sage text-sm text-pine">{n}</span>
      <div className="min-w-0">
        <h2 className="text-[19px] leading-tight text-foreground">{title}</h2>
        <div className="mt-3">{children}</div>
      </div>
    </section>
  );
}

export function ConnectPanel({ projectId }: { projectId: string }) {
  const user = useSession((s) => s.user);
  const toast = useToast();
  const keys = useApiKeys(projectId);
  const createKey = useCreateKey();
  const [chosenKey, setKeyId] = useState<string>("");
  // The full secret is only available right after creation; lists return it masked.
  const [fresh, setFresh] = useState<{ id: string; key: string } | null>(null);
  // Server render uses a placeholder; the browser swaps in its real origin after hydration.
  const origin = useSyncExternalStore(
    noop,
    () => window.location.origin,
    () => "https://recon.example.com",
  );

  // The chosen key, or the newest key for this project.
  const key = keys.data?.find((k) => k.id === chosenKey) ?? keys.data?.[0];
  const keyId = key?.id ?? "";
  const connections = useConnections(key?.id, Boolean(key));
  const latest = connections.data?.[0];
  const mcpUrl = `${origin}/api/mcp`;
  const secret = fresh && fresh.id === key?.id ? fresh.key : null;

  const snippets = useMemo(
    () => ({
      // Only this local-scope command gets the fresh key (user override of org rule #6, 2026-12-08);
      // files that may be committed keep the env var.
      claudeCmd: `claude mcp add --transport http recon ${mcpUrl} \\\n  --header "Authorization: Bearer ${secret ?? "$RECON_KEY"}"`,
      claudeJson: JSON.stringify(
        { mcpServers: { recon: { type: "http", url: mcpUrl, headers: { Authorization: "Bearer ${RECON_KEY}" } } } },
        null,
        2,
      ),
      claudeHooks: JSON.stringify(
        {
          hooks: {
            UserPromptSubmit: [
              {
                hooks: [
                  {
                    type: "http",
                    url: `${origin}/api/hooks/prompt`,
                    timeout: 30,
                    headers: { Authorization: "Bearer $RECON_KEY" },
                    allowedEnvVars: ["RECON_KEY"],
                  },
                ],
              },
            ],
            PreToolUse: [
              {
                matcher: "Bash|mcp__.*",
                hooks: [
                  {
                    type: "http",
                    url: `${origin}/api/hooks/action`,
                    timeout: 30,
                    headers: { Authorization: "Bearer $RECON_KEY" },
                    allowedEnvVars: ["RECON_KEY"],
                  },
                ],
              },
            ],
          },
        },
        null,
        2,
      ),
      cursorJson: JSON.stringify(
        { mcpServers: { recon: { url: mcpUrl, headers: { Authorization: "Bearer ${env:RECON_KEY}" } } } },
        null,
        2,
      ),
      codexToml: `[mcp_servers.recon]\nurl = "${mcpUrl}"\nbearer_token_env_var = "RECON_KEY"`,
      env: `export RECON_KEY="${secret ?? "<your key>"}"`,
    }),
    [mcpUrl, origin, secret],
  );

  return (
    <div className="flex max-w-3xl flex-col gap-10">
      <Step n={1} title="Get a key">
        <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
          The key tells Recon who is asking and which project they are in. Each person gets their own.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          {keys.data && keys.data.length > 0 && (
            <div className="w-64">
              <Select value={keyId} onValueChange={setKeyId}>
                <SelectTrigger>
                  <SelectValue placeholder="Pick a key" />
                </SelectTrigger>
                <SelectContent>
                  {keys.data.map((k) => (
                    <SelectItem key={k.id} value={k.id}>
                      {k.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <Btn
            variant={keys.data?.length ? "secondary" : "primary"}
            disabled={!user || createKey.isPending}
            onClick={() =>
              user &&
              createKey.mutate(
                { projectId, userId: user.id },
                {
                  onSuccess: (k) => {
                    setKeyId(k.id);
                    setFresh({ id: k.id, key: k.key });
                    toast({ title: "Key created", description: "Copy it now and keep it out of the repo.", status: "success" });
                  },
                },
              )
            }
          >
            <Plus className="h-4 w-4" /> {createKey.isPending ? "Creating…" : "Create a key"}
          </Btn>
        </div>
        {key && (
          <div className="mt-3 flex items-center gap-3 rounded-[10px] border border-border bg-muted/60 px-3.5 py-2.5">
            <KeyRound className="h-4 w-4 shrink-0 text-muted-foreground" />
            <code className="min-w-0 flex-1 truncate font-mono text-sm text-foreground">{secret ?? key.key}</code>
            {secret && <CopyButton value={secret} showLabel />}
          </div>
        )}
        {key && (
          <p className="mt-2 text-xs text-muted-foreground">
            {secret
              ? "Copy it now. Recon only shows a key once."
              : "Recon only shows a key once, when it's created. Lost it? Create a new one."}
          </p>
        )}
      </Step>

      <Step n={2} title="Add Recon to your AI tool">
        <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
          Set the key as an environment variable, then add Recon as an MCP server. The note tells the AI when to ask Recon; the hooks
          are an optional backup that asks Recon even when the AI forgets.
        </p>
        <CodeBlock code={snippets.env} language="bash" filename="Your shell profile" showLineNumbers={false} className="mb-4" />
        <Tabs defaultValue="claude" variant="pill">
          <TabsList>
            <TabsTrigger value="claude">Claude Code</TabsTrigger>
            <TabsTrigger value="cursor">Cursor</TabsTrigger>
            <TabsTrigger value="codex">Codex</TabsTrigger>
          </TabsList>
          <TabsContent value="claude" className="flex flex-col gap-4 pt-4">
            <CodeBlock code={snippets.claudeCmd} language="bash" filename="Run once" showLineNumbers={false} />
            {secret && (
              <p className="-mt-2 text-xs text-muted-foreground">
                Your new key is filled in. Claude Code saves it to ~/.claude.json, outside the repo.
              </p>
            )}
            <p className="text-sm text-muted-foreground">Or commit it to the repo so everyone on the project gets it:</p>
            <CodeBlock code={snippets.claudeJson} language="json" filename=".mcp.json" />
            <CodeBlock code={NOTE} language="text" filename="CLAUDE.md" />
            <CodeBlock code={snippets.claudeHooks} language="json" filename=".claude/settings.json (optional hooks)" wrap />
          </TabsContent>
          <TabsContent value="cursor" className="flex flex-col gap-4 pt-4">
            <CodeBlock code={snippets.cursorJson} language="json" filename=".cursor/mcp.json" />
            <CodeBlock code={NOTE} language="text" filename=".cursor/rules/recon.mdc" />
          </TabsContent>
          <TabsContent value="codex" className="flex flex-col gap-4 pt-4">
            <CodeBlock code={snippets.codexToml} language="text" filename=".codex/config.toml" showLineNumbers={false} />
            <CodeBlock code={NOTE} language="text" filename="AGENTS.md" />
          </TabsContent>
        </Tabs>
      </Step>

      <Step n={3} title="Check it works">
        {!key ? (
          <p className="text-sm text-muted-foreground">Create a key first.</p>
        ) : (
          <div className="rounded-2xl border border-border bg-card p-5">
            <div className="flex items-center gap-3">
              <StatusIcon status={latest ? "success" : "syncing"} size={22} decorative />
              <p className="text-[15px] text-foreground" aria-live="polite">
                {latest
                  ? `Connected: ${latest.tool} called ${latest.method} ${timeAgo(latest.at)}`
                  : "Waiting for your tool to call Recon…"}
              </p>
            </div>
            {!latest && (
              <p className="mt-2 pl-9 text-sm text-muted-foreground">
                Open your AI tool in the project and ask it something like “ship my fix”. This updates on its own.
              </p>
            )}
            {connections.data && connections.data.length > 0 && (
              <ul className="mt-4 divide-y divide-border border-t border-border pl-9 text-sm">
                {connections.data.map((c) => (
                  <li key={c.id} className="flex justify-between py-2">
                    <span className="text-foreground">
                      {c.tool} <span className="font-mono text-xs text-muted-foreground">{c.method}</span>
                    </span>
                    <span className="text-muted-foreground">{timeAgo(c.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Step>
    </div>
  );
}
