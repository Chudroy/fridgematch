/** @type {import('dependency-cruiser').IConfiguration} */
const config = {
  forbidden: [
    // --- General dependency hygiene ---
    {
      name: "no-circular",
      severity: "error",
      comment:
        "Runtime circular dependencies cause initialization bugs and tangled modules. Type-only imports are excluded.",
      from: {},
      to: {
        circular: true,
        dependencyTypesNot: ["type-only"],
      },
    },
    {
      name: "no-orphans",
      severity: "error",
      comment:
        "Unreferenced modules indicate dead code (Next.js App Router entrypoints and tests are excluded).",
      from: {
        orphan: true,
        pathNot: [
          "(^|/)\\.[^/]+\\.(?:c|m)?(?:js|ts)$",
          "\\.d\\.ts$",
          "(^|/)tsconfig\\.json$",
          "^src/app/(?:layout|page|loading|error|not-found|global-error|template|default|opengraph-image|twitter-image|icon|robots|sitemap)\\.(?:ts|tsx)$",
          "^src/app/.+/route\\.ts$",
          "^src/app/globals\\.css$",
          "^src/components/ui/index\\.ts$",
          "^src/proxy\\.ts$",
          "\\.(?:test|spec)\\.(?:ts|tsx)$",
          "(^|/)__tests__/",
        ],
      },
      to: {},
    },
    {
      name: "not-to-unresolvable",
      severity: "error",
      comment:
        "Every import must resolve cleanly via tsconfig paths or node_modules.",
      from: {},
      to: {
        couldNotResolve: true,
      },
    },
    {
      name: "no-deprecated-core",
      severity: "error",
      comment: "Avoid deprecated Node.js core modules.",
      from: {},
      to: {
        dependencyTypes: ["deprecated"],
      },
    },
    {
      name: "not-to-dev-dep",
      severity: "error",
      comment:
        "Production source files must not import devDependencies (except PGlite in src/db/index.ts test-only fallback).",
      from: {
        path: "^src/",
        pathNot: [
          "^src/db/index\\.ts$",
          "\\.(?:test|spec)\\.(?:ts|tsx)$",
          "(^|/)__tests__/",
        ],
      },
      to: {
        dependencyTypes: ["npm-dev"],
      },
    },
    {
      name: "no-duplicate-dep-types",
      severity: "warn",
      comment:
        "Avoid listing the same package in both dependencies and devDependencies.",
      from: {},
      to: {
        moreThanOneDependencyType: true,
        dependencyTypesNot: ["type-only"],
      },
    },

    // --- FridgeMatch architectural boundaries ---
    {
      name: "no-server-modules-in-components",
      severity: "error",
      comment:
        "Client UI components must not runtime-import server-only DB, env, auth, billing, search, or Node built-in modules.",
      from: {
        path: "^src/components/",
      },
      to: {
        dependencyTypesNot: ["type-only"],
        path: [
          "^src/db/",
          "^src/env\\.ts$",
          "^src/lib/(?:auth|stripe|session|credits|rate-limit|logger|errors)\\.ts$",
          "^src/lib/search/",
          "^src/lib/i18n/(?:server|api-messages)\\.ts$",
          "^next/headers$",
        ],
      },
    },
    {
      name: "no-node-builtins-in-components",
      severity: "error",
      comment: "Client UI components must not import Node.js core modules.",
      from: {
        path: "^src/components/",
      },
      to: {
        dependencyTypes: ["core"],
      },
    },
    {
      name: "ui-primitives-stay-pure",
      severity: "error",
      comment:
        "Design-system primitives in src/components/ui must stay decoupled from app routes, DB, lib logic, and feature components.",
      from: {
        path: "^src/components/ui/",
      },
      to: {
        path: [
          "^src/app/",
          "^src/db/",
          "^src/env\\.ts$",
          "^src/lib/",
          "^src/components/(?!ui/)",
        ],
      },
    },
    {
      name: "no-lib-importing-app-or-components",
      severity: "error",
      comment:
        "Keep layering unidirectional: src/lib modules must not depend on src/app or src/components.",
      from: {
        path: "^src/lib/",
        pathNot: ["\\.(?:test|spec)\\.(?:ts|tsx)$", "(^|/)__tests__/"],
      },
      to: {
        path: ["^src/app/", "^src/components/"],
      },
    },
    {
      name: "db-stays-leaf",
      severity: "error",
      comment:
        "Database setup and schema must stay at the bottom of the graph (only env, logger, and type-only imports allowed).",
      from: {
        path: "^src/db/",
      },
      to: {
        dependencyTypesNot: ["type-only"],
        path: ["^src/app/", "^src/components/", "^src/lib/(?!logger\\.ts$)"],
      },
    },
    {
      name: "i18n-stays-pure",
      severity: "error",
      comment:
        "i18n modules must not depend on DB, routes, components, or search pipelines.",
      from: {
        path: "^src/lib/i18n/",
      },
      to: {
        path: ["^src/db/", "^src/app/", "^src/components/", "^src/lib/search/"],
      },
    },
    {
      name: "api-routes-no-ui-or-cross-imports",
      severity: "error",
      comment:
        "API route handlers must not import React UI components or other route handlers directly.",
      from: {
        path: "^src/app/api/",
        pathNot: ["\\.(?:test|spec)\\.(?:ts|tsx)$", "(^|/)__tests__/"],
      },
      to: {
        path: ["^src/components/", "^src/app/api/.+/route\\.ts$"],
      },
    },
    {
      name: "proxy-stays-lean",
      severity: "error",
      comment:
        "src/proxy.ts runs on every matched request and must stay free of DB, auth, Stripe, and search SDK imports.",
      from: {
        path: "^src/proxy\\.ts$",
      },
      to: {
        path: [
          "^src/db/",
          "^src/lib/search/",
          "^src/lib/auth\\.ts$",
          "^src/lib/stripe\\.ts$",
        ],
      },
    },
  ],
  options: {
    doNotFollow: {
      path: ["node_modules", "\\.next"],
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: "tsconfig.json",
    },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      mainFields: ["module", "main", "types", "typings"],
    },
    reporterOptions: {
      text: {
        highlightFocused: true,
      },
    },
  },
};

export default config;
