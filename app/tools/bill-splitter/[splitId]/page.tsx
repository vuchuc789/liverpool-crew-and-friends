import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AppHeader } from "@/app/app-header";
import { requireMember } from "@/lib/authz";
import { isBillSplitId } from "@/lib/bill-splitter/ids";
import { getSnapshotForUser } from "@/lib/bill-splitter/store";
import { BillSplitClient } from "./bill-split-client";

export const instant = false;

export default async function BillSplitDetailPage({
  params,
}: {
  params: Promise<{ splitId: string }>;
}) {
  await connection();
  const user = await requireMember();
  const { splitId } = await params;
  if (!isBillSplitId(splitId)) {
    redirect("/tools/bill-splitter");
  }
  const snapshot = await getSnapshotForUser(user, splitId);

  if (!snapshot) {
    redirect("/tools/bill-splitter");
  }

  return (
    <div className="relative min-h-full overflow-hidden">
      <div
        aria-hidden
        className="theme-glow pointer-events-none absolute inset-x-0 top-0 -z-0 h-[520px]"
      />
      <AppHeader user={user} />
      <main className="relative z-10 mx-auto flex w-full max-w-3xl flex-col px-6 py-12 sm:py-16">
        <BillSplitClient initialSnapshot={snapshot} />
      </main>
    </div>
  );
}
