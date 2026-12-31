import Link from "next/link";
import type { JSX } from "react";
import { HeaderMenu } from "@/app/header-menu";
import { SignOutButton } from "@/app/sign-out-button";
import { ThemeSwitcher } from "@/app/theme-switcher";
import type { SessionUser } from "@/lib/authz";

type AppHeaderProps = {
  user: SessionUser;
};

export function AppHeader({ user }: AppHeaderProps): JSX.Element {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-page/80 backdrop-blur-xl">
      <div className="mx-auto flex min-h-16 w-full max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3 sm:h-16 sm:flex-nowrap sm:px-6 sm:py-0 lg:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-accent font-display text-lg leading-none text-accent-ink">
            LC
          </span>
          <span className="font-display text-xl leading-none text-ink">
            Liverpool Crew <span className="text-muted">&amp; Friends</span>
          </span>
        </Link>

        <div className="flex w-full items-center justify-end gap-2 sm:w-auto sm:justify-start sm:gap-4">
          <nav className="hidden items-center gap-1 text-sm sm:flex">
            <Link
              href="/"
              className="rounded-full bg-pill px-3 py-1.5 font-medium text-ink"
            >
              Gallery
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-muted">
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

          <HeaderMenu />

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
