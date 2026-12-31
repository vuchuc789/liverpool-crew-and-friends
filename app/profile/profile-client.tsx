"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type JSX } from "react";

const MAX_NICKNAME_LENGTH = 40;

async function readError(response: Response, fallback: string) {
  try {
    const data: unknown = await response.json();
    if (
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof (data as { error?: unknown }).error === "string"
    ) {
      return (data as { error: string }).error;
    }
  } catch {
    // ignore parse errors
  }
  return fallback;
}

export function ProfileClient({
  initialNickname,
}: {
  initialNickname: string;
}): JSX.Element {
  const router = useRouter();
  const [nickname, setNickname] = useState(initialNickname);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ nickname }),
      });
      if (!response.ok) {
        throw new Error(await readError(response, "Unable to save nickname"));
      }
      const data = (await response.json()) as { nickname?: string | null };
      setNickname(data.nickname ?? "");
      setSaved(true);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save nickname");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-5 rounded-2xl border border-line bg-card p-6"
    >
      <div className="space-y-2">
        <label htmlFor="nickname" className="block text-sm font-medium text-ink">
          Nickname
        </label>
        <input
          id="nickname"
          type="text"
          value={nickname}
          maxLength={MAX_NICKNAME_LENGTH}
          onChange={(event) => {
            setNickname(event.target.value);
            setSaved(false);
          }}
          placeholder="How you want to appear in the header"
          className="w-full rounded-xl border border-line bg-page px-4 py-2.5 text-ink outline-none transition placeholder:text-muted/60 focus:border-accent focus:ring-2 focus:ring-accent/30"
        />
        <p className="text-xs text-muted">
          Leave blank to use your Google name.
        </p>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-accent">
          {error}
        </p>
      ) : null}
      {saved ? (
        <p role="status" className="text-sm text-muted">
          Nickname saved.
        </p>
      ) : null}

      <button
        type="submit"
        disabled={saving}
        className="inline-flex items-center justify-center rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
      >
        {saving ? "Saving…" : "Save nickname"}
      </button>
    </form>
  );
}
