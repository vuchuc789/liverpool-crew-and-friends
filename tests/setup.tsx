import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => {
    const { fill, unoptimized, ...rest } = props;
    for (const key of [
      "priority",
      "loader",
      "quality",
      "placeholder",
      "blurDataURL",
    ]) {
      delete rest[key];
    }
    const alt = typeof rest.alt === "string" ? rest.alt : "";
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        {...rest}
        alt={alt}
        data-fill={fill ? "true" : undefined}
        data-unoptimized={unoptimized ? "true" : undefined}
      />
    );
  },
}));

afterEach(() => {
  cleanup();
});
