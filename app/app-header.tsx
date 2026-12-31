import Link from "next/link";
import type { JSX } from "react";
import { SignOutButton } from "@/app/sign-out-button";
import { ThemeSwitcher } from "@/app/theme-switcher";
import type { SessionUser } from "@/lib/authz";

type AppHeaderProps = {
  user: SessionUser;
};

export function AppHeader({ user }: AppHeaderProps): JSX.Element {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-page/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-accent font-display text-lg leading-none text-accent-ink">
            LC
          </span>
          <span className="font-display text-xl leading-none text-ink">
            Liverpool Crew <span className="text-muted">&amp; Friends</span>
          </span>
        </Link>

        <div className="flex items-center gap-2 sm:gap-4">
          <nav className="flex items-center gap-1 text-sm">
            <Link
              href="/"
              className="rounded-full bg-pill px-3 py-1.5 font-medium text-ink"
            >
              Gallery
            </Link>
            <span className="hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-muted sm:inline-flex">
              Games
              <span className="rounded-full bg-pill px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase">
                Soon
              </span>
            </span>
            <Link
              href="/manage"
              className="rounded-full px-3 py-1.5 text-muted transition hover:text-ink"
            >
              Add a memory
            </Link>
            {user.role === "admin" ? (
              <Link
                href="/admin/users"
                className="rounded-full px-3 py-1.5 text-muted transition hover:text-ink"
              >
                Users
              </Link>
            ) : null}
          </nav>

          <div className="hidden text-right sm:block">
            <p className="text-xs font-medium text-ink">{user.name}</p>
            <p className="text-[11px] text-muted">{user.email}</p>
          </div>

          <ThemeSwitcher />
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
