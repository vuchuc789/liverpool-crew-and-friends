// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BillSplitSummary } from "@/lib/bill-splitter/types";

const { pushMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
  usePathname: () => "/tools/bill-splitter",
}));

import { BillSplitterLobby } from "@/app/tools/bill-splitter/bill-splitter-lobby";

function makeSummary(
  overrides: Partial<BillSplitSummary> = {},
): BillSplitSummary {
  return {
    id: "split-1",
    name: "Dinner",
    ownerId: "u1",
    participantCount: 3,
    entryCount: 5,
    isParticipant: true,
    isOwner: true,
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

type FetchHandler = (
  method: string,
  url: string,
  body: unknown,
) => Response | Promise<Response>;

function stubFetch(handler: FetchHandler) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    let body: unknown;
    if (typeof init?.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    return handler(method, url, body);
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

beforeEach(() => {
  pushMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("BillSplitterLobby", () => {
  it("loads and renders split group summaries", async () => {
    stubFetch((method, url) => {
      if (method === "GET" && url === "/api/bill-splitter/groups") {
        return jsonResponse({
          groups: [
            makeSummary({
              id: "split-1",
              name: "Dinner",
              participantCount: 3,
              entryCount: 5,
              isOwner: true,
            }),
            makeSummary({
              id: "split-2",
              name: "Weekend trip",
              participantCount: 4,
              entryCount: 2,
              isOwner: false,
            }),
          ],
        });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<BillSplitterLobby />);

    expect(await screen.findByText("Dinner")).toBeTruthy();
    expect(screen.getByText("Weekend trip")).toBeTruthy();
    expect(screen.getByText("3 participants")).toBeTruthy();
    expect(screen.getByText("5 additions")).toBeTruthy();
    expect(screen.getByText("4 participants")).toBeTruthy();
    expect(screen.getByText("2 additions")).toBeTruthy();
    expect(screen.getByText("Owner")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Dinner/ }).getAttribute("href"),
    ).toBe("/tools/bill-splitter/split-1");
  });

  it("creates a split and navigates to its detail page", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch((method, url) => {
      if (method === "GET" && url === "/api/bill-splitter/groups") {
        return jsonResponse({ groups: [] });
      }
      if (method === "POST" && url === "/api/bill-splitter/groups") {
        return jsonResponse(
          { group: makeSummary({ id: "split-1", name: "Dinner" }) },
          201,
        );
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<BillSplitterLobby />);

    await screen.findByText("No splits yet.");
    await user.type(screen.getByLabelText("Split name"), "Dinner");
    await user.click(screen.getByRole("button", { name: "Create split" }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/tools/bill-splitter/split-1");
    });
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input) === "/api/bill-splitter/groups" &&
          (init?.method ?? "GET").toUpperCase() === "POST" &&
          JSON.stringify(JSON.parse(String(init?.body))) ===
            JSON.stringify({ name: "Dinner" }),
      ),
    ).toBe(true);
  });

  it("shows empty and error states", async () => {
    const user = userEvent.setup();
    stubFetch((method, url) => {
      if (method === "GET" && url === "/api/bill-splitter/groups") {
        return jsonResponse({ groups: [] });
      }
      if (method === "POST" && url === "/api/bill-splitter/groups") {
        return jsonResponse({ error: "Split name already exists" }, 409);
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    const { unmount } = render(<BillSplitterLobby />);

    expect(await screen.findByText("No splits yet.")).toBeTruthy();

    await user.type(screen.getByLabelText("Split name"), "Dinner");
    await user.click(screen.getByRole("button", { name: "Create split" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Split name already exists");
    expect(screen.getByText("No splits yet.")).toBeTruthy();
    expect(pushMock).not.toHaveBeenCalled();

    unmount();
    vi.unstubAllGlobals();

    stubFetch((method, url) => {
      if (method === "GET" && url === "/api/bill-splitter/groups") {
        return jsonResponse({ error: "Failed to load splits" }, 500);
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<BillSplitterLobby />);

    const loadAlert = await screen.findByRole("alert");
    expect(loadAlert.textContent).toContain("Failed to load splits");
  });
});
