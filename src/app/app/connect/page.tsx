"use client";

import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/motion/select";
import { ConnectPanel } from "@/components/recon/connect-panel";
import { PageHeader } from "@/components/recon/ui";
import { useProjects } from "@/lib/api";

export default function ConnectPage() {
  const projects = useProjects();
  const [chosen, setProjectId] = useState("");
  const projectId = chosen || projects.data?.[0]?.id || "";

  return (
    <>
      <PageHeader
        title="Connect your AI tool"
        description="Recon runs as an MCP server. Add it to Claude Code, Cursor or Codex, and the AI checks Northwind's rules before it acts."
        actions={
          <div className="w-60">
            <Select value={projectId} onValueChange={setProjectId}>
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
        }
      />
      {projectId && <ConnectPanel key={projectId} projectId={projectId} />}
    </>
  );
}
