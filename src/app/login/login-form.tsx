"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { LogoMark } from "@/components/logo";
import { Input } from "@/components/motion/input";
import { Btn } from "@/components/recon/ui";
import { checkPasscode, useLogin, useMembers, usePasscodeInfo } from "@/lib/api";
import { useSession } from "@/lib/stores";
import type { Member, Role } from "@/lib/types";
import { cn } from "@/lib/utils";

const DEMO_IDS = ["u-arjun", "u-maya", "u-priya"];

export function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get("next") || "/app";
  const signIn = useSession((s) => s.signIn);
  const savedPasscode = useSession((s) => s.passcode);
  const setPasscode = useSession((s) => s.setPasscode);
  const members = useMembers();
  const login = useLogin();
  const passcodeInfo = usePasscodeInfo();
  const needsPasscode = Boolean(passcodeInfo.data?.required) && !savedPasscode;
  const [passcode, setPasscodeInput] = useState("");
  const [passcodeError, setPasscodeError] = useState<string | null>(null);

  /** On the public demo, check the passcode once before signing in. */
  const unlock = async () => {
    if (!needsPasscode) return true;
    try {
      await checkPasscode(passcode);
      setPasscode(passcode);
      setPasscodeError(null);
      return true;
    } catch (e) {
      setPasscodeError(e instanceof Error ? e.message : "That passcode isn't right.");
      return false;
    }
  };

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("lead");

  const go = async (m: Member) => {
    if (!(await unlock())) return;
    signIn(m);
    router.push(next.startsWith("/app") ? next : "/app");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!(await unlock())) return;
    login.mutate({ name, email, role }, { onSuccess: go });
  };

  const demo = (members.data ?? []).filter((m) => DEMO_IDS.includes(m.id));

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <div className="px-6 pt-6">
        <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">
          Back to Recon
        </Link>
      </div>

      <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center px-6 pb-16">
        <div className="mb-8 text-center">
          <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-mist">
            <LogoMark className="h-8 w-8" />
          </span>
          <h1 className="text-[28px] leading-tight">Sign in to Recon</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            No password while this is a prototype. Pick someone from Northwind, or add yourself.
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 shadow-[0_12px_40px_-20px_rgba(14,74,54,0.25)]">
          {needsPasscode && (
            <div className="mb-6">
              <Input label="Demo passcode" type="password" value={passcode} onChange={setPasscodeInput} autoComplete="off" />
              <p className="mt-1.5 text-xs text-muted-foreground">This public demo is protected. Ask whoever shared it for the passcode.</p>
              {passcodeError && <p className="mt-1.5 text-sm text-stop">{passcodeError}</p>}
            </div>
          )}
          <p className="mb-3 text-sm text-foreground">Continue as</p>
          <ul className="flex flex-col gap-2">
            {members.isLoading &&
              [0, 1, 2].map((i) => <li key={i} className="h-[58px] animate-pulse rounded-xl bg-muted" />)}
            {demo.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => go(m)}
                  className="flex w-full items-center gap-3 rounded-xl border border-border px-3 py-2.5 text-left transition-colors hover:border-sage hover:bg-mist/60"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-pine text-xs text-white">
                    {m.name.split(" ").map((p) => p[0]).join("")}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-foreground">{m.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {m.title}
                      {m.onCall ? ", on call this week" : ""}
                    </span>
                  </span>
                  <span className="text-xs text-muted-foreground">{m.role === "lead" ? "Writes rules" : "Uses AI tools"}</span>
                </button>
              </li>
            ))}
          </ul>

          <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or add yourself
            <span className="h-px flex-1 bg-border" />
          </div>

          <form onSubmit={submit} className="flex flex-col gap-4">
            <Input label="Name" value={name} onChange={setName} autoComplete="name" />
            <Input label="Work email" type="email" value={email} onChange={setEmail} autoComplete="email" />
            <fieldset>
              <legend className="mb-1.5 text-sm text-foreground">Role</legend>
              <div className="grid grid-cols-2 gap-1 rounded-[10px] bg-muted p-1">
                {(["lead", "engineer"] as Role[]).map((r) => (
                  <label
                    key={r}
                    className={cn(
                      "cursor-pointer rounded-lg py-2 text-center text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-pine/40",
                      role === r ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                    )}
                  >
                    <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="sr-only" />
                    {r === "lead" ? "Tech lead" : "Engineer"}
                  </label>
                ))}
              </div>
            </fieldset>
            {login.error && <p className="text-sm text-stop">{login.error.message}</p>}
            <Btn type="submit" className="mt-1 w-full" disabled={login.isPending}>
              {login.isPending ? "Signing in…" : "Continue"}
            </Btn>
          </form>
        </div>
      </div>
    </div>
  );
}
