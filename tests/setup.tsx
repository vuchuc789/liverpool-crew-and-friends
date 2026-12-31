import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

vi.mock("next/image", () => ({
  default: ({
    fill,
    priority,
    loader,
    quality,
    placeholder,
    blurDataURL,
    unoptimized,
    ...rest
  }: Record<string, unknown>) => (
    <img
      {...rest}
      data-fill={fill ? "true" : undefined}
      data-unoptimized={unoptimized ? "true" : undefined}
    />
  ),
}));

afterEach(() => {
  cleanup();
});
