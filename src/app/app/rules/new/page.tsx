"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { RuleEditor } from "@/components/recon/rule-editor";
import { PageHeader } from "@/components/recon/ui";
import type { Scope } from "@/lib/types";

function NewRule() {
  const p = useSearchParams();
  const scope = (p.get("scope") as Scope) ?? "org";
  const projectId = p.get("projectId");
  return (
    <>
      <PageHeader
        back={
          <Link href={projectId ? `/app/projects/${projectId}` : "/app/rules"} className="hover:text-foreground">
            {projectId ? "Back to project" : "Back to org rules"}
          </Link>
        }
        title="New rule"
        description="Type it in plain words. Apply it with AI to get a clean rule and a condition for when it applies, or apply it exactly as you wrote it."
      />
      <RuleEditor mode="new" init={{ scope, projectId, topicId: p.get("topicId") ?? undefined }} />
    </>
  );
}

export default function NewRulePage() {
  return (
    <Suspense>
      <NewRule />
    </Suspense>
  );
}
