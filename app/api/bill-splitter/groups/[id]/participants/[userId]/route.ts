import { connection } from "next/server";
import { isBillSplitId } from "@/lib/bill-splitter/ids";
import { removeParticipant } from "@/lib/bill-splitter/store";
import { errorResponse, getBillSplitterUser } from "../../../../guard";

const SPLIT_NOT_FOUND = { error: "Split not found" };

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; userId: string }> },
) {
  await connection();

  const auth = await getBillSplitterUser(request);
  if (auth.response) {
    return auth.response;
  }

  const { id, userId } = await params;
  if (!isBillSplitId(id)) {
    return Response.json(SPLIT_NOT_FOUND, { status: 404 });
  }

  try {
    const snapshot = await removeParticipant(auth.user, id, userId);
    return Response.json({ snapshot });
  } catch (error) {
    return errorResponse(error);
  }
}
