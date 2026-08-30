import path from "path";

import { materializeExpoProject } from "./expo/materializeExpoProject.js";

function printUsage(): void {
  console.error("Usage: npm run build:expo -- <site-key>");
  console.error("");
  console.error("Example:");
  console.error("  npm run build:expo -- example-com");
}

async function main(): Promise<void> {
  const siteKey = process.argv[2];

  if (!siteKey || siteKey.startsWith("--")) {
    printUsage();
    process.exit(1);
  }

  try {
    const { outputDir } = await materializeExpoProject({ siteKey });
    const relativeOutput = path.relative(process.cwd(), outputDir) || outputDir;

    console.log("");
    console.log("Expo project created:");
    console.log(`${relativeOutput}/`);
    console.log("");
    console.log("Next:");
    console.log(`  cd ${relativeOutput}`);
    console.log("  npm install");
    console.log("  npx expo start");
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

main().catch((error: unknown) => {
  console.error("Fatal error:", error instanceof Error ? error.message : error);
  process.exit(1);
});
