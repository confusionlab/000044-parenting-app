function hasConfiguredValue(value: string | undefined): boolean {
  return Boolean(value && value.trim().length > 0);
}

export function getWebEnvStatus() {
  return {
    hasClerk: hasConfiguredValue(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY),
    hasConvex: hasConfiguredValue(process.env.NEXT_PUBLIC_CONVEX_URL),
  };
}
