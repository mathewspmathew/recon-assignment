"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, TriangleAlert } from "lucide-react";
import { Alert, AlertContent, AlertDescription, AlertIcon, AlertTitle } from "@/components/motion/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/motion/select";
import { Switch } from "@/components/motion/switch";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/providers";
import { useCreateRule, useDraftRule, useProjects, useTopics, useUpdateRule } from "@/lib/api";
import { useRuleDraft, useSession } from "@/lib/stores";
import type { RuleWithStats, Scope } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PriorityRuler } from "./priority-ruler";
import { Btn } from "./ui";

const FIELD =
  "w-full rounded-[10px] border border-input bg-card px-3.5 py-3 text-[15px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-pine/50 focus-visible:ring-2 focus-visible:ring-pine/25";

/** Trigger words as the server stores them: lower case, trimmed, no repeats. */
const cleanWords = (words: string[]) =>
  Array.from(new Set(words.map((w) => w.toLowerCase().replace(/\s+/g, " ").trim()).filter(Boolean)));
const parseWords = (s: string) => cleanWords(s.split(","));

/** Moves the lead to the trigger-word field after a save. */
function focusTriggers() {
  const field = document.getElementById("triggers");
  field?.scrollIntoView({ behavior: "smooth", block: "center" });
  field?.focus({ preventScroll: true });
}

