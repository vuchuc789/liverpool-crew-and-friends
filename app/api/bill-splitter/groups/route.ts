import { connection } from "next/server";
import { createGroup, listGroupsForUser } from "@/lib/bill-splitter/store";
import { errorResponse, getBillSplitterUser, parseJsonObject } from "../guard";

export async function GET(request: Request) {
  await connection();

  const auth = await getBillSplitterUser(request);
  if (auth.response) {
    return auth.response;
  }

  try {
    const groups = await listGroupsForUser(auth.user);
    return Response.json({ groups });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  await connection();

  const auth = await getBillSplitterUser(request);
  if (auth.response) {
    return auth.response;
  }

  const body = await parseJsonObject(request);
  if (body.response) {
    return body.response;
  }

  try {
    const group = await createGroup(auth.user, body.value.name);
    return Response.json({ group }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
