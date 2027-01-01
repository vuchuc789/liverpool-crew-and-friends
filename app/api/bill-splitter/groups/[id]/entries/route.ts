import { connection } from "next/server";
import { isBillSplitId } from "@/lib/bill-splitter/ids";
import { createEntry } from "@/lib/bill-splitter/store";
import {
  errorResponse,
  getBillSplitterUser,
  parseJsonObject,
} from "../../../guard";

const SPLIT_NOT_FOUND = { error: "Split not found" };

export async function POST(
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
    const snapshot = await createEntry(auth.user, id, body.value);
    return Response.json({ snapshot }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
