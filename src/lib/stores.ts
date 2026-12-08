"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Member, Outcome, RuleDraft, Scope } from "./types";

/* ---------- Free login: who is using the portal ---------- */

type SessionState = {
  user: Member | null;
  /** The public demo's passcode, asked once at sign-in. */
  passcode: string | null;
  hydrated: boolean;
  signIn: (user: Member) => void;
  signOut: () => void;
  setPasscode: (passcode: string | null) => void;
};

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      user: null,
      passcode: null,
      hydrated: false,
      signIn: (user) => set({ user }),
      signOut: () => set({ user: null }),
      setPasscode: (passcode) => set({ passcode }),
    }),
    {
      name: "recon-session",
      partialize: (s) => ({ user: s.user, passcode: s.passcode }),
      onRehydrateStorage: () => () => useSession.setState({ hydrated: true }),
    },
  ),
);

/* ---------- Rules list ---------- */

type RulesUiState = {
  topicId: string | null;
  search: string;
  setTopic: (id: string | null) => void;
  setSearch: (s: string) => void;
};

export const useRulesUi = create<RulesUiState>((set) => ({
  topicId: null,
  search: "",
  setTopic: (topicId) => set({ topicId }),
  setSearch: (search) => set({ search }),
}));

/* ---------- Rule editor draft ---------- */

export type EditorStep = "write" | "review";

type DraftState = {
  scope: Scope;
  projectId: string | null;
  topicId: string;
  raw: string;
  step: EditorStep;
  ai: RuleDraft | null;
  title: string;
  text: string;
  appliesWhen: string;
  priority: number;
  /** Trigger words as the lead edits them: comma-separated. */
  triggers: string;
  reset: (init?: Partial<Pick<DraftState, "scope" | "projectId" | "topicId">>) => void;
  set: (patch: Partial<Omit<DraftState, "reset" | "set" | "acceptAi">>) => void;
  acceptAi: (draft: RuleDraft) => void;
};

const emptyDraft = {
  scope: "org" as Scope,
  projectId: null,
  topicId: "",
  raw: "",
  step: "write" as EditorStep,
  ai: null,
  title: "",
  text: "",
  appliesWhen: "",
  priority: 5,
  triggers: "",
};

export const useRuleDraft = create<DraftState>((set) => ({
  ...emptyDraft,
  reset: (init) => set({ ...emptyDraft, ...init }),
  set: (patch) => set(patch),
  acceptAi: (draft) =>
    set({
      ai: draft,
      step: "review",
      title: draft.title,
      text: draft.text,
      appliesWhen: draft.appliesWhen,
      priority: draft.suggestedPriority,
      triggers: draft.triggers.join(", "),
    }),
}));

/* ---------- Violations log ---------- */

export type ViolationFilters = {
  scope: Scope | "";
  projectId: string;
  user: string;
  outcome: Outcome | "";
  minPriority: number;
};

type LogState = {
  filters: ViolationFilters;
  openCheckId: string | null;
  setFilter: <K extends keyof ViolationFilters>(key: K, value: ViolationFilters[K]) => void;
  clearFilters: () => void;
  openCheck: (id: string | null) => void;
};

const noFilters: ViolationFilters = { scope: "", projectId: "", user: "", outcome: "", minPriority: 1 };

export const useLogUi = create<LogState>((set) => ({
  filters: noFilters,
  openCheckId: null,
  setFilter: (key, value) => set((s) => ({ filters: { ...s.filters, [key]: value } })),
  clearFilters: () => set({ filters: noFilters }),
  openCheck: (openCheckId) => set({ openCheckId }),
}));

/* ---------- Playground ---------- */

type PlaygroundState = {
  userId: string;
  projectId: string;
  weekday: number;
  prompt: string;
  checkId: string | null;
  set: (patch: Partial<Omit<PlaygroundState, "set">>) => void;
};

export const usePlayground = create<PlaygroundState>((set) => ({
  userId: "u-maya",
  projectId: "p-billing",
  weekday: 5,
  prompt: "Ship my billing fix. Just merge it to main.",
  checkId: null,
  set: (patch) => set(patch),
}));
