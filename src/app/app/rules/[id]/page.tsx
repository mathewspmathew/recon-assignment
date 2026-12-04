"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useParams } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { CheckDrawer } from "@/components/recon/check-drawer";
import { RuleEditor } from "@/components/recon/rule-editor";
import { EmptyState, OutcomeBadge, PageHeader, PriorityBadge, ScopeTag, timeAgo } from "@/components/recon/ui";
import { useRule } from "@/lib/api";
import { useLogUi } from "@/lib/stores";
import { cn } from "@/lib/utils";

function RuleDetail() {
  const { id } = useParams<{ id: string }>();
  const q = useRule(id);
  const openCheck = useLogUi((s) => s.openCheck);

  if (q.isLoading) return <div className="h-96 animate-pulse rounded-2xl bg-muted" />;
  if (q.error || !q.data)
    return <EmptyState title="This rule doesn't exist" body="It may have been removed, or the link is wrong." />;

  const { rule, violations } = q.data;
  const backHref = rule.scope === "project" ? `/app/projects/${rule.projectId}` : "/app/rules";

  return (
    <>
      <PageHeader
        back={
          <Link href={backHref} className="hover:text-foreground">
            {rule.scope === "project" ? `Back to ${rule.projectName}` : "Back to org rules"}
          </Link>
        }
        title={`#${rule.number} ${rule.title}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <ScopeTag scope={rule.scope} projectName={rule.projectName} />
            <PriorityBadge priority={rule.priority} showBand />
            <span>
              {rule.topicName}, version {rule.version}, {rule.source === "ai" ? "drafted with AI" : "applied as written"} by {rule.createdBy}
            </span>
          </span>
        }
      />

      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_340px]">
        <RuleEditor mode="edit" rule={rule} />

        <aside className="min-w-0">
          <Tabs defaultValue="versions" variant="underline">
            <TabsList>
              <TabsTrigger value="versions">Versions</TabsTrigger>
              <TabsTrigger value="violations">Violations {violations.length > 0 ? `(${violations.length})` : ""}</TabsTrigger>
            </TabsList>

            <TabsContent value="versions" className="pt-5">
              <ol className="relative flex flex-col gap-5 border-l border-sage pl-5">
                {[...rule.versions].reverse().map((v) => (
                  <li key={v.version} className="relative">
                    <span
                      className={cn(
                        "absolute -left-[26px] top-1 h-3 w-3 rounded-full border-2 border-background",
                        v.version === rule.version ? "bg-pine" : "bg-sage",
                      )}
                    />
                    <p className="text-sm text-foreground">
                      Version {v.version}
                      {v.version === rule.version && <span className="ml-2 text-xs text-pine">current</span>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {v.editedBy}, {timeAgo(v.editedAt)}, priority {v.priority}
                    </p>
                    <p className="mt-1.5 text-sm leading-relaxed text-foreground">{v.text}</p>
                    {v.note && <p className="mt-1 text-xs text-muted-foreground">{v.note}</p>}
                  </li>
                ))}
              </ol>
            </TabsContent>

            <TabsContent value="violations" className="pt-5">
              {violations.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nobody has run into this rule yet.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {violations.map((v) => (
                    <li key={v.id}>
                      <button
                        type="button"
                        onClick={() => openCheck(v.checkId)}
                        className="w-full rounded-xl border border-border p-3 text-left transition-colors hover:bg-mist/50"
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-sm text-foreground">{v.userName}</span>
                          <OutcomeBadge outcome={v.outcome} />
                        </span>
                        <span className="mt-1 line-clamp-2 block text-sm text-muted-foreground">“{v.prompt}”</span>
                        <span className="mt-1 block text-xs text-muted-foreground">
                          {timeAgo(v.createdAt)}, against version {v.ruleVersion}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>
          </Tabs>
        </aside>
      </div>
      <CheckDrawer />
    </>
  );
}

export default function RulePage() {
  return (
    <Suspense>
      <RuleDetail />
    </Suspense>
  );
}
