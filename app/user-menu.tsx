"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { performSignOut } from "@/app/sign-out-button";

export function UserMenu({ name }: { name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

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
    setError(null);
    const message = await performSignOut();
    if (message) {
      setError(message);
      setSigningOut(false);
      return;
    }
    setOpen(false);
    router.push("/login");
    router.refresh();
    setSigningOut(false);
  }

  return (
    <div ref={containerRef} className="relative hidden sm:block">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="true"
        aria-expanded={open}
        className="flex items-center gap-1 text-xs font-medium text-ink transition hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {name}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`size-3 text-muted transition ${open ? "rotate-180" : ""}`}
          aria-hidden
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open ? (
        <div className="absolute top-full right-0 z-50 mt-2 min-w-32 rounded-xl border border-line bg-card p-1 shadow-xl">
          <Link
            href="/profile"
            onClick={() => setOpen(false)}
            className="block w-full rounded-lg px-3 py-2 text-left text-xs text-ink transition hover:bg-pill"
          >
            Set nickname
          </Link>
          <button
            type="button"
            disabled={signingOut}
            onClick={() => void handleSignOut()}
            className="block w-full rounded-lg px-3 py-2 text-left text-xs text-ink transition hover:bg-pill disabled:opacity-60"
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
          {error ? (
            <p role="alert" className="px-3 pb-2 text-[11px] text-accent">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
