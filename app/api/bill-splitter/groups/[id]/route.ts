import { connection } from "next/server";
import { isBillSplitId } from "@/lib/bill-splitter/ids";
import {
  deleteGroup,
  getSnapshotForUser,
  renameGroup,
} from "@/lib/bill-splitter/store";
import { errorResponse, getBillSplitterUser, parseJsonObject } from "../../guard";

const SPLIT_NOT_FOUND = { error: "Split not found" };

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  await connection();

  const auth = await getBillSplitterUser(request);
  if (auth.response) {
    return auth.response;
  }

  const { id } = await params;
  if (!isBillSplitId(id)) {
    return Response.json(SPLIT_NOT_FOUND, { status: 404 });
  }

  try {
    const snapshot = await getSnapshotForUser(auth.user, id);
    if (!snapshot) {
      return Response.json(SPLIT_NOT_FOUND, { status: 404 });
    }
    return Response.json({ snapshot });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  await connection();

  const auth = await getBillSplitterUser(request);
  if (auth.response) {
    return auth.response;
  }

  const { id } = await params;
  if (!isBillSplitId(id)) {
    return Response.json(SPLIT_NOT_FOUND, { status: 404 });
  }

  const body = await parseJsonObject(request);
  if (body.response) {
    return body.response;
  }

  try {
    const snapshot = await renameGroup(auth.user, id, body.value.name);
    return Response.json({ snapshot });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  await connection();

  const auth = await getBillSplitterUser(request);
  if (auth.response) {
    return auth.response;
  }

  const { id } = await params;
  if (!isBillSplitId(id)) {
    return Response.json(SPLIT_NOT_FOUND, { status: 404 });
  }

  try {
    await deleteGroup(auth.user, id);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
