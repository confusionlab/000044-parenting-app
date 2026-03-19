import type { ExpoConfig } from "expo/config";

function readEnv(name: string) {
  const value = process.env[name];
  return value && value.trim().length > 0 ? value.trim() : undefined;
}

const owner = readEnv("EXPO_OWNER");
const scheme = readEnv("EXPO_SCHEME") ?? "com.confusionlab.parenting";
const iosBundleIdentifier =
  readEnv("EXPO_IOS_BUNDLE_IDENTIFIER") ?? "com.confusionlab.parenting";
const androidPackage =
  readEnv("EXPO_ANDROID_PACKAGE") ?? "com.confusionlab.parenting";
const easProjectId =
  readEnv("EAS_PROJECT_ID") ?? "746e2ef2-773f-40c0-90e9-dfd55039431d";

const config: ExpoConfig = {
  name: "Confusion Lab Parenting",
  slug: "grow",
  version: "1.0.0",
  scheme,
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "light",
  splash: {
    image: "./assets/splash.png",
    resizeMode: "contain",
    backgroundColor: "#ffffff",
  },
  updates: {
    fallbackToCacheTimeout: 0,
  },
  assetBundlePatterns: ["**/*"],
  ios: {
    supportsTablet: true,
    bundleIdentifier: iosBundleIdentifier,
  },
  android: {
    adaptiveIcon: {
      foregroundImage: "./assets/adaptive-icon.png",
      backgroundColor: "#FFFFFF",
    },
    package: androidPackage,
  },
  web: {
    favicon: "./assets/favicon.png",
    bundler: "metro",
  },
  plugins: [
    "expo-router",
    "expo-web-browser",
    [
      "expo-font",
      {
        fonts: [
          "./assets/fonts/Nunito-Regular.ttf",
          "./assets/fonts/Nunito-ExtraBold.ttf",
        ],
      },
    ],
    [
      "expo-image-picker",
      {
        photosPermission:
          "Allow Confusion Lab Parenting to pick private images for family customization.",
      },
    ],
  ],
  extra: {
    router: {},
    eas: easProjectId ? { projectId: easProjectId } : undefined,
  },
  owner: owner ?? "confusionlab",
};

export default config;
