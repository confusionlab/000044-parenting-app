/** @type {import("next").NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    "@repo/design-tokens",
    "@repo/game-world-content",
    "@repo/game-world-runtime",
    "@repo/game-world-schema",
    "@repo/ui-web",
  ],
};

export default nextConfig;
