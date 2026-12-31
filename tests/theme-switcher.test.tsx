// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { ThemeSwitcher } from "@/app/theme-switcher";

beforeEach(() => {
  document.documentElement.dataset.theme = "black";
  localStorage.clear();
});

describe("ThemeSwitcher", () => {
  it("sets the theme dataset and persists it to localStorage", async () => {
    const user = userEvent.setup();
    render(<ThemeSwitcher />);

    await user.click(
      screen.getByRole("button", { name: "Pastel pink theme" }),
    );

    expect(document.documentElement.dataset.theme).toBe("pink");
    expect(localStorage.getItem("lcf-theme")).toBe("pink");
  });

  it("marks the existing theme as pressed after effects", async () => {
    document.documentElement.dataset.theme = "yellow";
    localStorage.setItem("lcf-theme", "yellow");

    render(<ThemeSwitcher />);

    const yellow = await screen.findByRole("button", {
      name: "Pastel yellow theme",
      pressed: true,
    });
    expect(yellow).toBeTruthy();
  });

  it("opens a color-swatch dropdown for small screens", async () => {
    const user = userEvent.setup();
    render(<ThemeSwitcher />);

    const trigger = screen.getByRole("button", { name: "Theme" });
    expect(
      screen.queryByRole("button", { name: "Pastel yellow theme option" }),
    ).toBeNull();

    await user.click(trigger);
    await user.click(
      screen.getByRole("button", { name: "Pastel yellow theme option" }),
    );

    expect(document.documentElement.dataset.theme).toBe("yellow");
    expect(localStorage.getItem("lcf-theme")).toBe("yellow");
    expect(
      screen.queryByRole("button", { name: "Pastel yellow theme option" }),
    ).toBeNull();
  });
});
