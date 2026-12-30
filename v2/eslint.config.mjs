// For more info, see https://github.com/storybookjs/eslint-plugin-storybook#configuration-flat-config-format
import storybook from "eslint-plugin-storybook";
import security from "eslint-plugin-security";

import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  ...storybook.configs["flat/recommended"],
  security.configs.recommended,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Convex generated files
    "convex/_generated/**",
    // Coverage files
    "coverage/**",
    // Serwist-generated service worker (minified third-party code)
    "public/sw.js",
    // Local scratch dir for the "remember" feature (gitignored, not source)
    ".remember/**",
    // Gitignored build output and local caches, so `eslint .` reads only source (Nov 25 2026: its only findings).
    ".vitest-cache/**",
    "sdk/dist/**",
    "scratchpad/**",
    "tmp/**",
    // The mail Worker's bundle (workers/mail/build.mjs)
    "workers/mail/dist/**",
  ]),
  // eslint-plugin-react v7.37.5's detectReactVersion() calls the old
  // contextOrFilename.getFilename() API that ESLint v10 removed, crashing
  // every run. Specifying the version explicitly bypasses that detection.
  {
    settings: {
      react: { version: "19.2" },
    },
  },
  // Custom rule overrides
  {
    rules: {
      // Allow unused variables that start with underscore
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      // Downgrade no-explicit-any to warning (there are many legitimate uses)
      "@typescript-eslint/no-explicit-any": "warn",
      // Downgrade empty interface error to warning (sometimes needed for extensibility)
      "@typescript-eslint/no-empty-object-type": "warn",
      // Disable set-state-in-effect - Many valid patterns like syncing state from props,
      // loading from localStorage, and SSR mounted state trigger this warning
      "react-hooks/set-state-in-effect": "off",
      // Disable incompatible-library warnings from React Compiler - React Hook Form's
      // watch() is a known incompatibility but works correctly
      "react-hooks/incompatible-library": "off",
      // Disable detect-object-injection ONLY (not the whole security plugin).
      // This rule flags every computed member access (obj[key]) as a potential
      // prototype-pollution / property-injection sink. It is near-universally
      // recognized as too noisy and false-positive-prone: it cannot distinguish
      // a safe lookup over a typed Record from an attacker-controlled key. In
      // this codebase it produced 352 warnings, all on legitimate indexing.
      // TypeScript strict mode with `noUncheckedIndexedAccess` already forces us
      // to handle the `T | undefined` result of every index access, which guards
      // the access patterns this rule worries about. All other security/* rules
      // remain enabled.
      "security/detect-object-injection": "off",
    },
  },
  // Less strict rules for test code: the unit tests, their shared helpers
  // (test-utils/) and the browser flows (tests/e2e/).
  {
    files: ["**/*.test.ts", "**/*.test.tsx", "**/__tests__/**", "test-utils/**", "tests/**"],
    rules: {
      // Test files often have unused variables from render destructuring, setup functions, and mocks
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_|^data$|^rfiEntries$|^rfeEntries$",
          varsIgnorePattern: "^_|^container$|^rerender$|^unmount$|^list$|^user$|^beforeEach$|^vi$|^within$|^milestoneMarkers$|^mock|^render|^expected|^beneficiary",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      // Test files often use any for mocking
      "@typescript-eslint/no-explicit-any": "off",
      // Test files may have expression statements for assertions
      "@typescript-eslint/no-unused-expressions": "off",
      // The repo-walking GATE tests (no-glued-jsx-text, no-server-only-in-client,
      // text-contrast, sitemap) read the source tree with paths derived from
      // process.cwd() and build patterns from their own banned-class tables.
      // These two rules exist to catch USER-INPUT reaching fs/RegExp at
      // runtime; a test walking its own repository is the false-positive case
      // by construction, and the warnings had been accumulating as tolerated
      // baseline noise, which teaches people to ignore the linter.
      "security/detect-non-literal-fs-filename": "off",
      "security/detect-non-literal-regexp": "off",
      // The same holds for a slow pattern: a test's pattern reads the
      // repository's own files or a fixed string, so the worst a slow one can
      // cost is a slow test. The rule stays on everywhere a request's text is
      // read.
      "security/detect-unsafe-regex": "off",
    },
  },
  {
    // Next loads its page cache as a CommonJS module, and every path it opens is one Next itself builds from the cache key.
    files: ["page-cache.cjs"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
      "security/detect-non-literal-fs-filename": "off",
    },
  },
  // Tools a person runs on their own machine, or CI runs on the repository:
  // the build, capture and audit scripts, the extension's store pictures, and
  // the SDK's command line. Every path they open is built from their own
  // folder, a list in the repository or the command line of the person
  // running them, and every pattern they build comes from the same places; no
  // request from outside ever reaches them. The rules below look for exactly
  // that request, so here they can only ever be wrong. Both stay on for the
  // site, Convex, the extension's own code and the SDK's library.
  {
    files: ["scripts/**", "extension/store/**", "sdk/src/cli.ts"],
    rules: {
      "security/detect-non-literal-fs-filename": "off",
      "security/detect-non-literal-regexp": "off",
    },
  },
]);

export default eslintConfig;
