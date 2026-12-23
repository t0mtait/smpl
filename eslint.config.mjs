import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "node_modules/**", ".test-build/**", "next-env.d.ts", "scripts/**", "tests/**"] },
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      // React Compiler checks, new in eslint-config-next 16. They flag working
      // patterns here (state synced in effects, callbacks declared later, a
      // latest-callback ref), so they warn until the components are revisited.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/refs": "warn",
      "react/no-unescaped-entities": "off",
      // The codebase uses a few deliberate `any`s around the Stripe SDK types.
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
];

export default config;
