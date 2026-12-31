"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";

type Provider = "google" | "facebook";

const providers: { provider: Provider; label: string }[] = [
  { provider: "google", label: "Continue with Google" },
  { provider: "facebook", label: "Continue with Facebook" },
];

export function LoginButtons({
  googleEnabled = true,
  facebookEnabled = false,
}: {
  googleEnabled?: boolean;
  facebookEnabled?: boolean;
}) {
  const [pending, setPending] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const availableProviders = providers.filter(({ provider }) =>
    provider === "google" ? googleEnabled : facebookEnabled,
  );

  async function handleSignIn(provider: Provider) {
    setPending(provider);
    setError(null);
    try {
      const result = await authClient.signIn.social({
        provider,
        callbackURL: "/",
      });
      if (
        result &&
        typeof result === "object" &&
        "error" in result &&
        result.error
      ) {
        setError("Unable to sign in. Please try again.");
      }
    } catch {
      setError("Unable to sign in. Please try again.");
    } finally {
      setPending(null);
    }
  }

  if (availableProviders.length === 0) {
    return (
      <p role="status" className="text-sm text-muted">
        Sign-in is not configured yet.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {availableProviders.map(({ provider, label }) => (
        <button
          key={provider}
          type="button"
          disabled={pending !== null}
          aria-busy={pending === provider}
          onClick={() => handleSignIn(provider)}
          className="inline-flex w-full items-center justify-center rounded-full border border-line bg-card px-5 py-3 text-sm font-semibold text-ink transition hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-60"
        >
          {label}
        </button>
      ))}
      {error ? (
        <p role="alert" className="text-sm text-accent">
          {error}
        </p>
      ) : null}
    </div>
  );
}
