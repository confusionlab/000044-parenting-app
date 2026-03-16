import { MissingConfigScreen } from "../components/missing-config";
import { NativeProviders } from "../components/providers";
import { NativeShell } from "../components/native-shell";
import { getNativeEnvStatus } from "../lib/env";

export default function NativeIndexPage() {
  const env = getNativeEnvStatus();

  if (!env.hasClerk || !env.hasConvex) {
    return <MissingConfigScreen {...env} />;
  }

  return (
    <NativeProviders
      clerkPublishableKey={env.clerkPublishableKey!}
      convexUrl={env.convexUrl!}
    >
      <NativeShell
        signInStrategy={env.signInStrategy}
        kidsAppScheme={env.kidsAppScheme}
      />
    </NativeProviders>
  );
}
