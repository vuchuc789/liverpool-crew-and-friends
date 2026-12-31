"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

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
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const theme = selected ?? documentTheme;
  const activeTheme = themes.find((item) => item.id === theme) ?? themes[0];

  useEffect(() => {
    if (selected === null) return;
    document.documentElement.dataset.theme = selected;
    try {
      localStorage.setItem("lcf-theme", selected);
    } catch {
      // ignore private-mode storage errors
    }
  }, [selected]);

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

  function choose(next: ThemeId) {
    setSelected(next);
    setOpen(false);
  }

  return (
    <div ref={containerRef} className="relative flex shrink-0 items-center">
      <div
        className="hidden items-center gap-1.5 rounded-full border border-line bg-card/60 p-1.5 sm:flex"
        role="group"
        aria-label="Theme"
      >
        {themes.map((item) => {
          const active = theme === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => choose(item.id)}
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

      <div className="relative sm:hidden">
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-label="Theme"
          aria-haspopup="true"
          aria-expanded={open}
          className="flex items-center gap-1.5 rounded-full border border-line bg-card/60 p-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <span
            aria-hidden
            className="size-5 rounded-full border border-ink/30"
            style={{ backgroundColor: activeTheme.swatch }}
          />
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
            role="group"
            aria-label="Theme options"
            className="absolute top-full right-0 z-50 mt-2 flex flex-col items-center gap-2 rounded-2xl border border-line bg-card p-2 shadow-xl"
          >
            {themes.map((item) => {
              const active = theme === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => choose(item.id)}
                  title={item.label}
                  aria-label={`${item.label} theme option`}
                  aria-pressed={active}
                  className={`size-6 rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    active
                      ? "scale-110 border-ink/60"
                      : "border-line hover:scale-110"
                  }`}
                  style={{ backgroundColor: item.swatch }}
                />
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}
