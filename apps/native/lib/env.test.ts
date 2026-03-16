import { afterEach, describe, expect, it, vi } from "vitest";

import { getNativeEnvStatus } from "./env";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getNativeEnvStatus", () => {
  it("returns configured Expo env values", () => {
    vi.stubEnv("EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_test_123");
    vi.stubEnv("EXPO_PUBLIC_CONVEX_URL", "https://convex.example");
    vi.stubEnv("EXPO_PUBLIC_CLERK_SIGN_IN_STRATEGY", "oauth_google");
    vi.stubEnv("EXPO_PUBLIC_KIDS_APP_SCHEME", "grow-kids");
    vi.stubEnv(
      "EXPO_PUBLIC_GAME_WORLD_ASSET_BASE_URL",
      "https://cdn-grow.confusionlab.com",
    );

    expect(getNativeEnvStatus()).toEqual({
      hasClerk: true,
      hasConvex: true,
      clerkPublishableKey: "pk_test_123",
      convexUrl: "https://convex.example",
      signInStrategy: "oauth_google",
      kidsAppScheme: "grow-kids",
      gameWorldAssetBaseUrl: "https://cdn-grow.confusionlab.com",
    });
  });

  it("treats empty and whitespace Expo env values as missing", () => {
    vi.stubEnv("EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY", " ");
    vi.stubEnv("EXPO_PUBLIC_CONVEX_URL", "");
    vi.stubEnv("EXPO_PUBLIC_CLERK_SIGN_IN_STRATEGY", "   ");
    vi.stubEnv("EXPO_PUBLIC_KIDS_APP_SCHEME", " ");
    vi.stubEnv("EXPO_PUBLIC_GAME_WORLD_ASSET_BASE_URL", " ");

    expect(getNativeEnvStatus()).toEqual({
      hasClerk: false,
      hasConvex: false,
      clerkPublishableKey: null,
      convexUrl: null,
      signInStrategy: null,
      kidsAppScheme: "grow-kids",
      gameWorldAssetBaseUrl: null,
    });
  });
});
