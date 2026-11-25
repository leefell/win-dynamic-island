import js from "@eslint/js";
import tseslint from "typescript-eslint";
export default tseslint.config(
  {
    ignores: [
      "out/**",
      "node_modules/**",
      "artifacts/**",
      "dist/**",
      ".tools/**",
      "native-bin/**",
      "native/**/obj/**",
      "native/**/bin/**",
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: { "@typescript-eslint/no-explicit-any": "error" },
  },
);
