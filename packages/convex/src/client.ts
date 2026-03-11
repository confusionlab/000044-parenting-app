function getConfiguredEnvValue(...values: Array<string | undefined>): string | null {
  for (const value of values) {
    if (value && value.trim().length > 0) {
      return value;
    }
  }

  return null;
}

export function getConvexUrl(): string {
  const value = getConfiguredEnvValue(
    process.env.NEXT_PUBLIC_CONVEX_URL,
    process.env.EXPO_PUBLIC_CONVEX_URL,
    process.env.CONVEX_URL,
  );
  if (!value) {
    throw new Error("Missing Convex URL. Set NEXT_PUBLIC_CONVEX_URL or EXPO_PUBLIC_CONVEX_URL.");
  }
  return value;
}
