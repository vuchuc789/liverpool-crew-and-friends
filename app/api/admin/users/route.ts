import { connection } from "next/server";
import { getRequestUser } from "@/lib/authz";
import { listUsers } from "@/lib/user-store";

export async function GET(request: Request) {
  await connection();
  const user = await getRequestUser(request);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role !== "admin") {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  return Response.json({ users: await listUsers() });
}
