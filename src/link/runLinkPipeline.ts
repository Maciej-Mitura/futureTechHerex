import fs from "fs-extra";
import path from "path";

import { generateReactNativeUI } from "../ai/generateReactNativeUI.js";
import { saveGeneration } from "../ai/saveGeneration.js";
import { inspectWebsite } from "../browser/inspectWebsite.js";
import { saveArtifacts } from "../browser/saveArtifacts.js";
import { installExpoDependencies } from "../expo/installExpoDependencies.js";
import { materializeExpoProject } from "../expo/materializeExpoProject.js";
import { repairExpoProject } from "../expo/repairExpoProject.js";
import { runTypeScriptValidation } from "../expo/runTypeScriptValidation.js";
import { startExpoDevServer } from "../expo/startExpoDevServer.js";
import { formatTokenUsage, sumUsage } from "../utils/formatTokenUsage.js";
import { sanitizeHostname } from "../utils/sanitize-hostname.js";

export class LinkPipelineError extends Error {
  constructor(
    message: string,
    public readonly stage: string,
  ) {
    super(message);
    this.name = "LinkPipelineError";
  }
}

export interface LinkPipelineResult {
  siteKey: string;
  outputDir: string;
  model: string;
  generationDurationMs: number;
  repairAttempts: number;
  totalAiDurationMs: number;
  generationUsage: ReturnType<typeof sumUsage>;
  repairUsage: ReturnType<typeof sumUsage>;
}

async function prepareFreshSiteWorkspace(cwd: string, siteKey: string): Promise<void> {
  const artifactsDir = path.join(cwd, "artifacts", siteKey);
  const outputDir = path.join(cwd, "output", siteKey);

  if (await fs.pathExists(artifactsDir)) {
    await fs.emptyDir(artifactsDir);
  }

  if (await fs.pathExists(outputDir)) {
    await fs.emptyDir(outputDir);
  }
}

export async function runLinkPipeline(url: string, cwd = process.cwd()): Promise<LinkPipelineResult> {
  const siteKey = sanitizeHostname(new URL(url).hostname);
  const outputDir = path.join(cwd, "output", siteKey);

  console.log("Web-to-Expo Harness");
  console.log("===================");
  console.log("");
  console.log("This command may perform paid Google Gemini API calls.");
  console.log("");
  console.log("Source:");
  console.log(url);
  console.log("");

  await prepareFreshSiteWorkspace(cwd, siteKey);

  console.log("[1/8] Inspecting website...");

  let inspection;

  try {
    inspection = await inspectWebsite(url, {
      onStage: (stage) => {
        if (stage === "capture") {
          console.log("[2/8] Capturing visual context...");
        }
        if (stage === "extract") {
          console.log("[3/8] Extracting UI and interactions...");
        }
      },
    });
  } catch (error) {
    throw new LinkPipelineError(
      error instanceof Error ? error.message : String(error),
      "Website inspection",
    );
  }

  console.log("      ✓ Website loaded");
  console.log("      ✓ Screenshot captured");
  console.log(
    `      ✓ ${inspection.structure.elementCount} elements` +
      ` | ${inspection.structure.interactionHintCount} interaction hints` +
      ` | ${inspection.structure.interactionCount} links` +
      (inspection.structure.carouselCount > 0
        ? ` | ${inspection.structure.carouselCount} carousel(s)`
        : ""),
  );

  let artifactsDir: string;

  try {
    artifactsDir = await saveArtifacts(siteKey, inspection);
  } catch (error) {
    throw new LinkPipelineError(
      error instanceof Error ? error.message : String(error),
      "Artifact saving",
    );
  }

  console.log("[4/8] Generating Expo interface with Google Gemini...");

  let generationResult;

  try {
    generationResult = await generateReactNativeUI(artifactsDir);
    await saveGeneration(artifactsDir, generationResult.generation.code, generationResult.record);
  } catch (error) {
    throw new LinkPipelineError(
      error instanceof Error ? error.message : String(error),
      "Gemini generation",
    );
  }

  console.log("      ✓ Gemini generation complete");
  console.log(`      Model: ${generationResult.record.model}`);

  console.log("[5/8] Creating Expo SDK 57 project...");

  try {
    await materializeExpoProject({ siteKey, cwd, silent: true });
  } catch (error) {
    throw new LinkPipelineError(
      error instanceof Error ? error.message : String(error),
      "Expo materialization",
    );
  }

  console.log(`      ✓ ${path.relative(cwd, outputDir) || outputDir}`);

  console.log("[6/8] Installing dependencies...");

  try {
    const { installed } = await installExpoDependencies(outputDir);
    console.log(installed ? "      ✓ Dependencies installed" : "      ✓ Dependencies ready");
  } catch (error) {
    throw new LinkPipelineError(
      error instanceof Error ? error.message : String(error),
      "Dependency installation",
    );
  }

  console.log("[7/8] Validating generated application...");

  let validation = runTypeScriptValidation(outputDir);
  let repairAttempts = 0;
  let repairUsage = sumUsage([]);
  let repairDurationMs = 0;

  if (validation.exitCode !== 0) {
    console.log("      ⚠ TypeScript validation failed");
    console.log("      → Running Gemini repair agent...");

    const repairResult = await repairExpoProject({ siteKey, cwd, silent: true });

    if (!repairResult.repairSucceeded) {
      throw new LinkPipelineError(
        "TypeScript validation failed after maximum repair attempts.",
        "TypeScript validation",
      );
    }

    repairAttempts = repairResult.record?.attempts.length ?? 0;
    repairUsage = sumUsage(repairResult.record?.attempts.map((attempt) => attempt.usage) ?? []);
    repairDurationMs = repairResult.record?.attempts.reduce(
      (total, attempt) => total + attempt.durationMs,
      0,
    ) ?? 0;

    console.log(`      ✓ Repaired after ${repairAttempts} attempt(s)`);
    validation = runTypeScriptValidation(outputDir);
  }

  if (validation.exitCode !== 0) {
    throw new LinkPipelineError(
      validation.output || "TypeScript validation failed.",
      "TypeScript validation",
    );
  }

  console.log("      ✓ TypeScript passed");

  const totalAiDurationMs = generationResult.record.durationMs + repairDurationMs;

  console.log("");
  console.log("AI summary:");
  console.log(`  Model:              ${generationResult.record.model}`);
  console.log(`  Generation tokens:  ${formatTokenUsage(generationResult.record.usage)}`);
  console.log(`  Generation time:    ${generationResult.record.durationMs}ms`);
  if (repairAttempts > 0) {
    console.log(`  Repair attempts:    ${repairAttempts}`);
    console.log(`  Repair tokens:      ${formatTokenUsage(repairUsage)}`);
    console.log(`  Repair time:        ${repairDurationMs}ms`);
  }
  console.log(`  Total AI time:      ${totalAiDurationMs}ms`);
  console.log("");

  console.log("[8/8] Starting Expo...");
  console.log("");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log("✓ APP READY");
  console.log("Scan the Expo QR code below");
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log("");

  await startExpoDevServer(outputDir);

  return {
    siteKey,
    outputDir,
    model: generationResult.record.model,
    generationDurationMs: generationResult.record.durationMs,
    repairAttempts,
    totalAiDurationMs,
    generationUsage: generationResult.record.usage,
    repairUsage,
  };
}
