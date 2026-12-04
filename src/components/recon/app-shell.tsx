"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, type ReactNode } from "react";
import { BookOpenText, FlaskConical, FolderGit2, LayoutGrid, LogOut, Plug, ScrollText, Settings } from "lucide-react";
import { Logo } from "@/components/logo";
import { useSession } from "@/lib/stores";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/app", label: "Overview", icon: LayoutGrid, exact: true },
  { href: "/app/rules", label: "Org rules", icon: BookOpenText },
  { href: "/app/projects", label: "Projects", icon: FolderGit2 },
  { href: "/app/violations", label: "Violations", icon: ScrollText },
  { href: "/app/playground", label: "Playground", icon: FlaskConical },
  { href: "/app/connect", label: "Connect", icon: Plug },
  { href: "/app/settings", label: "Settings", icon: Settings },
];

function isActive(pathname: string | null, item: (typeof NAV)[number]) {
  if (!pathname) return false;
  return item.exact ? pathname === item.href : pathname.startsWith(item.href);
}

function NavLinks({ pathname, compact = false }: { pathname: string | null; compact?: boolean }) {
  if (compact)
    return (
      <>
        {NAV.slice(0, 5).map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={item.label}
              className={cn("rounded-md p-2", isActive(pathname, item) ? "bg-mist text-pine" : "text-muted-foreground")}
            >
              <Icon className="h-4 w-4" />
            </Link>
          );
        })}
      </>
    );
  return (
    <>
      {NAV.map((item) => {
        const active = isActive(pathname, item);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-9 items-center gap-3 rounded-[10px] px-3 text-sm transition-colors",
              active ? "bg-mist text-pine" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon className="h-4 w-4" strokeWidth={1.75} />
            {item.label}
          </Link>
        );
      })}
    </>
  );
}

/** Reads the URL, so it sits in its own Suspense boundary and never blocks the page. */
function ActiveNav({ compact }: { compact?: boolean }) {
  return <NavLinks pathname={usePathname()} compact={compact} />;
}

/** Free login: send signed-out visitors to the sign-in page. */
function SessionGuard() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, hydrated } = useSession();
  useEffect(() => {
    if (hydrated && !user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [hydrated, user, router, pathname]);
  return null;
}

function UserCard() {
  const router = useRouter();
  const { user, signOut } = useSession();
  if (!user) return <div className="mt-4 h-[54px] animate-pulse rounded-[10px] bg-muted" />;
  return (
    <div className="mt-4 flex items-center gap-3 rounded-[10px] border border-border bg-card p-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-pine text-xs text-white">
        {user.name
          .split(" ")
          .map((p) => p[0])
          .slice(0, 2)
          .join("")
          .toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-foreground">{user.name}</p>
        <p className="truncate text-xs text-muted-foreground">{user.role === "lead" ? "Tech lead" : "Engineer"}</p>
      </div>
      <button
        type="button"
        onClick={() => {
          signOut();
          router.push("/login");
        }}
        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label="Switch user"
        title="Switch user"
      >
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen bg-background">
      <Suspense>
        <SessionGuard />
      </Suspense>

      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border bg-sidebar px-3 py-5 md:flex">
        <Link href="/app" className="mb-8 px-3">
          <Logo />
        </Link>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5">
          <Suspense fallback={<NavLinks pathname={null} />}>
            <ActiveNav />
          </Suspense>
        </nav>
        <UserCard />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-border px-4 py-3 md:hidden">
          <Logo />
          <nav aria-label="Main" className="flex gap-1 overflow-x-auto">
            <Suspense fallback={<NavLinks pathname={null} compact />}>
              <ActiveNav compact />
            </Suspense>
          </nav>
        </div>
        <main className="mx-auto w-full max-w-[1260px] flex-1 px-5 py-8 md:px-10 md:py-10">{children}</main>
      </div>
    </div>
  );
}
