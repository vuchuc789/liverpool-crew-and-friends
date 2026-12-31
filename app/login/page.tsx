import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getSessionUser } from "@/lib/authz";
import { LoginButtons } from "./login-buttons";

export const instant = false;

export default async function LoginPage() {
  await connection();
  const user = await getSessionUser();
  if (user) {
    redirect(user.role === "guest" ? "/pending" : "/");
  }

  return (
    <div className="relative flex min-h-full flex-1 items-center justify-center overflow-hidden px-4 py-16">
      <div
        aria-hidden
        className="theme-glow pointer-events-none absolute inset-x-0 top-0 -z-0 h-[520px]"
      />
      <main className="relative z-10 w-full max-w-md">
        <div className="rounded-3xl border border-line bg-card/80 p-8 shadow-sm backdrop-blur-xl sm:p-10">
          <span className="flex size-10 items-center justify-center rounded-xl bg-accent font-display text-xl leading-none text-accent-ink">
            LC
          </span>
          <p className="mt-6 text-[11px] font-medium tracking-[0.18em] text-muted uppercase">
            Liverpool Crew &amp; Friends
          </p>
          <h1 className="mt-2 font-display text-5xl leading-none tracking-tight text-ink">
            Sign in
          </h1>
          <p className="mt-4 text-base leading-relaxed text-muted">
            Sign in to see the photos and videos from the crew.
          </p>
          <div className="mt-8">
            <LoginButtons
              googleEnabled={Boolean(
                process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
              )}
              facebookEnabled={Boolean(
                process.env.FACEBOOK_CLIENT_ID &&
                  process.env.FACEBOOK_CLIENT_SECRET,
              )}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
