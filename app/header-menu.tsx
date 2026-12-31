"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { performSignOut } from "@/app/sign-out-button";

export function HeaderMenu() {
  const router = useRouter();
  const pathname = usePathname();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const current = pathname.startsWith("/profile")
    ? "/profile"
    : pathname.startsWith("/games")
      ? "games"
      : "/";

  async function handleChange(value: string) {
    if (value === "/") {
      router.push("/");
      return;
    }
    if (value === "/profile") {
      router.push("/profile");
      return;
    }
    if (value !== "sign-out" || signingOut) return;

    setSigningOut(true);
    setSignOutError(null);
    const message = await performSignOut();
    if (message) {
      setSignOutError(message);
      setSigningOut(false);
      return;
    }
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="relative sm:hidden">
      <select
        aria-label="Menu"
        value={current}
        disabled={signingOut}
        onChange={(event) => void handleChange(event.target.value)}
        className="w-auto shrink-0 rounded-full border border-line bg-card/60 px-3 py-2 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30 disabled:opacity-60"
      >
        <option value="/">Gallery</option>
        <option value="/profile">Nickname</option>
        <option value="games" disabled>
          Games — Soon
        </option>
        <option value="sign-out">{signingOut ? "Signing out…" : "Sign out"}</option>
      </select>
      {signOutError ? (
        <p
          role="alert"
          className="absolute top-full right-0 z-50 mt-1 rounded-lg border border-line bg-card px-2 py-1 text-[11px] whitespace-nowrap text-accent shadow-lg"
        >
          {signOutError}
        </p>
      ) : null}
    </div>
  );
}