function Labelled({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm text-foreground">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function RuleEditor({
  mode,
  rule,
  init,
}: {
  mode: "new" | "edit";
  rule?: RuleWithStats;
  init?: { scope?: Scope; projectId?: string | null; topicId?: string };
}) {
  const router = useRouter();
  const toast = useToast();
  const user = useSession((s) => s.user);
  const topics = useTopics();
  const projects = useProjects();
  const d = useRuleDraft();
  const draft = useDraftRule();
  const create = useCreateRule();
  const update = useUpdateRule(rule?.id ?? "");
  const noteRef = useRef<HTMLInputElement>(null);

  // Load the draft store once per rule / page visit.
  useEffect(() => {
    if (mode === "edit" && rule) {
      d.reset({ scope: rule.scope, projectId: rule.projectId, topicId: rule.topicId });
      d.set({ raw: "", step: "review", title: rule.title, text: rule.text, appliesWhen: rule.appliesWhen, priority: rule.priority, triggers: (rule.triggers ?? []).join(", ") });
    } else {
      d.reset({ scope: init?.scope ?? "org", projectId: init?.projectId ?? null, topicId: init?.topicId ?? "" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, rule?.id]);

  // Default the topic to the first one once topics load.
  useEffect(() => {
    if (!d.topicId && topics.data?.length) d.set({ topicId: topics.data[0].id });
  }, [topics.data, d]);

  const projectName = projects.data?.find((p) => p.id === d.projectId)?.name;
  const canDraft = d.raw.trim().length > 0 && d.topicId && (d.scope === "org" || d.projectId);

  const askAi = () =>
    draft.mutate(
      { raw: d.raw, topicId: d.topicId, scope: d.scope, projectId: d.projectId },
      {
        onSuccess: (res) => d.acceptAi(res),
        onError: (e) => toast({ title: e.message, status: "error" }),
      },
    );

  const saved = (r: RuleWithStats, verb: string) => {
    toast({ title: `${verb} rule #${r.number}`, description: r.title, status: "success" });
    router.push(`/app/rules/${r.id}`);
  };

  // "Apply as written" skips the review step, so say which words Recon picked and offer to edit them.
  const savedAsWritten = (r: RuleWithStats) => {
    const words = r.triggers ?? [];
    toast({
      title: `Applied rule #${r.number}`,
      description: words.length
        ? `Recon checks prompts that mention: ${words.slice(0, 6).join(", ")}${words.length > 6 ? "…" : ""}. Add the ways people really ask.`
        : "Recon found no trigger words, so it checks every typed prompt against this rule.",
      status: "success",
      action: { label: "Edit trigger words", onClick: () => focusTriggers() },
      duration: 10_000,
    });
    router.push(`/app/rules/${r.id}`);
  };

  // In edit mode: did the wording change (a new version), or only the trigger words?
  const contentChanged =
    mode === "edit" && !!rule && (d.title !== rule.title || d.text !== rule.text || d.appliesWhen !== rule.appliesWhen || d.priority !== rule.priority);
  const triggersChanged = mode === "edit" && !!rule && parseWords(d.triggers).join("\n") !== cleanWords(rule.triggers ?? []).join("\n");
  const onlyTriggers = mode === "edit" && !contentChanged && triggersChanged;

  const applyAsWritten = () => {
    if (!user) return;
    if (mode === "edit" && rule) {
      update.mutate(
        { text: d.raw, title: d.raw.split(/[.!?]/)[0].slice(0, 80), priority: d.priority, source: "as-written", editedBy: user.name, note: noteRef.current?.value },
        { onSuccess: (r) => saved(r, "Updated"), onError: (e) => toast({ title: e.message, status: "error" }) },
      );
      return;
    }
    create.mutate(
      {
        scope: d.scope,
        projectId: d.projectId,
        topicId: d.topicId,
        title: "",
        text: d.raw,
        appliesWhen: "",
        priority: d.priority,
        source: "as-written",
        createdBy: user.name,
      },
      { onSuccess: savedAsWritten, onError: (e) => toast({ title: e.message, status: "error" }) },
    );
  };

  const applyReviewed = () => {
    if (!user) return;
    const triggers = parseWords(d.triggers);
    const payload = { title: d.title, text: d.text, appliesWhen: d.appliesWhen, priority: d.priority, triggers };
    if (mode === "edit" && rule) {
      update.mutate(
        { ...payload, topicId: d.topicId, source: d.ai ? "ai" : rule.source, editedBy: user.name, note: noteRef.current?.value },
        {
          onSuccess: (r) =>
            onlyTriggers
              ? toast({ title: `Saved trigger words for rule #${r.number}`, description: "The rule's wording and version are unchanged.", status: "success" })
              : saved(r, "Updated"),
          onError: (e) => toast({ title: e.message, status: "error" }),
        },
      );
      return;
    }
    create.mutate(
      { ...payload, scope: d.scope, projectId: d.projectId, topicId: d.topicId, source: "ai", createdBy: user.name },
      { onSuccess: (r) => saved(r, "Applied"), onError: (e) => toast({ title: e.message, status: "error" }) },
    );
  };

  const busy = create.isPending || update.isPending;

  return (
    <div className="flex flex-col gap-6">
      {/* Where the rule lives */}
      <div className="flex flex-wrap items-end gap-4">
        {mode === "new" ? (
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm text-foreground">Applies to</legend>
            <div className="flex gap-1 rounded-[10px] bg-muted p-1">
              {(["org", "project"] as Scope[]).map((s) => (
                <label
                  key={s}
                  className={cn(
                    "cursor-pointer rounded-lg px-4 py-1.5 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-pine/40",
                    d.scope === s ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                  )}
                >
                  <input
                    type="radio"
                    name="scope"
                    className="sr-only"
                    checked={d.scope === s}
                    onChange={() => d.set({ scope: s, projectId: s === "org" ? null : (d.projectId ?? projects.data?.[0]?.id ?? null) })}
                  />
                  {s === "org" ? "Whole organisation" : "One project"}
                </label>
              ))}
            </div>
          </fieldset>
        ) : (
          <p className="text-sm text-muted-foreground">
            Applies to {rule?.scope === "org" ? "the whole organisation" : <span className="text-foreground">{projectName}</span>}
          </p>
        )}

        {mode === "new" && d.scope === "project" && (
          <div className="w-56">
            <p className="mb-1.5 text-sm text-foreground">Project</p>
            <Select value={d.projectId ?? ""} onValueChange={(v) => d.set({ projectId: v })}>
              <SelectTrigger>
                <SelectValue placeholder="Pick a project" />
              </SelectTrigger>
              <SelectContent>
                {(projects.data ?? []).map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="w-52">
          <p className="mb-1.5 text-sm text-foreground">Topic</p>
          <Select value={d.topicId} onValueChange={(v) => d.set({ topicId: v })}>
            <SelectTrigger>
              <SelectValue placeholder="Pick a topic" />
            </SelectTrigger>
            <SelectContent>
              {(topics.data ?? []).map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Step 1: plain words */}
      {d.step === "write" && (
        <Labelled
          id="raw"
          label="Write the rule in your own words"
          hint="Say it the way you would to a colleague who is about to get it wrong. Recon can tidy it up and work out when it applies."
        >
          <Textarea
            id="raw"
            value={d.raw}
            onChange={(e) => d.set({ raw: e.target.value })}
            placeholder="no friday releases unless oncall says ok"
            className={cn(FIELD, "min-h-32 text-[17px]")}
          />
        </Labelled>
      )}

      {/* Step 2: compare and adjust */}
      {d.step === "review" && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div className="flex flex-col gap-2">
            {mode === "new" ? (
              <>
                <p className="text-sm text-muted-foreground">Your words</p>
                <div className="rounded-xl bg-muted px-4 py-3 text-[15px] leading-relaxed text-muted-foreground">{d.raw}</div>
              </>
            ) : (
              <Labelled
                id="rewrite"
                label="Say it differently"
                hint="Optional. Write the change in plain words, then press Rewrite with AI. Or edit Recon's version directly."
              >
                <Textarea
                  id="rewrite"
                  value={d.raw}
                  onChange={(e) => d.set({ raw: e.target.value })}
                  placeholder="friday releases need on-call sign-off, and hotfixes for a live incident can go with the incident lead's ok"
                  className={cn(FIELD, "min-h-32 text-sm")}
                />
              </Labelled>
            )}
          </div>

          <div className="flex flex-col gap-4 rounded-2xl border border-sage bg-mist/40 p-5">
            <p className="flex items-center gap-2 text-sm text-pine">
              {d.ai ? <Sparkles className="h-4 w-4" /> : null}
              {d.ai ? "Recon's version. Edit anything before you apply it." : "The rule as Recon reads it"}
            </p>
            <Labelled id="title" label="Name">
              <input id="title" value={d.title} onChange={(e) => d.set({ title: e.target.value })} className={FIELD} />
            </Labelled>
            <Labelled id="text" label="Rule">
              <Textarea id="text" value={d.text} onChange={(e) => d.set({ text: e.target.value })} className={cn(FIELD, "min-h-24")} />
            </Labelled>
            <Labelled
              id="when"
              label="Applies when"
              hint="A condition, not a topic. Recon checks every request against this line to decide if the rule is relevant."
            >
              <Textarea id="when" value={d.appliesWhen} onChange={(e) => d.set({ appliesWhen: e.target.value })} className={cn(FIELD, "min-h-16")} />
            </Labelled>
            <Labelled
              id="triggers"
              label="Trigger words"
              hint="Comma-separated. Recon runs the full check on a typed prompt only when one of these words (or a release word like deploy or merge) appears, or the prompt is very short. Add the ways people really ask, file paths and service names. Before a merge or deploy, Recon always checks."
            >
              <input
                id="triggers"
                value={d.triggers}
                onChange={(e) => d.set({ triggers: e.target.value })}
                placeholder="legal/, terms of service, contract"
                className={FIELD}
              />
            </Labelled>
          </div>
        </div>
      )}

      {d.step === "review" && d.ai && d.ai.warnings.length > 0 && (
        <Alert variant="warning">
          <AlertIcon>
            <TriangleAlert className="h-4 w-4" />
          </AlertIcon>
          <AlertContent>
            <AlertTitle>Worth a second look</AlertTitle>
            <AlertDescription>
              <ul className="mt-1 list-disc pl-4">
                {d.ai.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </AlertDescription>
          </AlertContent>
        </Alert>
      )}

      <PriorityRuler value={d.priority} onChange={(v) => d.set({ priority: v })} />

      {mode === "edit" && rule && (
        <div className="flex flex-wrap items-center gap-6">
          <Switch
            checked={rule.active}
            onCheckedChange={(v) =>
              update.mutate(
                { active: v, editedBy: user?.name },
                { onSuccess: () => toast({ title: v ? "Rule switched on" : "Rule switched off", status: "success" }) },
              )
            }
            label={rule.active ? "On: Recon checks requests against this rule" : "Off: Recon ignores this rule"}
          />
          <label className="flex min-w-64 flex-1 flex-col gap-1 text-sm">
            <span className="text-foreground">What changed?</span>
            <input ref={noteRef} placeholder="Shown in the version history" className={cn(FIELD, "py-2")} />
          </label>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-5">
        {d.step === "write" ? (
          <>
            <Btn onClick={askAi} disabled={!canDraft || draft.isPending}>
              <Sparkles className="h-4 w-4" />
              {draft.isPending ? "Drafting…" : "Apply with AI"}
            </Btn>
            <Btn variant="secondary" onClick={applyAsWritten} disabled={!canDraft || busy}>
              Apply as written
            </Btn>
            <p className="text-sm text-muted-foreground">
              As written, Recon matches on your exact words, with no separate condition.
            </p>
          </>
        ) : (
          <>
            <Btn onClick={applyReviewed} disabled={!d.text.trim() || busy}>
              {busy ? "Applying…" : onlyTriggers ? "Save trigger words" : mode === "edit" ? `Save as version ${(rule?.version ?? 0) + 1}` : "Apply rule"}
            </Btn>
            <Btn variant="secondary" onClick={askAi} disabled={!d.raw.trim() || draft.isPending}>
              <Sparkles className="h-4 w-4" />
              {draft.isPending ? "Drafting…" : mode === "edit" ? "Rewrite with AI" : "Redraft"}
            </Btn>
            {mode === "new" && (
              <Btn variant="ghost" onClick={() => d.set({ step: "write", ai: null })}>
                Back to my words
              </Btn>
            )}
          </>
        )}
      </div>
    </div>
  );
}
