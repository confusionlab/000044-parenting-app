"use client";

import { useState, type ReactNode } from "react";
import { ClerkProvider, useAuth } from "@clerk/clerk-expo";
import { tokenCache } from "@clerk/clerk-expo/token-cache";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ConvexReactClient } from "convex/react";
import { SafeAreaProvider } from "react-native-safe-area-context";

export function NativeProviders({
  children,
  clerkPublishableKey,
  convexUrl,
}: {
  children: ReactNode;
  clerkPublishableKey: string;
  convexUrl: string;
}) {
  const [client] = useState(() => new ConvexReactClient(convexUrl));

  return (
    <ClerkProvider publishableKey={clerkPublishableKey} tokenCache={tokenCache}>
      <SafeAreaProvider>
        <ConvexProviderWithClerk client={client} useAuth={useAuth}>
          {children}
        </ConvexProviderWithClerk>
      </SafeAreaProvider>
    </ClerkProvider>
  );
}
