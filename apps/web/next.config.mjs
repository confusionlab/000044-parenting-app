/** @type {import("next").NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    "@repo/convex",
    "@repo/design-tokens",
    "@repo/domain",
    "@repo/ui-web",
    "@repo/game-world-content",
  ],
};

export default nextConfig;
