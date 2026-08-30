import fs from "fs-extra";
import path from "path";

import { repairExpoScreen } from "../ai/repairExpoScreen.js";
import {
  validateGeneratedCode,
} from "../ai/validateGeneratedCode.js";
import type { GenerationUsage } from "../ai/saveGeneration.js";
import { runTypeScriptValidation } from "./runTypeScriptValidation.js";

export const MAX_REPAIR_ATTEMPTS = 2;

export interface RepairAttemptRecord {
  attempt: number;
  durationMs: number;
  validationPassed: boolean;
  usage: GenerationUsage;
  explanation: string;
  generatedCodeValidationError?: string;
  typescriptErrors?: string;
}

export interface RepairRecord {
  provider: "Google Gemini";
  model: string;
  repairedAt: string;
  initialValidationPassed: boolean;
  attempts: RepairAttemptRecord[];
  finalValidationPassed: boolean;
}

export interface RepairExpoProjectResult {
  outputDir: string;
  repairNeeded: boolean;
  repairSucceeded: boolean;
  record?: RepairRecord;
}

function outputDirForSite(siteKey: string, cwd: string): string {
  return path.join(cwd, "output", siteKey);
}

function repairHistoryDir(outputDir: string): string {
  return path.join(outputDir, "repair-history");
}

function screenPath(outputDir: string): string {
  return path.join(outputDir, "app", "index.tsx");
}

async function ensureRepairHistoryExcludedFromTsconfig(outputDir: string): Promise<void> {
  const tsconfigPath = path.join(outputDir, "tsconfig.json");
  if (!(await fs.pathExists(tsconfigPath))) {
    return;
  }

  const tsconfig = (await fs.readJson(tsconfigPath)) as {
    exclude?: string[];
  };

  const exclude = new Set(tsconfig.exclude ?? []);
  exclude.add("repair-history");
  tsconfig.exclude = Array.from(exclude);
  await fs.writeJson(tsconfigPath, tsconfig, { spaces: 2 });
}

async function ensureRepairableProject(outputDir: string): Promise<void> {
  const requiredPaths = [
    screenPath(outputDir),
    path.join(outputDir, "package.json"),
  ];

  for (const filePath of requiredPaths) {
    if (!(await fs.pathExists(filePath))) {
      throw new Error(`Missing required file: ${filePath}`);
    }
  }
}

async function saveRepairRecord(historyDir: string, record: RepairRecord): Promise<void> {
  await fs.writeJson(path.join(historyDir, "repair.json"), record, { spaces: 2 });
}

