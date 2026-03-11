import { AppShell } from "../../components/app-shell";
import { MissingConfigScreen } from "../../components/missing-config";
import { AppProviders } from "../../components/providers";
import { getWebEnvStatus } from "../../lib/env";

export default function ApprovalsPage() {
  const env = getWebEnvStatus();
  if (!env.hasClerk || !env.hasConvex) {
    return <MissingConfigScreen {...env} />;
  }
  return (
    <AppProviders convexUrl={process.env.NEXT_PUBLIC_CONVEX_URL!}>
      <AppShell section="approvals" />
    </AppProviders>
  );
}
