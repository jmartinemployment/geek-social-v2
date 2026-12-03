import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["dist/**", "out/**", "node_modules/**"]),
  ...tseslint.configs.recommendedTypeChecked,
  { languageOptions: { parserOptions: { projectService: { allowDefaultProject: ["eslint.config.js", "forge.config.js"] }, tsconfigRootDir: import.meta.dirname } } },
  { files: ["src/screen/**/*.{ts,tsx}"], ...reactHooks.configs.flat["recommended-latest"] },
  // A stand-in answers with a promise because what it stands in for does, whether it waits or not.
  { files: ["**/*.test.ts", "src/test/**"], rules: { "@typescript-eslint/require-await": "off", "@typescript-eslint/no-floating-promises": "off" } },
  { files: ["*.config.*"], ...tseslint.configs.disableTypeChecked },
]);
