import { describe, expect, it } from "vitest";

import { colors, radii } from "./index";

describe("design tokens", () => {
  it("exports stable token groups", () => {
    expect(colors.ink).toBe("#203042");
    expect(colors.sandDark).toBe("#D9CFBA");
    expect(radii.pill).toBe(999);
  });
});
