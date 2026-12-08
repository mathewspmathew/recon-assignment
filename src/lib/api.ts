"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  ApiKey,
  Check,
  Connection,
  Member,
  Project,
  ProjectSummary,
  Role,
  RuleDraft,
  RuleWithStats,
  SaveRuleInput,
  Scope,
  Settings,
  Stats,
  Tool,
  Topic,
  ViolationQuery,
  ViolationRow,
} from "./types";
import { useSession } from "./stores";

export type { ProjectSummary, SaveRuleInput, ViolationQuery };

export class ApiError extends Error {}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const passcode = useSession.getState().passcode;
  const res = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...(passcode ? { "x-recon-passcode": passcode } : {}), ...(init?.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? `Request failed (${res.status}).`);
  return data as T;
}

const post = <T,>(url: string, payload: unknown) => request<T>(url, { method: "POST", body: JSON.stringify(payload) });
const patch = <T,>(url: string, payload: unknown) => request<T>(url, { method: "PATCH", body: JSON.stringify(payload) });

function qs(params: Record<string, string | number | null | undefined | boolean>) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "" && v !== false) s.set(k, String(v));
  const str = s.toString();
  return str ? `?${str}` : "";
}

export const keys = {
  members: ["members"] as const,
  topics: ["topics"] as const,
  projects: ["projects"] as const,
  project: (id: string) => ["projects", id] as const,
  rules: (p: object) => ["rules", p] as const,
  rule: (id: string) => ["rule", id] as const,
  violations: (p: object) => ["violations", p] as const,
  checks: (p: object) => ["checks", p] as const,
  check: (id: string) => ["check", id] as const,
  stats: ["stats"] as const,
  settings: ["settings"] as const,
  apiKeys: (projectId?: string) => ["keys", projectId ?? "all"] as const,
  connections: (keyId?: string) => ["connections", keyId ?? "all"] as const,
};

/* ---------- reads ---------- */

export const useMembers = () => useQuery({ queryKey: keys.members, queryFn: () => request<Member[]>("/api/members") });
export const useTopics = () => useQuery({ queryKey: keys.topics, queryFn: () => request<Topic[]>("/api/topics") });
export const usePasscodeInfo = () =>
  useQuery({ queryKey: ["passcode"], queryFn: () => request<{ required: boolean }>("/api/passcode"), staleTime: Infinity });
export const checkPasscode = (passcode: string) => post<{ ok: true }>("/api/passcode", { passcode });

export const useSettings = () => useQuery({ queryKey: keys.settings, queryFn: () => request<Settings>("/api/settings") });
export const useStats = () => useQuery({ queryKey: keys.stats, queryFn: () => request<Stats>("/api/stats") });

export const useProjects = () => useQuery({ queryKey: keys.projects, queryFn: () => request<ProjectSummary[]>("/api/projects") });
export const useProject = (id: string) =>
  useQuery({
    queryKey: keys.project(id),
    queryFn: () => request<Project & { members: Member[] }>(`/api/projects/${id}`),
    enabled: Boolean(id),
  });

export type RuleQuery = { scope?: Scope; projectId?: string; topicId?: string; includeOrg?: boolean };
export const useRules = (p: RuleQuery) =>
  useQuery({ queryKey: keys.rules(p), queryFn: () => request<RuleWithStats[]>(`/api/rules${qs({ ...p, includeOrg: p.includeOrg ? 1 : undefined })}`) });

export const useRule = (id: string | undefined) =>
  useQuery({
    queryKey: keys.rule(id ?? ""),
    queryFn: () => request<{ rule: RuleWithStats; violations: ViolationRow[] }>(`/api/rules/${id}`),
    enabled: Boolean(id),
  });

export const useViolations = (p: ViolationQuery) =>
  useQuery({ queryKey: keys.violations(p), queryFn: () => request<ViolationRow[]>(`/api/checks${qs({ view: "violations", ...p })}`) });

export const useChecks = (p: { projectId?: string; user?: string }) =>
  useQuery({ queryKey: keys.checks(p), queryFn: () => request<Check[]>(`/api/checks${qs({ view: "all", ...p })}`) });

export const useCheck = (id: string | null) =>
  useQuery({ queryKey: keys.check(id ?? ""), queryFn: () => request<Check>(`/api/checks/${id}`), enabled: Boolean(id) });

export const useApiKeys = (projectId?: string) =>
  useQuery({ queryKey: keys.apiKeys(projectId), queryFn: () => request<ApiKey[]>(`/api/keys${qs({ projectId })}`) });

/** Polls while the Connect page waits for the first MCP call. */
export const useConnections = (keyId?: string, poll = false) =>
  useQuery({
    queryKey: keys.connections(keyId),
    queryFn: () => request<Connection[]>(`/api/connections${qs({ keyId })}`),
    enabled: Boolean(keyId),
    refetchInterval: poll ? 3000 : false,
  });

/* ---------- writes ---------- */

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { name: string; email: string; role: Role }) => post<Member>("/api/members", p),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.members }),
  });
}

export function useSetOnCall() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => patch<Member>(`/api/members/${id}`, { onCall: true }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.members }),
  });
}

export function useDraftRule() {
  return useMutation({
    mutationFn: (p: { raw: string; topicId: string; scope: Scope; projectId: string | null }) => post<RuleDraft>("/api/rules/draft", p),
  });
}


export function useCreateRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: SaveRuleInput) => post<RuleWithStats>("/api/rules", p),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rules"] });
      qc.invalidateQueries({ queryKey: keys.stats });
      qc.invalidateQueries({ queryKey: keys.projects });
    },
  });
}

export function useUpdateRule(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: Partial<SaveRuleInput> & { active?: boolean; editedBy?: string; note?: string }) =>
      patch<RuleWithStats>(`/api/rules/${id}`, p),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rules"] });
      qc.invalidateQueries({ queryKey: keys.rule(id) });
      qc.invalidateQueries({ queryKey: keys.stats });
    },
  });
}

export function useCreateTopic() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => post<Topic>("/api/topics", { name }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.topics }),
  });
}

export function useCreateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { name: string; description: string; userId: string }) => post<Project>("/api/projects", p),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.projects }),
  });
}

function invalidateLogs(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["violations"] });
  qc.invalidateQueries({ queryKey: ["checks"] });
  qc.invalidateQueries({ queryKey: ["rules"] });
  qc.invalidateQueries({ queryKey: ["rule"] });
  qc.invalidateQueries({ queryKey: keys.stats });
  qc.invalidateQueries({ queryKey: keys.projects });
}

export function useRunCheck() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { userId: string; projectId: string; prompt: string; tool: Tool; weekday: number }) => post<Check>("/api/checks", p),
    onSuccess: () => invalidateLogs(qc),
  });
}

export function useRecordOutcome() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { checkId: string; outcome: "complied" | "overridden"; reason?: string }) =>
      post<Check>(`/api/checks/${p.checkId}/outcome`, { outcome: p.outcome, reason: p.reason }),
    onSuccess: (check) => {
      qc.setQueryData(keys.check(check.id), check);
      invalidateLogs(qc);
    },
  });
}

export function useCreateKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { projectId: string; userId: string; label?: string }) => post<ApiKey>("/api/keys", p),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["keys"] }),
  });
}

export function useResetDemo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => post<{ reset: boolean }>("/api/demo/reset", {}),
    onSuccess: () => qc.invalidateQueries(),
  });
}
