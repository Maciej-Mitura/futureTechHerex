import "dotenv/config";

import { generateReactNativeUI } from "./ai/generateReactNativeUI.js";
import { saveGeneration } from "./ai/saveGeneration.js";
import { inspectWebsite } from "./browser/inspectWebsite.js";
import { saveArtifacts } from "./browser/saveArtifacts.js";
import { parseGenerateArgs, printGenerateUsage } from "./utils/parseArgs.js";
import { sanitizeHostname } from "./utils/sanitize-hostname.js";
import { validateUrl } from "./utils/validate-url.js";

function formatTokenUsage(usage: {
  promptTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}): string {
  const parts: string[] = [];

  if (usage.promptTokens !== undefined) {
    parts.push(`prompt=${usage.promptTokens}`);
  }
  if (usage.outputTokens !== undefined) {
    parts.push(`output=${usage.outputTokens}`);
  }
  if (usage.totalTokens !== undefined) {
    parts.push(`total=${usage.totalTokens}`);
  }

  return parts.length > 0 ? parts.join(", ") : "unavailable";
}

async function main(): Promise<void> {
  let parsedArgs;

  try {
    parsedArgs = parseGenerateArgs(process.argv.slice(2));
  } catch (error) {
    if (error instanceof Error && error.message === "missing-url") {
      printGenerateUsage();
      process.exit(1);
    }
    throw error;
  }

  const { enableAi } = parsedArgs;
  const totalSteps = enableAi ? 5 : 4;

  let url: string;

  try {
    url = validateUrl(parsedArgs.url);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }

  const hostnameDir = sanitizeHostname(new URL(url).hostname);

  console.log(`[1/${totalSteps}] Opening website...`);
  console.log(`       ${url}`);

  let inspection;

  try {
    inspection = await inspectWebsite(url, {
      onStage: (stage) => {
        if (stage === "capture") {
          console.log(`[2/${totalSteps}] Capturing website...`);
        }
        if (stage === "extract") {
          console.log(`[3/${totalSteps}] Extracting UI structure...`);
        }
      },
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }

  const saveStepLabel = enableAi ? "Saving website artifacts..." : "Saving artifacts...";
  console.log(`[4/${totalSteps}] ${saveStepLabel}`);

  let artifactsDir: string;

  try {
    artifactsDir = await saveArtifacts(hostnameDir, inspection);

    console.log(`Done. Artifacts saved to: ${artifactsDir}`);
    console.log(`  Title:              ${inspection.title}`);
    console.log(`  Final URL:          ${inspection.finalUrl}`);
    console.log(`  Structure elements: ${inspection.structure.elementCount}`);
    console.log(`  Interaction hints:  ${inspection.structure.interactionHintCount}`);
    console.log(`  Link interactions: ${inspection.structure.interactionCount}`);
    if (inspection.structure.carouselCount > 0) {
      console.log(`  Carousels:          ${inspection.structure.carouselCount}`);
    }
  } catch (error) {
    console.error(
      `Failed to save artifacts: ${error instanceof Error ? error.message : error}`,
    );
    process.exit(1);
  }

  if (!enableAi) {
    return;
  }

  console.log(`[5/${totalSteps}] Generating React Native UI with Gemini...`);

  try {
    const { generation, record } = await generateReactNativeUI(artifactsDir);
    const { tsxPath, jsonPath } = await saveGeneration(artifactsDir, generation.code, record);

    console.log("");
    console.log("Gemini generation complete.");
    console.log(`  Model:     ${record.model}`);
    console.log(`  Generated: ${tsxPath}`);
    console.log(`  Metadata:  ${jsonPath}`);
    console.log(`  Tokens:    ${formatTokenUsage(record.usage)}`);
    console.log(`  Duration:  ${record.durationMs}ms`);

    if (generation.warnings.length > 0) {
      console.log(`  Warnings:  ${generation.warnings.length}`);
      for (const warning of generation.warnings) {
        console.log(`    - ${warning}`);
      }
    }
  } catch (error) {
    console.error(
      `Gemini generation failed: ${error instanceof Error ? error.message : error}`,
    );
    process.exit(1);
  }
}

main().catch((error: unknown) => {
  console.error("Fatal error:", error instanceof Error ? error.message : error);
  process.exit(1);
});
