import { defineConfig, globalIgnores } from "eslint/config";
import eslintConfigPrettier from "eslint-config-prettier/flat";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const BARE_NODE_BUILTINS = [
  "crypto",
  "fs",
  "fs/promises",
  "path",
  "net",
  "dns",
  "dns/promises",
  "child_process",
  "http",
  "https",
  "os",
  "url",
  "util",
  "stream",
  "buffer",
];

const nodeBuiltinImportRule = [
  "error",
  {
    paths: BARE_NODE_BUILTINS.map((name) => ({
      name,
      message: "Use the 'node:' protocol for Node.js built-in imports.",
    })),
  },
];

const uiRestrictedSyntaxSelectors = [
  {
    selector: 'JSXOpeningElement[name.name="input"]',
    message:
      "Do not use raw <input> outside src/components/ui/. Import <Input /> from '@/components/ui/input'.",
  },
  {
    selector: 'JSXOpeningElement[name.name="button"]',
    message:
      "Do not use raw <button> outside src/components/ui/. Import <Button />, <Chip />, or <SwitchPill /> from '@/components/ui'.",
  },
  {
    selector: 'JSXOpeningElement[name.name="select"]',
    message:
      "Do not use raw <select> outside src/components/ui/. Add or reuse a primitive in 'src/components/ui/'.",
  },
  {
    selector: 'JSXOpeningElement[name.name="textarea"]',
    message:
      "Do not use raw <textarea> outside src/components/ui/. Add or reuse a primitive in 'src/components/ui/'.",
  },
  {
    selector:
      'JSXAttribute[name.name="className"] Literal[value=/\\b(?:bg|text|border|ring|from|to|via)-(?:\\[#[0-9a-fA-F]{3,8}\\]|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\\d{2,3}\\b)/]',
    message:
      "Use Soft Ceramic semantic tokens (card, background, foreground, muted-foreground, border, matcha, ochre, terracotta) instead of raw Tailwind palette or hex color classes.",
  },
  {
    selector:
      'JSXAttribute[name.name="className"] TemplateElement[value.raw=/\\b(?:bg|text|border|ring|from|to|via)-(?:\\[#[0-9a-fA-F]{3,8}\\]|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\\d{2,3}\\b)/]',
    message:
      "Use Soft Ceramic semantic tokens (card, background, foreground, muted-foreground, border, matcha, ochre, terracotta) instead of raw Tailwind palette or hex color classes.",
  },
];

const processEnvRestrictedSyntaxSelector = {
  selector:
    'MemberExpression[object.object.name="process"][object.property.name="env"]',
  message:
    "Import validated configuration from '@/env' instead of reading process.env directly.",
};

const redundantUseClientSelector = {
  selector: 'ExpressionStatement[directive="use client"]',
  message:
    'Only Server-to-Client boundary entrypoints (src/components/fridgematch-app.tsx, src/components/locale-provider.tsx, src/components/vercel-analytics.tsx) may declare "use client". Child modules imported by client components are already in the client graph.',
};

const maxFunctionLinesRule = [
  "error",
  { max: 150, skipBlankLines: true, skipComments: true },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,

  // Stricter bug-catching & type-aware rules for all application TypeScript code (including src/components/ui/**)
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Type-aware async, union, deprecation & assertion safety
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/await-thenable": "error",
      "@typescript-eslint/return-await": ["error", "in-try-catch"],
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/no-unnecessary-type-assertion": "error",
      "@typescript-eslint/no-deprecated": "error",
      "@typescript-eslint/only-throw-error": "error",
      "@typescript-eslint/no-base-to-string": "error",
      "@typescript-eslint/no-redundant-type-constituents": "error",
      "@typescript-eslint/no-duplicate-type-constituents": "error",
      "@typescript-eslint/prefer-optional-chain": "error",

      // Type-only imports, shadowing & runtime hygiene
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      "no-shadow": "off",
      "@typescript-eslint/no-shadow": "error",
      "no-param-reassign": "error",
      "import/no-duplicates": "error",
      "no-restricted-imports": nodeBuiltinImportRule,
      "no-console": "error",
      eqeqeq: ["error", "always"],
      curly: ["error", "all"],
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "max-lines-per-function": maxFunctionLinesRule,

      // React correctness
      "react/self-closing-comp": "error",
    },
  },

  // Deterministic UI consistency + process.env + client-boundary guardrails for app code
  // (must be combined so flat-config blocks do not overwrite no-restricted-syntax)
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    ignores: [
      "src/components/ui/**",
      "src/components/fridgematch-app.tsx",
      "src/components/locale-provider.tsx",
      "src/components/vercel-analytics.tsx",
      "src/env.ts",
      "src/proxy.ts",
      "src/**/*.test.ts",
      "src/**/*.test.tsx",
      "src/**/__tests__/**",
    ],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...uiRestrictedSyntaxSelectors,
        processEnvRestrictedSyntaxSelector,
        redundantUseClientSelector,
      ],
    },
  },

  // Allow "use client" strictly on true Server-to-Client boundary entrypoints
  {
    files: [
      "src/components/fridgematch-app.tsx",
      "src/components/locale-provider.tsx",
      "src/components/vercel-analytics.tsx",
    ],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...uiRestrictedSyntaxSelectors,
        processEnvRestrictedSyntaxSelector,
      ],
    },
  },

  // Keep UI consistency rules active on tests outside src/components/ui/**
  {
    files: ["src/**/*.test.ts", "src/**/*.test.tsx", "src/**/__tests__/**"],
    rules: {
      "no-restricted-syntax": ["error", ...uiRestrictedSyntaxSelectors],
    },
  },

  // Keep process.env and client-boundary guardrails active inside src/components/ui/**
  {
    files: ["src/components/ui/**/*.ts", "src/components/ui/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        processEnvRestrictedSyntaxSelector,
        redundantUseClientSelector,
      ],
    },
  },

  // Keep UI consistency rules active on src/env.ts and src/proxy.ts
  {
    files: ["src/env.ts", "src/proxy.ts"],
    rules: {
      "no-restricted-syntax": ["error", ...uiRestrictedSyntaxSelectors],
    },
  },

  // Hygiene rules for repository scripts
  {
    files: ["scripts/**/*.mjs"],
    rules: {
      "no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      "no-shadow": "error",
      "no-param-reassign": "error",
      eqeqeq: ["error", "always"],
      curly: ["error", "all"],
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-restricted-imports": nodeBuiltinImportRule,
      "max-lines-per-function": maxFunctionLinesRule,
    },
  },

  // Allow console output and long describe() blocks in tests
  {
    files: ["src/**/*.test.ts", "src/**/*.test.tsx", "src/**/__tests__/**"],
    rules: {
      "no-console": "off",
      "max-lines-per-function": "off",
    },
  },

  // Disable ESLint stylistic rules that could conflict with Prettier
  eslintConfigPrettier,

  // Override default ignores of eslint-config-next.
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    ".scannerwork/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
