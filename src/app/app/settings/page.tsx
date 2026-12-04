"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/components/providers";
import { Btn, PageHeader } from "@/components/recon/ui";
import { useMembers, useResetDemo, useSetOnCall, useSettings } from "@/lib/api";
import { BAND_CLASS, BANDS } from "@/lib/priority";
import type { Band } from "@/lib/types";
import { cn } from "@/lib/utils";

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-6 border-t border-border py-8 md:grid-cols-[260px_1fr]">
      <div>
        <h2 className="text-[19px]">{title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

export default function SettingsPage() {
  const settings = useSettings();
  const members = useMembers();
  const setOnCall = useSetOnCall();
  const reset = useResetDemo();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);

  return (
    <>
      <PageHeader title="Settings" description={`Organisation settings for ${settings.data?.orgName ?? "Northwind"}.`} />

      <Section title="People and on-call" description="Rules can refer to whoever is on call. Change it here when the rota moves.">
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {(members.data ?? []).map((m) => (
            <li key={m.id} className="flex items-center gap-4 px-4 py-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mist text-xs text-pine">
                {m.name.split(" ").map((p) => p[0]).join("")}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-foreground">{m.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {m.title}, {m.email}
                </span>
              </span>
              <span className="hidden text-xs text-muted-foreground sm:block">{m.role === "lead" ? "Tech lead" : "Engineer"}</span>
              {m.onCall ? (
                <span className="rounded-md bg-pine px-2 py-1 text-xs text-white">On call</span>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setOnCall.mutate(m.id, { onSuccess: () => toast({ title: `${m.name} is now on call`, status: "success" }) })
                  }
                  className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  Make on call
                </button>
              )}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Priority bands" description="What each priority makes Recon do when a request conflicts with a rule.">
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {(Object.keys(BANDS) as Band[]).map((b) => (
            <li key={b} className="rounded-xl border border-border p-4">
              <span className={cn("inline-flex rounded-md px-2 py-0.5 text-xs", BAND_CLASS[b].soft)}>
                {BANDS[b].label} {BANDS[b].range}
              </span>
              <p className="mt-2 text-sm leading-relaxed text-foreground">{BANDS[b].does}.</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Model" description="The model Recon uses to draft rules and check requests.">
        <p className="rounded-[10px] border border-border bg-muted/60 px-3.5 py-2.5 font-mono text-sm text-foreground">
          {settings.data?.model ?? "…"}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          This preview matches rules on keywords. The model takes over in the next build, with the same screens.
        </p>
      </Section>

      <Section title="Demo data" description="Put the Northwind rules, people and log back the way they started.">
        <Btn variant="secondary" onClick={() => setConfirm(true)}>
          Reset demo data
        </Btn>
      </Section>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset demo data?</DialogTitle>
            <DialogDescription>Rules, checks and keys you added will be removed. This can&apos;t be undone.</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Btn variant="ghost" onClick={() => setConfirm(false)}>
              Keep my data
            </Btn>
            <Btn
              onClick={() =>
                reset.mutate(undefined, {
                  onSuccess: () => {
                    setConfirm(false);
                    toast({ title: "Demo data reset", status: "success" });
                  },
                })
              }
              disabled={reset.isPending}
            >
              {reset.isPending ? "Resetting…" : "Reset demo data"}
            </Btn>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
