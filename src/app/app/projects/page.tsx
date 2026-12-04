"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/motion/input";
import { useToast } from "@/components/providers";
import { Btn, PageHeader } from "@/components/recon/ui";
import { useCreateProject, useMembers, useProjects } from "@/lib/api";
import { useSession } from "@/lib/stores";

export default function ProjectsPage() {
  const projects = useProjects();
  const members = useMembers();
  const create = useCreateProject();
  const user = useSession((s) => s.user);
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  const memberName = (id: string) => members.data?.find((m) => m.id === id)?.name.split(" ")[0];

  return (
    <>
      <PageHeader
        title="Projects"
        description="A project is usually one repo or one team. Its own rules sit on top of the org rules, and each project gets its own keys for connecting AI tools."
        actions={
          <Btn onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> New project
          </Btn>
        }
      />

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {projects.isLoading && [0, 1, 2].map((i) => <li key={i} className="h-44 animate-pulse rounded-2xl bg-muted" />)}
        {(projects.data ?? []).map((p) => (
          <li key={p.id}>
            <Link
              href={`/app/projects/${p.id}`}
              className="group flex h-full flex-col rounded-2xl border border-border bg-card p-5 transition-colors hover:border-sage"
            >
              <p className="text-[19px] leading-snug text-foreground">{p.name}</p>
              <p className="mt-1.5 flex-1 text-sm leading-relaxed text-muted-foreground">{p.description || "No description yet."}</p>
              <dl className="mt-5 grid grid-cols-3 gap-2 border-t border-border pt-4 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Rules</dt>
                  <dd className="tabular mt-0.5 text-foreground">{p.ruleCount}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">This week</dt>
                  <dd className={p.violationsThisWeek ? "tabular mt-0.5 text-stop" : "tabular mt-0.5 text-foreground"}>
                    {p.violationsThisWeek} violation{p.violationsThisWeek === 1 ? "" : "s"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">People</dt>
                  <dd className="mt-0.5 truncate text-foreground">{p.memberIds.map(memberName).filter(Boolean).join(", ") || "—"}</dd>
                </div>
              </dl>
            </Link>
          </li>
        ))}
      </ul>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New project</DialogTitle>
            <DialogDescription>Give it the name people use for the repo or team.</DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!user) return;
              create.mutate(
                { name, description, userId: user.id },
                {
                  onSuccess: (p) => {
                    toast({ title: `Created ${p.name}`, status: "success" });
                    setOpen(false);
                    setName("");
                    setDescription("");
                  },
                  onError: (err) => toast({ title: err.message, status: "error" }),
                },
              );
            }}
          >
            <Input label="Name" value={name} onChange={setName} placeholder="Mobile app" />
            <Input label="What it is" value={description} onChange={setDescription} placeholder="The iOS and Android apps" />
            <Btn type="submit" disabled={!name.trim() || create.isPending}>
              {create.isPending ? "Creating…" : "Create project"}
            </Btn>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
