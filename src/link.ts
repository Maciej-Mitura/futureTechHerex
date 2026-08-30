import "dotenv/config";

import { LinkPipelineError, runLinkPipeline } from "./link/runLinkPipeline.js";
import { validateUrl } from "./utils/validate-url.js";

function printUsage(): void {
  console.error("Usage: npm run link -- <url>");
  console.error("");
  console.error("Example:");
  console.error("  npm run link -- https://example.com");
}

async function main(): Promise<void> {
  const urlArg = process.argv[2];

  if (!urlArg || urlArg.startsWith("--")) {
    printUsage();
    process.exit(1);
  }

  let url: string;

  try {
    url = validateUrl(urlArg);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }

  try {
    await runLinkPipeline(url);
  } catch (error) {
    if (error instanceof LinkPipelineError) {
      console.error("");
      console.error(`✗ ${error.stage} failed`);
      console.error(error.message);
      process.exit(1);
    }

    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

main().catch((error: unknown) => {
  console.error("Fatal error:", error instanceof Error ? error.message : error);
  process.exit(1);
});
