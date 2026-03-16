function readConfiguredValue(value: string | undefined): string | null {
  return value && value.trim().length > 0 ? value : null;
}

export function getNativeEnvStatus() {
  const clerkPublishableKey = readConfiguredValue(process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY);
  const convexUrl = readConfiguredValue(process.env.EXPO_PUBLIC_CONVEX_URL);
  const signInStrategy = readConfiguredValue(process.env.EXPO_PUBLIC_CLERK_SIGN_IN_STRATEGY);
  const kidsAppScheme =
    readConfiguredValue(process.env.EXPO_PUBLIC_KIDS_APP_SCHEME) ?? "grow-kids";
  const gameWorldAssetBaseUrl = readConfiguredValue(
    process.env.EXPO_PUBLIC_GAME_WORLD_ASSET_BASE_URL,
  );

  return {
    hasClerk: Boolean(clerkPublishableKey),
    hasConvex: Boolean(convexUrl),
    clerkPublishableKey,
    convexUrl,
    signInStrategy,
    kidsAppScheme,
    gameWorldAssetBaseUrl,
  };
}
