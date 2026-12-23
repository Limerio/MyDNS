import { defineConfig } from "oxlint";

export default defineConfig({
  ignorePatterns: ["**/routeTree.gen.ts"],
  plugins: ["jsx-a11y", "react", "import", "typescript", "unicorn"],
  jsPlugins: ["./tools/oxlint/plugin.mjs"],
  options: {
    typeAware: true,
    typeCheck: true,
    denyWarnings: true,
  },
  rules: {
    "no-console": "error",
    "mydns/no-comments": "error",
    "mydns/no-switch": "error",
    "mydns/arrow-functions-only": "error",
    "react/prefer-function-component": "error",
    "unicorn/consistent-date-clone": "error",
    "jsx-a11y/alt-text": "error",
    "import/no-cycle": "error",
    "import/default": "error",
    eqeqeq: "error",
    "no-shadow": "error",
    "typescript/consistent-type-imports": "error",
    "typescript/no-explicit-any": "error",
    "typescript/no-misused-promises": "error",
    "typescript/no-unnecessary-type-assertion": "error",
    "typescript/no-unsafe-argument": "error",
    "typescript/no-unsafe-assignment": "error",
    "typescript/no-unsafe-call": "error",
    "typescript/no-unsafe-member-access": "error",
    "typescript/no-unsafe-return": "error",
  },
  overrides: [
    {
      files: ["**/*.mjs"],
      rules: {
        "typescript/no-unsafe-argument": "off",
        "typescript/no-unsafe-assignment": "off",
        "typescript/no-unsafe-call": "off",
        "typescript/no-unsafe-member-access": "off",
        "typescript/no-unsafe-return": "off",
      },
    },
    {
      files: ["packages/shared/**"],
      rules: {
        "import/no-nodejs-modules": "error",
      },
    },
    {
      files: ["packages/shared/src/schema.ts"],
      rules: {
        "mydns/no-comments": "off",
      },
    },
    {
      files: ["apps/frontend/src/routes/_app/requetes.tsx"],
      rules: {
        "react/incompatible-library": "off",
      },
    },
  ],
});
