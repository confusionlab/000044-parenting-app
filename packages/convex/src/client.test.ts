import { afterEach, describe, expect, it, vi } from "vitest";

import { getConvexUrl } from "./client";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getConvexUrl", () => {
  it("prefers Next.js public env when available", () => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://next.example");
    vi.stubEnv("EXPO_PUBLIC_CONVEX_URL", "https://expo.example");
    vi.stubEnv("CONVEX_URL", "https://server.example");

    expect(getConvexUrl()).toBe("https://next.example");
  });

  it("falls back to Expo public env", () => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "");
    vi.stubEnv("EXPO_PUBLIC_CONVEX_URL", "https://expo.example");

    expect(getConvexUrl()).toBe("https://expo.example");
  });

  it("falls back to server env", () => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "");
    vi.stubEnv("EXPO_PUBLIC_CONVEX_URL", "");
    vi.stubEnv("CONVEX_URL", "https://server.example");

    expect(getConvexUrl()).toBe("https://server.example");
  });

  it("throws when no Convex URL is configured", () => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "");
    vi.stubEnv("EXPO_PUBLIC_CONVEX_URL", "");
    vi.stubEnv("CONVEX_URL", "");

    expect(() => getConvexUrl()).toThrow(/Missing Convex URL/);
  });
});
