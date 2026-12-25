#!/usr/bin/env node

const SONAR_URL = process.env.SONAR_URL ?? "http://localhost:9000";
const PROJECT_KEY = process.env.SONAR_PROJECT_KEY ?? "fridgematch";
const PROJECT_NAME = process.env.SONAR_PROJECT_NAME ?? "FridgeMatch";
const ADMIN_USER = process.env.SONAR_ADMIN_USER ?? "admin";
const INITIAL_PASSWORD = process.env.SONAR_INITIAL_PASSWORD ?? "admin";
const ADMIN_PASSWORD = process.env.SONAR_ADMIN_PASSWORD;
if (!ADMIN_PASSWORD) {
  console.error(
    "Missing SONAR_ADMIN_PASSWORD environment variable. Set a local password in .env.local before running sonar:configure."
  );
  process.exit(1);
}
const TOKEN_NAME = process.env.SONAR_TOKEN_NAME ?? "fridgematch-local-scan";

const QUALITY_GATE_NAME = "FridgeMatch Strict";
const QUALITY_PROFILE_NAME = "FridgeMatch Strict TS";

// Strict Quality Gate conditions covering both New Code and Overall Code
const STRICT_GATE_CONDITIONS = [
  { metric: "new_violations", op: "GT", error: "0" },
  { metric: "violations", op: "GT", error: "0" },
  { metric: "new_security_hotspots_reviewed", op: "LT", error: "100" },
  { metric: "security_hotspots_reviewed", op: "LT", error: "100" },
  { metric: "new_coverage", op: "LT", error: "80" },
  { metric: "coverage", op: "LT", error: "80" },
  { metric: "new_duplicated_lines_density", op: "GT", error: "3" },
  { metric: "duplicated_lines_density", op: "GT", error: "3" },
  { metric: "reliability_rating", op: "GT", error: "1" },
  { metric: "security_rating", op: "GT", error: "1" },
  { metric: "sqale_rating", op: "GT", error: "1" },
];

