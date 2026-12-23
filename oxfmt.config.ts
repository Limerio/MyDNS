import { defineConfig } from "oxfmt";

export default defineConfig({
  ignorePatterns: [
    "**/Cargo.toml",
    "packages/shared/openapi.json",
    "packages/shared/src/schema.ts",
  ],
});
