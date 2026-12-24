#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import path from "node:path";

// Pinned Gitleaks release (no `:latest`). Bump deliberately after verifying.
const GITLEAKS_VERSION = "v8.30.1";
const GITLEAKS_IMAGE = `ghcr.io/gitleaks/gitleaks:${GITLEAKS_VERSION}`;

const args = new Set(process.argv.slice(2));
if (args.has("--help") || args.has("-h")) {
  console.log(
    "Usage: node scripts/scan-secrets.mjs [--staged]\n\n" +
      `Runs Gitleaks ${GITLEAKS_VERSION} (native binary if installed, otherwise Docker).`
  );
  process.exit(0);
}

const isStaged = args.has("--staged");
const repoRoot = process.cwd();

function isForbiddenSecretFile(filePath) {
  const base = path.posix.basename(filePath);
  if (base === ".env.example") {
    return false;
  }
  return (
    base === ".env" ||
    base.startsWith(".env.") ||
    base === ".neon" ||
    base.endsWith(".pem")
  );
}

if (isStaged) {
  const stagedRes = spawnSync(
    "git",
    ["diff", "--cached", "--name-only", "--diff-filter=ACMR"],
    { encoding: "utf8" }
  );
  if (stagedRes.status !== 0) {
    console.error("Failed to list staged files.");
    process.exit(1);
  }

  const stagedFiles = stagedRes.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (stagedFiles.length === 0) {
    process.exit(0);
  }

  const blocked = stagedFiles.filter(isForbiddenSecretFile);
  if (blocked.length > 0) {
    console.error(
      "Blocked commit: forbidden secret file(s) staged:\n" +
        blocked.map((f) => `  - ${f}`).join("\n") +
        "\nUnstage them with `git reset HEAD <file>` and keep them in .gitignore."
    );
    process.exit(1);
  }
}

function hasCommand(cmd, versionArgs = ["--version"]) {
  const check = spawnSync(cmd, versionArgs, { stdio: "ignore" });
  return check.status === 0;
}

const gitleaksSubArgs = ["git"];
if (isStaged) {
  gitleaksSubArgs.push("--staged");
}
gitleaksSubArgs.push("--redact", "--verbose");

if (hasCommand("gitleaks", ["version"])) {
  const result = spawnSync(
    "gitleaks",
    [...gitleaksSubArgs, "--config=.gitleaks.toml"],
    { stdio: "inherit" }
  );
  process.exit(result.status ?? 1);
}

if (hasCommand("docker", ["info"])) {
  const result = spawnSync(
    "docker",
    [
      "run",
      "--rm",
      "-e",
      "GIT_CONFIG_COUNT=1",
      "-e",
      "GIT_CONFIG_KEY_0=safe.directory",
      "-e",
      "GIT_CONFIG_VALUE_0=/repo",
      "-v",
      `${repoRoot}:/repo:ro`,
      "-w",
      "/repo",
      GITLEAKS_IMAGE,
      ...gitleaksSubArgs,
      "--config=/repo/.gitleaks.toml",
    ],
    { stdio: "inherit" }
  );
  process.exit(result.status ?? 1);
}

console.error(
  `Secret scan failed closed: neither \`gitleaks\` nor a running Docker daemon was found.\n` +
    `Install Gitleaks ${GITLEAKS_VERSION} (https://github.com/gitleaks/gitleaks/releases/tag/${GITLEAKS_VERSION}) or start Docker.`
);
process.exit(1);
