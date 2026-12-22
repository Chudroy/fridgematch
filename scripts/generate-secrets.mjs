#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ENV_FILE = path.resolve(process.cwd(), ".env.local");
const FORCE = process.argv.includes("--force");

const SECRETS = [
  {
    key: "BETTER_AUTH_SECRET",
    generate: () => crypto.randomBytes(32).toString("base64"),
  },
  {
    key: "RATE_LIMIT_SALT",
    generate: () => crypto.randomBytes(32).toString("hex"),
  },
];

function isPlaceholder(value) {
  const trimmed = value.trim().replace(/^["']|["']$/g, "");
  return (
    trimmed.length === 0 ||
    trimmed.startsWith("replace-with-") ||
    trimmed.includes("mock-secret") ||
    trimmed.includes("mock-rate-limit")
  );
}

const existingContent = fs.existsSync(ENV_FILE)
  ? fs.readFileSync(ENV_FILE, "utf8")
  : "";
const lines = existingContent ? existingContent.split(/\r?\n/) : [];
const results = [];

for (const { key, generate } of SECRETS) {
  const pattern = new RegExp(`^\\s*${key}\\s*=(.*)$`);
  const index = lines.findIndex((line) => pattern.test(line));

  if (index !== -1) {
    const currentValue = lines[index].match(pattern)?.[1] ?? "";
    if (!FORCE && !isPlaceholder(currentValue)) {
      results.push(`${key}: kept existing value (use --force to rotate)`);
      continue;
    }
    lines[index] = `${key}=${generate()}`;
    results.push(`${key}: ${FORCE ? "rotated" : "generated"}`);
  } else {
    while (lines.length > 0 && lines[lines.length - 1] === "") {
      lines.pop();
    }
    if (lines.length > 0) {
      lines.push("");
    }
    lines.push(`${key}=${generate()}`);
    results.push(`${key}: generated`);
  }
}

const output = `${lines.join("\n").replace(/\n*$/, "")}\n`;
fs.writeFileSync(ENV_FILE, output, { mode: 0o600 });

console.log(`Updated ${path.basename(ENV_FILE)}:`);
for (const line of results) {
  console.log(`  - ${line}`);
}
