"use client";

import { RuleList } from "@/components/recon/rule-list";
import { PageHeader } from "@/components/recon/ui";

export default function OrgRulesPage() {
  return (
    <>
      <PageHeader
        title="Org rules"
        description="These apply to every project at Northwind. Each one says what to do and when it applies, and its priority decides how firmly Recon holds to it."
      />
      <RuleList scope="org" />
    </>
  );
}
