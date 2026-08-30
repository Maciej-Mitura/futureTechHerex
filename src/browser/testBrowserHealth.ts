import fs from "node:fs";

import { chromium } from "playwright";

const HEALTH_CHECK_URL = "https://example.com";
const EXPECTED_TITLE = "Example Domain";

function printDiagnostics(): void {
  const chromiumPath = chromium.executablePath();

  console.log("Browser health diagnostics");
  console.log("==========================");
  console.log(`Node.js:    ${process.version}`);
  console.log(`Platform:   ${process.platform} ${process.arch}`);

  try {
    const playwrightPkg = JSON.parse(
      fs.readFileSync(new URL("../../node_modules/playwright/package.json", import.meta.url), "utf8"),
    ) as { version: string };
    console.log(`Playwright: ${playwrightPkg.version}`);
  } catch {
    console.log("Playwright: (version lookup failed)");
  }

  console.log(`Chromium:   ${chromiumPath}`);
  console.log(`Exists:     ${fs.existsSync(chromiumPath)}`);
  console.log("");
}

async function closeQuietly(label: string, close: () => Promise<void>): Promise<void> {
  try {
    await close();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Warning: failed to close ${label}: ${message}`);
  }
}

async function main(): Promise<void> {
  printDiagnostics();

  console.log("Launching Chromium...");

  let browser;

  try {
    browser = await chromium.launch({ headless: true });
    console.log("✓ Chromium launched");

    const page = await browser.newPage();

    try {
      await page.goto(HEALTH_CHECK_URL, {
        waitUntil: "domcontentloaded",
        timeout: 30_000,
      });

      const title = await page.title();

      if (title !== EXPECTED_TITLE) {
        throw new Error(`Unexpected page title: "${title}" (expected "${EXPECTED_TITLE}")`);
      }

      console.log(`✓ Loaded ${title}`);
    } finally {
      await closeQuietly("page", () => page.close());
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`✗ Browser health check failed: ${message}`);
    process.exit(1);
  } finally {
    if (browser) {
      await closeQuietly("browser", () => browser!.close());
    }
  }

  console.log("✓ Browser closed cleanly");
}

main().catch((error: unknown) => {
  console.error("Fatal error:", error instanceof Error ? error.message : error);
  process.exit(1);
});
