import { connection } from "next/server";
import { isBillSplitId } from "@/lib/bill-splitter/ids";
import { deleteEntry, updateEntry } from "@/lib/bill-splitter/store";
import {
  errorResponse,
  getBillSplitterUser,
  parseJsonObject,
} from "../../../../guard";

const SPLIT_NOT_FOUND = { error: "Split not found" };
const ENTRY_NOT_FOUND = { error: "Addition not found" };

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; entryId: string }> },
) {
  await connection();

  const auth = await getBillSplitterUser(request);
  if (auth.response) {
    return auth.response;
  }

  const { id, entryId } = await params;
  if (!isBillSplitId(id)) {
    return Response.json(SPLIT_NOT_FOUND, { status: 404 });
  }
  if (!isBillSplitId(entryId)) {
    return Response.json(ENTRY_NOT_FOUND, { status: 404 });
  }

  const body = await parseJsonObject(request);
  if (body.response) {
    return body.response;
  }

  try {
    const snapshot = await updateEntry(auth.user, id, entryId, body.value);
    return Response.json({ snapshot });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; entryId: string }> },
) {
  await connection();

  const auth = await getBillSplitterUser(request);
  if (auth.response) {
    return auth.response;
  }

  const { id, entryId } = await params;
  if (!isBillSplitId(id)) {
    return Response.json(SPLIT_NOT_FOUND, { status: 404 });
  }
  if (!isBillSplitId(entryId)) {
    return Response.json(ENTRY_NOT_FOUND, { status: 404 });
  }

  try {
    const snapshot = await deleteEntry(auth.user, id, entryId);
    return Response.json({ snapshot });
  } catch (error) {
    return errorResponse(error);
  }
}
