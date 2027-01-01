import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AppHeader } from "@/app/app-header";
import { requireMember } from "@/lib/authz";
import { getRoomSnapshotForUser } from "@/lib/codenames/actions";
import { isCodenamesRoomId } from "@/lib/codenames/ids";
import { CodenamesRoomClient } from "./codenames-room-client";

export const instant = false;

export default async function RoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  await connection();
  const user = await requireMember();
  const { roomId } = await params;
  if (!isCodenamesRoomId(roomId)) {
    redirect("/games");
  }
  const snapshot = await getRoomSnapshotForUser(user.id, roomId);

  if (!snapshot) {
    redirect("/games");
  }

  return (
    <div className="relative min-h-full overflow-hidden">
      <div
        aria-hidden
        className="theme-glow pointer-events-none absolute inset-x-0 top-0 -z-0 h-[520px]"
      />
      <AppHeader user={user} />
      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-col px-6 py-12 sm:py-16">
        <CodenamesRoomClient roomId={roomId} initialSnapshot={snapshot} />
      </main>
    </div>
  );
}
