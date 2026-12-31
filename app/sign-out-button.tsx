"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

const SIGN_OUT_ERROR = "Unable to sign out. Please try again.";

function getSignOutErrorMessage(result: unknown): string | null {
  if (!result || typeof result !== "object" || !("error" in result)) {
    return null;
  }
  const error = (result as { error?: unknown }).error;
  if (!error) {
    return null;
  }
  if (typeof error === "string") {
    return error || SIGN_OUT_ERROR;
  }
  if (
    typeof error === "object" &&
    "message" in error &&
    typeof (error as { message?: unknown }).message === "string"
  ) {
    return (error as { message: string }).message || SIGN_OUT_ERROR;
  }
  return SIGN_OUT_ERROR;
}

export async function performSignOut(): Promise<string | null> {
  try {
    const result = await authClient.signOut();
    return getSignOutErrorMessage(result);
  } catch (caught) {
    return caught instanceof Error && caught.message
      ? caught.message
      : SIGN_OUT_ERROR;
  }
}

export function SignOutButton({
  variant = "button",
}: {
  variant?: "button" | "text";
} = {}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut() {
    setPending(true);
    setError(null);
    const message = await performSignOut();
    if (message) {
      setError(message);
      setPending(false);
      return;
    }
    router.push("/login");
    router.refresh();
    setPending(false);
  }

  if (variant === "text") {
    return (
      <div className="mt-0.5 text-right">
        <button
          type="button"
          disabled={pending}
          onClick={handleSignOut}
          className="text-[11px] text-muted underline underline-offset-2 transition hover:text-ink disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? "Signing out…" : "Sign out"}
        </button>
        {error ? (
          <p role="alert" className="mt-1 text-[10px] text-accent">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={handleSignOut}
        className="inline-flex items-center justify-center rounded-full border border-line bg-card px-5 py-3 text-sm font-semibold text-ink transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-60"
      >
        Sign out
      </button>
      {error ? (
        <p role="alert" className="mt-2 text-xs text-accent">
          {error}
        </p>
      ) : null}
    </div>
  );
}
