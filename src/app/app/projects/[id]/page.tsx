"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useParams } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/motion/tabs";
import { CheckDrawer } from "@/components/recon/check-drawer";
import { ConnectPanel } from "@/components/recon/connect-panel";
import { RuleList, RuleRow } from "@/components/recon/rule-list";
import { EmptyState, PageHeader } from "@/components/recon/ui";
import { ViolationsTable } from "@/components/recon/violations-table";
import { useProject, useRules, useViolations } from "@/lib/api";
import { cn } from "@/lib/utils";

function OrgRulesHere() {
  const [open, setOpen] = useState(false);
  const org = useRules({ scope: "org" });
  const active = (org.data ?? []).filter((r) => r.active);
  return (
    <section className="mt-10 rounded-xl border border-border">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-5 py-4 text-left"
      >
        <span>
          <span className="block text-[15px] text-foreground">Org rules that also apply here</span>
          <span className="block text-sm text-muted-foreground">
            {active.length} rules from the whole organisation. Edit them on the Org rules page.
          </span>
        </span>
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul className="divide-y divide-border border-t border-border">
          {active.map((r) => (
            <li key={r.id}>
              <RuleRow rule={r} readOnly />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const project = useProject(id);
  const violations = useViolations({ projectId: id });

  if (project.isLoading) return <div className="h-96 animate-pulse rounded-2xl bg-muted" />;
  if (!project.data) return <EmptyState title="This project doesn't exist" body="It may have been removed, or the link is wrong." />;

  const p = project.data;
  return (
    <>
      <PageHeader
        back={
          <Link href="/app/projects" className="hover:text-foreground">
            Back to projects
          </Link>
        }
        title={p.name}
        description={
          <>
            {p.description} <span className="text-foreground">{p.members.map((m) => m.name.split(" ")[0]).join(", ")}</span>
          </>
        }
      />

      <Tabs defaultValue="rules" variant="underline">
        <TabsList>
          <TabsTrigger value="rules">Rules</TabsTrigger>
          <TabsTrigger value="violations">Violations {violations.data?.length ? `(${violations.data.length})` : ""}</TabsTrigger>
          <TabsTrigger value="connect">Connect</TabsTrigger>
        </TabsList>

        <TabsContent value="rules" className="pt-6">
          <RuleList scope="project" projectId={p.id} />
          <OrgRulesHere />
        </TabsContent>

        <TabsContent value="violations" className="pt-6">
          <ViolationsTable rows={violations.data ?? []} loading={violations.isLoading} hideProject />
        </TabsContent>

        <TabsContent value="connect" className="pt-6">
          <ConnectPanel projectId={p.id} />
        </TabsContent>
      </Tabs>
      <CheckDrawer />
    </>
  );
}

export default function ProjectPage() {
  return (
    <Suspense>
      <ProjectDetail />
    </Suspense>
  );
}
