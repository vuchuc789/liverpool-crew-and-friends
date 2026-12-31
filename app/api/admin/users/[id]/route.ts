import { getRequestUser } from "@/lib/authz";
import { isRole } from "@/lib/roles";
import { findUserById, updateUserRole } from "@/lib/user-store";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getRequestUser(request);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role !== "admin") {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as {
    role?: unknown;
  } | null;
  if (!body || !isRole(body.role)) {
    return Response.json({ error: "Invalid role" }, { status: 400 });
  }
  const role = body.role;

  const { id } = await params;
  const target = await findUserById(id);
  if (!target) {
    return Response.json({ error: "User not found" }, { status: 404 });
  }
  if (target.protected) {
    return Response.json(
      { error: "The protected admin's role cannot be changed" },
      { status: 403 },
    );
  }

  const updated = await updateUserRole(id, role);
  if (!updated) {
    return Response.json({ error: "User not found" }, { status: 404 });
  }
  return Response.json({ user: updated });
}
