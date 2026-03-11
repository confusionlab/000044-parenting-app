import { afterEach, describe, expect, it, vi } from "vitest";

import { getWebEnvStatus } from "./env";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getWebEnvStatus", () => {
  it("reports configured keys when present", () => {
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_test_123");
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://convex.example");

    expect(getWebEnvStatus()).toEqual({
      hasClerk: true,
      hasConvex: true,
    });
  });

  it("treats empty and whitespace values as missing", () => {
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "   ");
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "");

    expect(getWebEnvStatus()).toEqual({
      hasClerk: false,
      hasConvex: false,
    });
  });
});
