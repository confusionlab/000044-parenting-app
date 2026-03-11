import { Badge, Card, Shell, Stack, TopBar } from "@repo/ui-web";

export function MissingConfigScreen({
  hasClerk,
  hasConvex,
}: {
  hasClerk: boolean;
  hasConvex: boolean;
}) {
  return (
    <Shell>
      <div style={{ maxWidth: 880, margin: "0 auto", padding: "48px 20px 80px" }}>
        <TopBar title="Parent app" subtitle="Add the real provider keys to unlock the live product." />
        <Card tone="sand" title="Config needed" subtitle="The app is wired to Clerk and Convex.">
          <Stack>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <Badge tone={hasClerk ? "grass" : "danger"}>
                {hasClerk ? "Clerk ready" : "Missing NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY"}
              </Badge>
              <Badge tone={hasConvex ? "grass" : "danger"}>
                {hasConvex ? "Convex ready" : "Missing NEXT_PUBLIC_CONVEX_URL"}
              </Badge>
            </div>
            <p style={{ margin: 0, color: "var(--color-ink-soft)" }}>
              The screens, mutations, and auth boundaries are implemented. Runtime sign-in will stay blocked until the
              real keys are present.
            </p>
          </Stack>
        </Card>
      </div>
    </Shell>
  );
}