export async function repairExpoProject(options: {
  siteKey: string;
  cwd?: string;
  silent?: boolean;
}): Promise<RepairExpoProjectResult> {
  const cwd = options.cwd ?? process.cwd();
  const siteKey = options.siteKey.trim();
  const log = options.silent ? () => {} : console.log.bind(console);

  if (!siteKey) {
    throw new Error("Site key is required.");
  }

  const outputDir = outputDirForSite(siteKey, cwd);
  if (!(await fs.pathExists(outputDir))) {
    throw new Error(`Expo output project not found: ${outputDir}`);
  }

  await ensureRepairableProject(outputDir);

  log("[1/4] Validating Expo project...");

  const initialValidation = runTypeScriptValidation(outputDir);
  if (initialValidation.exitCode === 0) {
    log("      TypeScript validation passed.");
    log("");
    log("No repair necessary.");
    return {
      outputDir,
      repairNeeded: false,
      repairSucceeded: true,
    };
  }

  const errorLabel =
    initialValidation.errorCount === 1
      ? "1 compiler error detected."
      : `${initialValidation.errorCount} compiler errors detected.`;

  log("      TypeScript validation failed.");
  log(`      ${errorLabel}`);

  const historyDir = repairHistoryDir(outputDir);
  await fs.ensureDir(historyDir);
  await ensureRepairHistoryExcludedFromTsconfig(outputDir);

  const originalSource = await fs.readFile(screenPath(outputDir), "utf-8");
  await fs.writeFile(path.join(historyDir, "original-index.tsx"), originalSource, "utf-8");
  await fs.writeFile(
    path.join(historyDir, "initial-errors.txt"),
    initialValidation.output || "TypeScript validation failed with no diagnostic output.",
    "utf-8",
  );

  const packageJson = (await fs.readJson(path.join(outputDir, "package.json"))) as Record<
    string,
    unknown
  >;
  const tsconfigPath = path.join(outputDir, "tsconfig.json");
  const tsconfigJson = (await fs.pathExists(tsconfigPath))
    ? ((await fs.readJson(tsconfigPath)) as Record<string, unknown>)
    : undefined;

  const attempts: RepairAttemptRecord[] = [];
  let currentSource = originalSource;
  let currentErrors = initialValidation.output;
  let modelUsed = "";
  let repairSucceeded = false;

  for (let attempt = 1; attempt <= MAX_REPAIR_ATTEMPTS; attempt += 1) {
    log("");
    log(`[2/4] Gemini repair attempt ${attempt}/${MAX_REPAIR_ATTEMPTS}...`);
    log("      Sending source + compiler diagnostics...");

    let repairResult;

    try {
      repairResult = await repairExpoScreen({
        sourceCode: currentSource,
        typescriptErrors: currentErrors,
        packageJson,
        tsconfigJson,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      attempts.push({
        attempt,
        durationMs: 0,
        validationPassed: false,
        usage: {},
        explanation: "",
        typescriptErrors: message,
      });
      log(`      Repair attempt ${attempt} failed: ${message}`);
      break;
    }

    modelUsed = repairResult.model;

    log("");
    log("[3/4] Applying proposed repair...");

    const attemptSourcePath = path.join(historyDir, `attempt-${attempt}-index.tsx`);
    await fs.writeFile(attemptSourcePath, repairResult.code, "utf-8");

    let generatedCodeValidationError: string | undefined;

    try {
      validateGeneratedCode(repairResult.code);
    } catch (error) {
      generatedCodeValidationError =
        error instanceof Error ? error.message : "Generated code failed local validation.";

      await fs.writeFile(
        path.join(historyDir, `attempt-${attempt}-errors.txt`),
        generatedCodeValidationError,
        "utf-8",
      );

      attempts.push({
        attempt,
        durationMs: repairResult.durationMs,
        validationPassed: false,
        usage: repairResult.usage,
        explanation: repairResult.explanation,
        generatedCodeValidationError,
      });

      log(`      Local generated-code validation failed: ${generatedCodeValidationError}`);
      log(`Repair attempt ${attempt} failed validation.`);

      if (attempt < MAX_REPAIR_ATTEMPTS) {
        log(`Repair attempt ${attempt + 1}/${MAX_REPAIR_ATTEMPTS}...`);
      }

      continue;
    }

    await fs.writeFile(screenPath(outputDir), repairResult.code, "utf-8");

    log("");
    log("[4/4] Re-validating Expo project...");

    const postRepairValidation = runTypeScriptValidation(outputDir);
    const validationPassed = postRepairValidation.exitCode === 0;

    const attemptErrorsPath = path.join(historyDir, `attempt-${attempt}-errors.txt`);
    await fs.writeFile(
      attemptErrorsPath,
      validationPassed
        ? "TypeScript validation passed."
        : postRepairValidation.output || "TypeScript validation failed with no diagnostic output.",
      "utf-8",
    );

    attempts.push({
      attempt,
      durationMs: repairResult.durationMs,
      validationPassed,
      usage: repairResult.usage,
      explanation: repairResult.explanation,
      typescriptErrors: validationPassed ? undefined : postRepairValidation.output,
    });

    if (validationPassed) {
      repairSucceeded = true;
      log("");
      log("Automatic repair succeeded.");
      log(`  Attempts: ${attempt}`);
      log("  TypeScript: passed");
      log(`  Model: ${repairResult.model}`);
      break;
    }

    log(`Repair attempt ${attempt} failed validation.`);

    currentSource = repairResult.code;
    currentErrors = postRepairValidation.output;

    if (attempt < MAX_REPAIR_ATTEMPTS) {
      log(`Repair attempt ${attempt + 1}/${MAX_REPAIR_ATTEMPTS}...`);
    }
  }

  const record: RepairRecord = {
    provider: "Google Gemini",
    model: modelUsed || "unknown",
    repairedAt: new Date().toISOString(),
    initialValidationPassed: false,
    attempts,
    finalValidationPassed: repairSucceeded,
  };

  await saveRepairRecord(historyDir, record);

  if (!repairSucceeded) {
    log("");
    log(`Automatic repair failed after ${MAX_REPAIR_ATTEMPTS} attempts.`);
    if (attempts.at(-1)?.typescriptErrors) {
      log("");
      log(attempts.at(-1)?.typescriptErrors);
    }
  }

  return {
    outputDir,
    repairNeeded: true,
    repairSucceeded,
    record,
  };
}
