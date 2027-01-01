import Link from "next/link";
import type { JSX } from "react";
import { HeaderMenu } from "@/app/header-menu";
import { ThemeSwitcher } from "@/app/theme-switcher";
import { UserMenu } from "@/app/user-menu";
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
            <Link
              href="/games"
              className="rounded-full px-3 py-1.5 font-medium text-ink transition hover:bg-pill"
            >
              Games
            </Link>
            <Link
              href="/tools"
              className="rounded-full px-3 py-1.5 font-medium text-ink transition hover:bg-pill"
            >
              Tools
            </Link>
          </nav>

          <HeaderMenu name={user.nickname ?? user.name} />

          <ThemeSwitcher />
          <UserMenu name={user.nickname ?? user.name} />
        </div>
      </div>
    </header>
  );
}
