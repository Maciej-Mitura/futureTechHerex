import { validateUrl } from "./utils/validate-url.js";

async function main(): Promise<void> {
  const urlArg = process.argv[2];

  if (!urlArg) {
    console.error("Usage: npm run generate -- <url>");
    console.error("Example: npm run generate -- https://example.com");
    process.exit(1);
  }

  const url = validateUrl(urlArg);
  console.log(`Validated URL: ${url}`);
}

main().catch((error: unknown) => {
  console.error("Fatal error:", error instanceof Error ? error.message : error);
  process.exit(1);
});
