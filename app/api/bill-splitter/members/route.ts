import { connection } from "next/server";
import { listMembers } from "@/lib/bill-splitter/store";
import { errorResponse, getBillSplitterUser } from "../guard";

export async function GET(request: Request) {
  await connection();

  const auth = await getBillSplitterUser(request);
  if (auth.response) {
    return auth.response;
  }

  try {
    const members = await listMembers();
    return Response.json({ members });
  } catch (error) {
    return errorResponse(error);
  }
}
