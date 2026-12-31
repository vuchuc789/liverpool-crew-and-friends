import { beforeEach, describe, expect, it, vi } from "vitest";

const { handler } = vi.hoisted(() => ({
  handler: vi.fn(async () => new Response("ok")),
}));

vi.mock("@/lib/auth-server", () => ({
  getAuth: () => ({ handler }),
}));

vi.mock("next/server", () => ({
  connection: vi.fn(async () => {}),
}));

import { GET, POST } from "@/app/api/auth/[...all]/route";

beforeEach(() => {
  handler.mockClear();
});

describe("auth route handler", () => {
  it("forwards GET requests to the Better Auth handler", async () => {
    const request = new Request("https://example.com/api/auth/get-session");

    const response = await GET(request);

    expect(response).toBeInstanceOf(Response);
    expect(handler).toHaveBeenCalledWith(request);
  });

  it("forwards POST requests to the Better Auth handler", async () => {
    const request = new Request("https://example.com/api/auth/sign-in/social", {
      method: "POST",
    });

    const response = await POST(request);

    expect(response).toBeInstanceOf(Response);
    expect(handler).toHaveBeenCalledWith(request);
  });
});
