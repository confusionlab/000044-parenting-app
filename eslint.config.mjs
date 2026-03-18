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
];
