import "dotenv/config";

import { repairExpoProject } from "./expo/repairExpoProject.js";

function printUsage(): void {
  console.error("Usage: npm run repair:expo -- <site-key>");
  console.error("");
  console.error("Example:");
  console.error("  npm run repair:expo -- maciej-mitura-be");
}

async function main(): Promise<void> {
  const siteKey = process.argv[2];

  if (!siteKey || siteKey.startsWith("--")) {
    printUsage();
    process.exit(1);
  }

  try {
    const result = await repairExpoProject({ siteKey });

    if (!result.repairNeeded) {
      process.exit(0);
    }

    process.exit(result.repairSucceeded ? 0 : 1);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

main().catch((error: unknown) => {
  console.error("Fatal error:", error instanceof Error ? error.message : error);
  process.exit(1);
});
