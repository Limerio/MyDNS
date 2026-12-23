import { defineConfig } from "oxlint";

export default defineConfig({
  plugins: ["jsx-a11y", "react", "import", "typescript", "unicorn"],
  jsPlugins: ["./tools/oxlint/plugin.mjs"],
  options: {
    typeAware: true,
    typeCheck: true,
  },
  rules: {
    "no-console": "error",
    "mydns/no-comments": "error",
    "mydns/no-switch": "error",
    "mydns/arrow-functions-only": "error",
    "unicorn/consistent-date-clone": "error",
    "jsx-a11y/alt-text": "error",
    "import/no-cycle": "error",
    "import/default": "error",
  },
  overrides: [
    {
      files: ["packages/shared/**"],
      rules: {
        "import/no-nodejs-modules": "error",
      },
    },
    {
      files: ["apps/frontend/src/pages/QueriesPage.tsx"],
      rules: {
        "react/incompatible-library": "off",
      },
    },
  ],
});
