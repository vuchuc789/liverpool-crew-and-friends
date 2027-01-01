"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { JSX } from "react";

const NAV_ITEMS = [
  { href: "/", label: "Gallery", isActive: (pathname: string) => pathname === "/" },
  {
    href: "/games",
    label: "Games",
    isActive: (pathname: string) => pathname.startsWith("/games"),
  },
  {
    href: "/tools",
    label: "Tools",
    isActive: (pathname: string) => pathname.startsWith("/tools"),
  },
] as const;

export function HeaderNav(): JSX.Element {
  const pathname = usePathname();

  return (
    <nav className="hidden items-center gap-1 text-sm sm:flex">
      {NAV_ITEMS.map(({ href, label, isActive }) => {
        const active = isActive(pathname);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={
              active
                ? "rounded-full bg-pill px-3 py-1.5 font-medium text-ink"
                : "rounded-full px-3 py-1.5 font-medium text-ink transition hover:bg-pill"
            }
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
