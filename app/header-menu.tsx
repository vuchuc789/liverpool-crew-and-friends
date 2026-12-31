"use client";

import { usePathname, useRouter } from "next/navigation";

export function HeaderMenu() {
  const router = useRouter();
  const pathname = usePathname();
  const current = pathname.startsWith("/games") ? "games" : "/";

  return (
    <select
      aria-label="Menu"
      value={current}
      onChange={(event) => {
        if (event.target.value === "/") router.push("/");
      }}
      className="w-auto shrink-0 rounded-full border border-line bg-card/60 px-3 py-2 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30 sm:hidden"
    >
      <option value="/">Gallery</option>
      <option value="games" disabled>
        Games — Soon
      </option>
    </select>
  );
}
