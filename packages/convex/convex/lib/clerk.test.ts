import { describe, expect, it } from "vitest";

import { getClerkIssuerDomain } from "./clerk";

describe("getClerkIssuerDomain", () => {
  it("prefers the explicit issuer domain", () => {
    expect(
      getClerkIssuerDomain({
        CLERK_JWT_ISSUER_DOMAIN: "https://issuer.example/",
        CLERK_FRONTEND_API_URL: "https://frontend.example",
      }),
    ).toBe("https://issuer.example");
  });

  it("falls back to the Clerk frontend API URL", () => {
    expect(
      getClerkIssuerDomain({
        CLERK_FRONTEND_API_URL: "https://frontend.example/",
      }),
    ).toBe("https://frontend.example");
  });

  it("rejects Convex-hosted URLs", () => {
    expect(() =>
      getClerkIssuerDomain({
        CLERK_JWT_ISSUER_DOMAIN: "https://deafening-monitor-185.convex.site",
      }),
    ).toThrow(/Invalid Clerk issuer domain/);
  });

  it("throws when no issuer env is configured", () => {
    expect(() => getClerkIssuerDomain({})).toThrow(/Missing Clerk issuer domain/);
  });
});