function basicAuth(user, password) {
  return `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;
}

async function sonarRequest(path, { method = "GET", params, authHeader } = {}) {
  const url = new URL(path, SONAR_URL);
  let body;
  const headers = {};
  if (authHeader) {
    headers.Authorization = authHeader;
  }

  if (params && method === "GET") {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    }
  } else if (params) {
    const form = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) {
        form.set(key, String(value));
      }
    }
    body = form;
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }

  const res = await fetch(url, { method, headers, body });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { ok: res.ok, status: res.status, json };
}

async function waitForSonarUp(timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await sonarRequest("/api/system/status");
      if (res.ok && res.json?.status === "UP") {
        return;
      }
    } catch {
      // Wait for container port to open
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  throw new Error(`SonarQube at ${SONAR_URL} did not become UP in time.`);
}

async function resolveAdminAuth() {
  const configuredAuth = basicAuth(ADMIN_USER, ADMIN_PASSWORD);
  const checkConfigured = await sonarRequest("/api/authentication/validate", {
    authHeader: configuredAuth,
  });
  if (checkConfigured.ok && checkConfigured.json?.valid) {
    return configuredAuth;
  }

  const defaultAuth = basicAuth(ADMIN_USER, INITIAL_PASSWORD);
  const checkDefault = await sonarRequest("/api/authentication/validate", {
    authHeader: defaultAuth,
  });
  if (!checkDefault.ok || !checkDefault.json?.valid) {
    throw new Error(
      "Could not authenticate with SonarQube admin credentials. Set SONAR_ADMIN_PASSWORD."
    );
  }

  if (ADMIN_PASSWORD !== INITIAL_PASSWORD) {
    const change = await sonarRequest("/api/users/change_password", {
      method: "POST",
      authHeader: defaultAuth,
      params: {
        login: ADMIN_USER,
        previousPassword: INITIAL_PASSWORD,
        password: ADMIN_PASSWORD,
      },
    });
    if (!change.ok) {
      throw new Error(
        `Failed to update default SonarQube admin password: ${JSON.stringify(change.json)}`
      );
    }
    return configuredAuth;
  }

  return defaultAuth;
}

async function ensureProject(authHeader) {
  const existing = await sonarRequest("/api/projects/search", {
    authHeader,
    params: { projects: PROJECT_KEY },
  });
  if (existing.json?.components?.some((c) => c.key === PROJECT_KEY)) {
    return;
  }

  const created = await sonarRequest("/api/projects/create", {
    method: "POST",
    authHeader,
    params: { project: PROJECT_KEY, name: PROJECT_NAME },
  });
  if (!created.ok) {
    throw new Error(
      `Failed to create project: ${JSON.stringify(created.json)}`
    );
  }
}

async function configureStrictQualityGate(authHeader) {
  const list = await sonarRequest("/api/qualitygates/list", { authHeader });
  let gate = list.json?.qualitygates?.find((g) => g.name === QUALITY_GATE_NAME);

  if (!gate) {
    const created = await sonarRequest("/api/qualitygates/create", {
      method: "POST",
      authHeader,
      params: { name: QUALITY_GATE_NAME },
    });
    if (!created.ok) {
      throw new Error(
        `Failed to create quality gate: ${JSON.stringify(created.json)}`
      );
    }
    gate = created.json;
  }

  const details = await sonarRequest("/api/qualitygates/show", {
    authHeader,
    params: { name: QUALITY_GATE_NAME },
  });

  for (const existingCondition of details.json?.conditions ?? []) {
    await sonarRequest("/api/qualitygates/delete_condition", {
      method: "POST",
      authHeader,
      params: { id: existingCondition.id },
    });
  }

  for (const cond of STRICT_GATE_CONDITIONS) {
    const res = await sonarRequest("/api/qualitygates/create_condition", {
      method: "POST",
      authHeader,
      params: {
        gateName: QUALITY_GATE_NAME,
        metric: cond.metric,
        op: cond.op,
        error: cond.error,
      },
    });
    if (!res.ok) {
      console.warn(
        `Warning: could not add quality gate condition ${cond.metric}: ${JSON.stringify(res.json)}`
      );
    }
  }

  await sonarRequest("/api/qualitygates/set_as_default", {
    method: "POST",
    authHeader,
    params: { name: QUALITY_GATE_NAME },
  });

  await sonarRequest("/api/qualitygates/select", {
    method: "POST",
    authHeader,
    params: { gateName: QUALITY_GATE_NAME, projectKey: PROJECT_KEY },
  });
}

async function configureStrictQualityProfile(authHeader) {
  const searchRes = await sonarRequest("/api/qualityprofiles/search", {
    authHeader,
    params: { language: "ts" },
  });
  const profiles = searchRes.json?.profiles ?? [];
  const sonarWay = profiles.find((p) => p.name === "Sonar way" && p.isBuiltIn);
  let strictProfile = profiles.find((p) => p.name === QUALITY_PROFILE_NAME);

  if (!strictProfile) {
    const created = await sonarRequest("/api/qualityprofiles/create", {
      method: "POST",
      authHeader,
      params: { language: "ts", name: QUALITY_PROFILE_NAME },
    });
    if (!created.ok) {
      throw new Error(
        `Failed to create TS quality profile: ${JSON.stringify(created.json)}`
      );
    }
    strictProfile = created.json.profile;
  }

  if (sonarWay && strictProfile.parentKey !== sonarWay.key) {
    await sonarRequest("/api/qualityprofiles/change_parent", {
      method: "POST",
      authHeader,
      params: {
        language: "ts",
        qualityProfile: QUALITY_PROFILE_NAME,
        parentQualityProfile: sonarWay.name,
      },
    });
  }

  // Activate additional strict TypeScript rules (all non-template BUG, VULNERABILITY,
  // SECURITY_HOTSPOT, and BLOCKER/CRITICAL/MAJOR CODE_SMELL rules)
  const bulkTargets = [
    { types: "BUG,VULNERABILITY,SECURITY_HOTSPOT" },
    { types: "CODE_SMELL", severities: "BLOCKER,CRITICAL,MAJOR" },
  ];

  for (const filter of bulkTargets) {
    await sonarRequest("/api/qualityprofiles/activate_rules", {
      method: "POST",
      authHeader,
      params: {
        targetKey: strictProfile.key,
        languages: "ts",
        statuses: "READY",
        is_template: "false",
        ...filter,
      },
    });
  }

  // Enforce a stricter cognitive complexity ceiling (12 instead of default 15)
  await sonarRequest("/api/qualityprofiles/activate_rule", {
    method: "POST",
    authHeader,
    params: {
      key: strictProfile.key,
      rule: "typescript:S3776",
      params: "threshold=12",
    },
  });

  // Deactivate opt-in boilerplate/anti-idiomatic rules not suitable for React/Next.js:
  // - S1451: mandatory copyright header template
  // - S1774: forbids all ternary operators (including standard JSX conditionals)
  // - S109: forbids numeric literals (including HTTP status codes & Zod limits)
  // - S6480: forbids inline arrow functions in JSX props
  // - S126: forces trailing empty else after every else-if
  const excludedStylisticRules = [
    "typescript:S1451",
    "typescript:S1774",
    "typescript:S109",
    "typescript:S6480",
    "typescript:S126",
  ];

  for (const rule of excludedStylisticRules) {
    await sonarRequest("/api/qualityprofiles/deactivate_rule", {
      method: "POST",
      authHeader,
      params: {
        key: strictProfile.key,
        rule,
      },
    });
  }

  await sonarRequest("/api/qualityprofiles/set_default", {
    method: "POST",
    authHeader,
    params: { language: "ts", qualityProfile: QUALITY_PROFILE_NAME },
  });

  await sonarRequest("/api/qualityprofiles/add_project", {
    method: "POST",
    authHeader,
    params: {
      language: "ts",
      qualityProfile: QUALITY_PROFILE_NAME,
      project: PROJECT_KEY,
    },
  });
}

async function rotateAnalysisToken(authHeader) {
  await sonarRequest("/api/user_tokens/revoke", {
    method: "POST",
    authHeader,
    params: { name: TOKEN_NAME },
  });

  const created = await sonarRequest("/api/user_tokens/generate", {
    method: "POST",
    authHeader,
    params: {
      name: TOKEN_NAME,
      type: "PROJECT_ANALYSIS_TOKEN",
      projectKey: PROJECT_KEY,
    },
  });

  if (!created.ok || !created.json?.token) {
    throw new Error(
      `Failed to generate analysis token: ${JSON.stringify(created.json)}`
    );
  }

  return created.json.token;
}

async function main() {
  console.error(`Waiting for SonarQube at ${SONAR_URL}...`);
  await waitForSonarUp();
  const authHeader = await resolveAdminAuth();

  await ensureProject(authHeader);
  await configureStrictQualityGate(authHeader);
  await configureStrictQualityProfile(authHeader);
  const token = await rotateAnalysisToken(authHeader);

  console.error(
    `Configured SonarQube project '${PROJECT_KEY}' with strict Quality Gate '${QUALITY_GATE_NAME}' and strict profile '${QUALITY_PROFILE_NAME}'.`
  );
  // Print token cleanly to stdout so callers can capture: SONAR_TOKEN=$(pnpm -s sonar:configure)
  process.stdout.write(`${token}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
