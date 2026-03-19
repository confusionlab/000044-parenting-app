import tseslint from "typescript-eslint";

const tsFiles = ["**/*.{ts,tsx,mts,cts}"];
const jsFiles = ["**/*.{js,mjs,cjs}"];

export default [
  {
    ignores: [
      "**/.git/**",
      "**/.next/**",
      "**/coverage/**",
      "**/dist/**",
      "**/build/**",
      "**/Builds/**",
      "**/DerivedData/**",
      "**/Pods/**",
      "**/Library/**",
      "**/node_modules/**",
      "**/convex/_generated/**",
      "**/*.d.ts",
      "**/*.tsbuildinfo",
    ],
  },
  ...tseslint.configs.recommended.map((config) => ({
    ...config,
    files: tsFiles,
  })),
  {
    files: jsFiles,
    languageOptions: {
      ecmaVersion: "latest",
      globals: {
        __dirname: "readonly",
        __filename: "readonly",
        console: "readonly",
        module: "readonly",
        process: "readonly",
        require: "readonly",
      },
    },
    rules: {},
  },
  {
    files: [
      "apps/native/**/*.{ts,tsx,mts,cts}",
      "apps/kids-native-shell/react-native/**/*.{ts,tsx,mts,cts}",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "react-native",
              importNames: ["Text", "TextInput"],
              message:
                "Use AppText and AppTextInput from @repo/ui-native so the shared project font is applied consistently.",
            },
          ],
        },
      ],
    },
  },
];
