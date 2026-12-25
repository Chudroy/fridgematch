#!/usr/bin/env node
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import ts from "typescript";

const require = createRequire(import.meta.url);
const { createTSPlugin } = require("next/dist/server/typescript");

const MIN_NEXT_TS_CODE = 71001;
const MAX_NEXT_TS_CODE = 71099;

function loadTsConfig(rootDir) {
  const configPath = ts.findConfigFile(
    rootDir,
    ts.sys.fileExists,
    "tsconfig.json"
  );
  if (!configPath) {
    throw new Error("Could not find tsconfig.json");
  }
  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  if (configFile.error) {
    throw new Error(
      ts.flattenDiagnosticMessageText(configFile.error.messageText, "\n")
    );
  }
  return ts.parseJsonConfigFileContent(configFile.config, ts.sys, rootDir);
}

function createServicesHost(rootDir, parsedConfig) {
  const fileSet = new Set(parsedConfig.fileNames);
  return {
    getScriptFileNames: () => parsedConfig.fileNames,
    getScriptVersion: () => "1",
    getScriptSnapshot: (fileName) => {
      if (!fs.existsSync(fileName)) {
        return undefined;
      }
      return ts.ScriptSnapshot.fromString(fs.readFileSync(fileName, "utf8"));
    },
    getCurrentDirectory: () => rootDir,
    getCompilationSettings: () => parsedConfig.options,
    getDefaultLibFileName: (options) => ts.getDefaultLibFilePath(options),
    fileExists: (fileName) =>
      fileSet.has(fileName) || ts.sys.fileExists(fileName),
    readFile: (fileName) => ts.sys.readFile(fileName),
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
  };
}

function isCheckedSourceFile(rootDir, fileName) {
  const rel = path.relative(rootDir, fileName).replaceAll(path.sep, "/");
  if (!rel.startsWith("src/")) {
    return false;
  }
  if (!rel.endsWith(".ts") && !rel.endsWith(".tsx")) {
    return false;
  }
  return (
    !rel.endsWith(".test.ts") &&
    !rel.endsWith(".test.tsx") &&
    !rel.includes("/__tests__/")
  );
}

function formatDiagnostic(rootDir, diagnostic) {
  const rel = diagnostic.file
    ? path.relative(rootDir, diagnostic.file.fileName).replaceAll(path.sep, "/")
    : "unknown";
  let location = rel;
  if (diagnostic.file && diagnostic.start !== undefined) {
    const pos = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
    location = `${rel}:${pos.line + 1}:${pos.character + 1}`;
  }
  const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, " ");
  return `${location} [TS${diagnostic.code}] ${message}`;
}

function main() {
  const rootDir = process.cwd();
  const parsedConfig = loadTsConfig(rootDir);
  const host = createServicesHost(rootDir, parsedConfig);
  const languageService = ts.createLanguageService(
    host,
    ts.createDocumentRegistry()
  );
  const pluginFactory = createTSPlugin({ typescript: ts });
  const nextLanguageService = pluginFactory.create({
    config: { name: "next", enabled: true },
    languageService,
    project: {
      getCurrentDirectory: () => rootDir,
      projectService: {
        logger: {
          info: () => {},
        },
      },
    },
  });

  const targetFiles = parsedConfig.fileNames.filter((fileName) =>
    isCheckedSourceFile(rootDir, fileName)
  );
  const findings = [];

  for (const fileName of targetFiles) {
    const diagnostics = nextLanguageService.getSemanticDiagnostics(fileName);
    for (const diagnostic of diagnostics) {
      if (
        diagnostic.code >= MIN_NEXT_TS_CODE &&
        diagnostic.code <= MAX_NEXT_TS_CODE
      ) {
        findings.push(formatDiagnostic(rootDir, diagnostic));
      }
    }
  }

  if (findings.length > 0) {
    console.error(
      `Next.js TypeScript plugin reported ${findings.length} diagnostic(s):`
    );
    for (const line of findings) {
      console.error(`  ${line}`);
    }
    process.exit(1);
  }

  console.log(
    `Next.js TypeScript plugin check passed (${targetFiles.length} source files checked).`
  );
}

main();
