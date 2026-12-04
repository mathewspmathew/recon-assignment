"use client";

import Link from "next/link";
import { Sparkline } from "@/components/charts/sparkline";
import { AnimatedNumber } from "@/components/motion/animated-number";
import { CheckDrawer } from "@/components/recon/check-drawer";
import { LinkBtn, OutcomeBadge, PageHeader, PriorityBadge, ScopeTag, timeAgo } from "@/components/recon/ui";
import { useMembers, useStats, useViolations } from "@/lib/api";
import { useLogUi, useSession } from "@/lib/stores";

function Figure({ label, value, hint, children }: { label: string; value: number | undefined; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-6 py-5 first:pl-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="tabular text-[40px] leading-none tracking-[-0.03em] text-foreground">
        {value === undefined ? <span className="text-muted-foreground">–</span> : <AnimatedNumber value={value} duration={0.9} />}
      </dd>
      {hint && <dd className="text-xs text-muted-foreground">{hint}</dd>}
      {children}
    </div>
  );
}

export default function OverviewPage() {
  const user = useSession((s) => s.user);
  const stats = useStats();
  const recent = useViolations({});
  const members = useMembers();
  const openCheck = useLogUi((s) => s.openCheck);
  const onCall = members.data?.find((m) => m.onCall);
  const s = stats.data;
  const maxBroken = Math.max(1, ...(s?.mostBroken.map((m) => m.count) ?? [1]));

  return (
    <>
      <PageHeader
        title={user ? `Good to see you, ${user.name.split(" ")[0]}` : "Overview"}
        description={
          <>
            Here is how Northwind&apos;s work lined up with its rules this week.
            {onCall && (
              <>
                {" "}
                <span className="text-foreground">{onCall.name}</span> is on call.
              </>
            )}
          </>
        }
        actions={
          user?.role === "lead" ? (
            <LinkBtn href="/app/rules/new?scope=org">Write a rule</LinkBtn>
          ) : (
            <LinkBtn href="/app/playground">Try the playground</LinkBtn>
          )
        }
      />

      <dl className="grid grid-cols-2 divide-border border-y border-border md:grid-cols-4 md:divide-x">
        <Figure label="Active rules" value={s?.activeRules} hint="Org and project" />
        <Figure label="Checks this week" value={s?.checksThisWeek}>
          {s && <Sparkline data={s.checksByDay} labels={s.dayLabels} label="Checks per day, last 7 days" height={28} color="var(--pine)" className="mt-2" />}
        </Figure>
        <Figure label="Violations this week" value={s?.violationsThisWeek}>
          {s && (
            <Sparkline data={s.violationsByDay} labels={s.dayLabels} label="Violations per day, last 7 days" height={28} color="var(--stop)" className="mt-2" />
          )}
        </Figure>
        <Figure label="Overrides" value={s?.overridesThisWeek} hint="Went ahead with a reason" />
      </dl>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-[21px]">Recent violations</h2>
            <Link href="/app/violations" className="text-sm text-pine underline-offset-4 hover:underline">
              Open the log
            </Link>
          </div>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {recent.isLoading && <li className="h-48 animate-pulse bg-muted" />}
            {(recent.data ?? []).slice(0, 5).map((v) => (
              <li key={v.id}>
                <button type="button" onClick={() => openCheck(v.checkId)} className="flex w-full flex-col gap-1.5 px-5 py-4 text-left hover:bg-mist/50">
                  <span className="flex items-center justify-between gap-3">
                    <span className="truncate text-[15px] text-foreground">
                      #{v.ruleNumber} {v.ruleTitle}
                    </span>
                    <OutcomeBadge outcome={v.outcome} />
                  </span>
                  <span className="truncate text-sm text-muted-foreground">
                    {v.userName}, {timeAgo(v.createdAt)}: “{v.prompt}”
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className="mb-3 text-[21px]">Rules people run into most</h2>
          <ol className="flex flex-col gap-4">
            {(s?.mostBroken ?? []).map((r) => (
              <li key={r.ruleId}>
                <Link href={`/app/rules/${r.ruleId}`} className="group block">
                  <span className="flex items-center justify-between gap-3">
                    <span className="truncate text-sm text-foreground group-hover:underline">
                      #{r.ruleNumber} {r.title}
                    </span>
                    <span className="tabular shrink-0 text-sm text-muted-foreground">{r.count}</span>
                  </span>
                  <span className="mt-1.5 flex items-center gap-2">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full rounded-full bg-pine/70" style={{ width: `${(r.count / maxBroken) * 100}%` }} />
                    </span>
                    <ScopeTag scope={r.scope} />
                    <PriorityBadge priority={r.priority} />
                  </span>
                </Link>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-sm leading-relaxed text-muted-foreground">
            A rule that keeps getting overridden is usually unclear or out of date. Open it to read the reasons people gave.
          </p>
        </section>
      </div>
      <CheckDrawer />
    </>
  );
}
