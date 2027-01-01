"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { performSignOut } from "@/app/sign-out-button";

function getCurrentLabel(pathname: string): string {
  if (pathname.startsWith("/profile")) return "Nickname";
  if (pathname.startsWith("/games")) return "Games";
  if (pathname.startsWith("/tools")) return "Tools";
  if (pathname.startsWith("/manage")) return "Manage";
  return "Gallery";
}

export function HeaderMenu({ name }: { name: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const currentLabel = getCurrentLabel(pathname);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent | TouchEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError(null);
    const message = await performSignOut();
    if (message) {
      setSignOutError(message);
      setSigningOut(false);
      return;
    }
    setOpen(false);
    router.push("/login");
    router.refresh();
    setSigningOut(false);
  }

  return (
    <div ref={containerRef} className="relative sm:hidden">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-label="Menu"
        aria-haspopup="true"
        aria-expanded={open}
        className="flex w-auto shrink-0 items-center gap-1.5 rounded-full border border-line bg-card/60 px-3 py-2 text-sm text-ink outline-none transition focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
      >
        {currentLabel}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`size-3.5 text-muted transition ${open ? "rotate-180" : ""}`}
          aria-hidden
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Menu options"
          className="absolute top-full right-0 z-50 mt-2 flex min-w-48 flex-col rounded-2xl border border-line bg-card p-1.5 text-sm shadow-xl"
        >
          <p
            role="presentation"
            className="truncate px-3 py-2 text-xs font-medium text-ink"
          >
            {name}
          </p>
          <div role="separator" className="my-1 h-px bg-line" />

          <Link
            href="/"
            role="menuitem"
            onClick={() => setOpen(false)}
            className={`rounded-lg px-3 py-2 transition ${
              pathname === "/" ? "bg-pill text-ink" : "text-ink hover:bg-pill"
            }`}
          >
            Gallery
          </Link>
          <Link
            href="/games"
            role="menuitem"
            onClick={() => setOpen(false)}
            className={`rounded-lg px-3 py-2 transition ${
              pathname.startsWith("/games")
                ? "bg-pill text-ink"
                : "text-ink hover:bg-pill"
            }`}
          >
            Games
          </Link>
          <Link
            href="/tools"
            role="menuitem"
            onClick={() => setOpen(false)}
            className={`rounded-lg px-3 py-2 transition ${
              pathname.startsWith("/tools")
                ? "bg-pill text-ink"
                : "text-ink hover:bg-pill"
            }`}
          >
            Tools
          </Link>

          <div role="separator" className="my-1 h-px bg-line" />

          <Link
            href="/profile"
            role="menuitem"
            onClick={() => setOpen(false)}
            className={`rounded-lg px-3 py-2 transition ${
              pathname.startsWith("/profile")
                ? "bg-pill text-ink"
                : "text-ink hover:bg-pill"
            }`}
          >
            Set nickname
          </Link>
          <button
            type="button"
            role="menuitem"
            disabled={signingOut}
            onClick={() => void handleSignOut()}
            className="rounded-lg px-3 py-2 text-left text-ink transition hover:bg-pill disabled:opacity-60"
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </button>

          {signOutError ? (
            <p role="alert" className="px-3 py-1 text-[11px] text-accent">
              {signOutError}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
