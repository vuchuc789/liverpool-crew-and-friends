"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const themes = [
  { id: "black", label: "Black", swatch: "#141418", ring: "#f4f1ea" },
  { id: "white", label: "White", swatch: "#faf9f6", ring: "#1c1917" },
  { id: "pink", label: "Pastel pink", swatch: "#f9c6dc", ring: "#4a2533" },
  { id: "yellow", label: "Pastel yellow", swatch: "#f7e39a", ring: "#4a3a12" },
] as const;

type ThemeId = (typeof themes)[number]["id"];

function isThemeId(value: string | undefined): value is ThemeId {
  return themes.some((item) => item.id === value);
}

function subscribe() {
  return () => {};
}

function readDocumentTheme(): ThemeId {
  const current = document.documentElement.dataset.theme;
  return isThemeId(current) ? current : "black";
}

export function ThemeSwitcher() {
  const documentTheme = useSyncExternalStore(
    subscribe,
    readDocumentTheme,
    () => "black" as ThemeId,
  );
  const [selected, setSelected] = useState<ThemeId | null>(null);
  const theme = selected ?? documentTheme;

  useEffect(() => {
    if (selected === null) return;
    document.documentElement.dataset.theme = selected;
    try {
      localStorage.setItem("lcf-theme", selected);
    } catch {
      // ignore private-mode storage errors
    }
  }, [selected]);

  return (
    <>
      <select
        aria-label="Theme"
        value={theme}
        onChange={(event) => setSelected(event.target.value as ThemeId)}
        className="min-w-0 flex-1 rounded-full border border-line bg-card/60 px-3 py-2 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30 sm:hidden"
      >
        {themes.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>

      <div
        className="hidden items-center gap-1.5 rounded-full border border-line bg-card/60 p-1.5 sm:flex"
        role="group"
        aria-label="Theme swatches"
      >
        {themes.map((item) => {
          const active = theme === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelected(item.id)}
              title={item.label}
              aria-label={`${item.label} theme`}
              aria-pressed={active}
              className={`size-5 rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                active ? "scale-110 border-ink/60" : "border-line hover:scale-110"
              }`}
              style={{ backgroundColor: item.swatch }}
            />
          );
        })}
      </div>
    </>
  );
}
