import { getRequestUser, type SessionUser } from "@/lib/authz";
import { CodenamesError, type CodenamesErrorCode } from "@/lib/codenames/types";

const ERROR_STATUS: Record<CodenamesErrorCode, number> = {
  BAD_REQUEST: 400,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
};

export type GamesUserResult =
  | { user: SessionUser; response?: never }
  | { user?: never; response: Response };

export async function getGamesUser(
  request: Request,
): Promise<GamesUserResult> {
  const user = await getRequestUser(request);
  if (!user) {
    return {
      response: Response.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (user.role !== "member" && user.role !== "admin") {
    return {
      response: Response.json({ error: "Forbidden" }, { status: 403 }),
    };
  }
  return { user };
}

export function errorResponse(error: unknown): Response {
  if (error instanceof CodenamesError) {
    return Response.json(
      { error: error.message },
      { status: ERROR_STATUS[error.code] ?? 400 },
    );
  }
  console.error("Codenames room route failed", error);
  return Response.json(
    { error: "Internal server error" },
    { status: 500 },
  );
}

export type JsonObjectResult =
  | { value: Record<string, unknown>; response?: never }
  | { value?: never; response: Response };

export async function parseOptionalJsonObject(
  request: Request,
): Promise<JsonObjectResult> {
  let text: string;
  try {
    text = await request.text();
  } catch {
    return {
      response: Response.json({ error: "Invalid JSON body" }, { status: 400 }),
    };
  }
  if (!text.trim()) {
    return { value: {} };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return {
      response: Response.json({ error: "Invalid JSON body" }, { status: 400 }),
    };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {
      response: Response.json(
        { error: "Request body must be a JSON object" },
        { status: 400 },
      ),
    };
  }
  return { value: parsed as Record<string, unknown> };
}
