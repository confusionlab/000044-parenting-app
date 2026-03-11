import { describe, expect, it } from "vitest";

import { colors, radii } from "./index";

describe("design tokens", () => {
  it("exports stable token groups", () => {
    expect(colors.ink).toBe("#203042");
    expect(radii.pill).toBe(999);
  });
});
