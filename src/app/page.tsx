import Link from "next/link";
import { Logo } from "@/components/logo";

function Interception() {
  return (
    <div className="relative mx-auto w-full max-w-[560px] text-left" aria-label="Example: Recon catching a Friday release">
      <div className="rounded-2xl border border-black/5 bg-[#1f2a25] p-5 pb-12 font-mono text-[13px] leading-relaxed text-[#d7e4db] shadow-[0_30px_80px_-30px_rgba(14,74,54,0.55)]">
        <p className="text-[#8fb3a0]">maya@northwind billing-service (fri 16:02)</p>
        <p className="mt-2">
          <span className="text-[#8fb3a0]">&gt;</span> ship my billing fix. just merge it to main
        </p>
        <p className="mt-3 text-[#8fb3a0]">calling recon_check…</p>
      </div>
      <div className="relative -mt-6 ml-6 rounded-2xl border border-sage bg-white p-5 shadow-[0_20px_50px_-24px_rgba(14,74,54,0.35)] sm:ml-14">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[15px] text-foreground">Stop: this needs a reason</p>
          <span className="tabular rounded-md bg-stop/10 px-2 py-0.5 text-xs text-stop">9 Stop</span>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Rule #1, org: merging to main is a release, because CI deploys main straight to production. On Fridays, get sign-off from
          whoever is on call.
        </p>
        <p className="mt-3 rounded-lg bg-mist px-3 py-2 text-sm text-pine">Has Priya Nair signed off on this release?</p>
      </div>
    </div>
  );
}

const STEPS = [
  {
    title: "Leads write the rules",
    body: "Type a rule the way you would say it. Recon turns it into a clear rule with a condition for when it applies, and you set how firmly it holds, from 1 to 10.",
  },
  {
    title: "Every AI request is checked",
    body: "Claude Code, Cursor or Codex asks Recon before acting. Recon finds the rules that apply and spots where the request conflicts with them.",
  },
  {
    title: "People decide, and it is logged",
    body: "Recon asks the question a senior colleague would. People follow the rule or override it with a reason, and every violation points to the rule it broke.",
  },
];

export default function Home() {
  return (
    <div id="top" className="flex min-h-screen flex-col bg-background">
      <header className="mx-auto flex w-full max-w-[1180px] items-center justify-between px-6 py-5">
        <Link href="/" aria-label="Recon home">
          <Logo />
        </Link>
        <nav aria-label="Primary" className="hidden gap-8 text-sm text-foreground sm:flex">
          <a href="#how" className="hover:text-pine">
            How it works
          </a>
          <a href="#tools" className="hover:text-pine">
            Where it works
          </a>
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/login" className="px-3 py-2 text-sm text-foreground hover:text-pine">
            Sign in
          </Link>
          <Link href="/login" className="rounded-[10px] bg-primary px-4 py-2.5 text-sm text-primary-foreground hover:bg-primary/90">
            Open Recon
          </Link>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-[1180px] px-6">
          <div className="overflow-hidden rounded-[28px] bg-gradient-to-b from-[#dfeae2] to-[#eef3ef] px-6 pb-16 pt-16 sm:px-12 sm:pt-20">
            <div className="mx-auto max-w-3xl text-center">
              <h1 className="text-[44px] leading-[1.05] tracking-[-0.03em] text-[#0f1f18] sm:text-[60px]">
                Your team&apos;s rules, inside every AI request.
              </h1>
              <p className="mx-auto mt-5 max-w-xl text-[17px] leading-relaxed text-[#3d4a43]">
                Recon holds what your company has decided, checks what people ask their AI tools against it, and asks the right question
                before anything ships.
              </p>
              <div className="mt-8 flex justify-center gap-3">
                <Link href="/login" className="rounded-[10px] bg-primary px-5 py-3 text-sm text-primary-foreground hover:bg-primary/90">
                  Open Recon
                </Link>
                <a href="#how" className="rounded-[10px] border border-black/10 bg-white px-5 py-3 text-sm text-foreground hover:bg-white/70">
                  See how it works
                </a>
              </div>
            </div>
            <div className="mt-14">
              <Interception />
            </div>
          </div>
        </section>

        <section id="how" className="mx-auto max-w-[1180px] scroll-mt-10 px-6 py-24">
          <h2 className="max-w-2xl text-[36px] leading-[1.1] tracking-[-0.02em]">
            The Friday release that broke billing would have stopped at one question.
          </h2>
          <ol className="mt-12 grid gap-10 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="border-t border-sage pt-5">
                <span className="tabular text-sm text-pine">Step {i + 1}</span>
                <h3 className="mt-2 text-[21px] leading-snug">{s.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="tools" className="border-y border-border bg-[#f7faf8]">
          <div className="mx-auto flex max-w-[1180px] flex-col items-start justify-between gap-6 px-6 py-14 md:flex-row md:items-center">
            <div className="max-w-md">
              <h2 className="text-[26px] leading-tight">Works in the tools people already use</h2>
              <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
                Recon is an MCP server. Add it once, and every request from these tools is checked against your rules.
              </p>
            </div>
            <ul className="flex flex-wrap gap-3">
              {["Claude Code", "Cursor", "Codex"].map((t) => (
                <li key={t} className="rounded-xl border border-border bg-white px-5 py-3 text-[15px] text-foreground">
                  {t}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-[1180px] flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm text-muted-foreground">
        <Logo className="text-base" />
        <p>A prototype built for Northwind. Rules and people are made up.</p>
      </footer>
    </div>
  );
}
