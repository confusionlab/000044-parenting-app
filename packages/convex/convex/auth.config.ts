import { getClerkIssuerDomain } from "./lib/clerk";

const clerkIssuerDomain = getClerkIssuerDomain();

export default {
  providers: [
    {
      domain: clerkIssuerDomain,
      applicationID: "convex",
    },
  ],
};
