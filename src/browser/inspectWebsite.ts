import { chromium, type Browser, type Page } from "playwright";

import { extractStructure, type PageStructure } from "./extractStructure.js";

export const MOBILE_VIEWPORT = { width: 390, height: 844 } as const;

export type InspectStage = "capture" | "extract";

export interface WebsiteInspectionResult {
  requestedUrl: string;
  finalUrl: string;
  title: string;
  description: string;
  viewport: { width: number; height: number };
  visibleText: string;
  html: string;
  screenshot: Buffer;
  structure: PageStructure;
}

export interface InspectWebsiteOptions {
  onStage?: (stage: InspectStage) => void;
}

const NAVIGATION_TIMEOUT_MS = 30_000;
const LOAD_TIMEOUT_MS = 15_000;
const RENDER_SETTLE_MS = 1_500;

async function extractPageData(page: Page): Promise<{
  title: string;
  description: string;
  visibleText: string;
  html: string;
}> {
  const title = await page.title();

  const meta = page.locator('meta[name="description"]');
  const description =
    (await meta.count()) > 0 ? ((await meta.first().getAttribute("content")) ?? "") : "";

  const visibleText = await page.locator("body").innerText();

  const html = await page.content();

  return { title, description, visibleText, html };
}

async function captureScreenshot(page: Page): Promise<Buffer> {
  const screenshot = await page.screenshot({ fullPage: true, type: "png" });

  if (!screenshot || screenshot.length === 0) {
    throw new Error("Screenshot capture returned empty data.");
  }

  return screenshot;
}

async function closeBrowserResource(
  label: string,
  close: () => Promise<void>,
  primaryError: Error | undefined,
): Promise<void> {
  try {
    await close();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    if (primaryError) {
      console.error(`Warning: failed to close ${label} after inspection error: ${message}`);
      return;
    }

    throw new Error(`Failed to close ${label}: ${message}`);
  }
}

export async function inspectWebsite(
  requestedUrl: string,
  options: InspectWebsiteOptions = {},
): Promise<WebsiteInspectionResult> {
  let browser: Browser | undefined;
  let primaryError: Error | undefined;

  try {
    browser = await chromium.launch({ headless: true });

    const page = await browser.newPage({
      viewport: MOBILE_VIEWPORT,
    });

    try {
      await page.goto(requestedUrl, {
        waitUntil: "domcontentloaded",
        timeout: NAVIGATION_TIMEOUT_MS,
      });

      await page.waitForLoadState("load", { timeout: LOAD_TIMEOUT_MS }).catch(() => {
        // Some pages never reach a full "load" state; continue with what we have.
      });

      await page.locator("body").waitFor({ state: "visible", timeout: LOAD_TIMEOUT_MS });

      // Brief pause so lazy-loaded content and fonts can render visually.
      await new Promise((resolve) => setTimeout(resolve, RENDER_SETTLE_MS));

      options.onStage?.("capture");

      const { title, description, visibleText, html } = await extractPageData(page);
      const screenshot = await captureScreenshot(page);

      options.onStage?.("extract");

      const structure = await extractStructure(page, page.url(), { ...MOBILE_VIEWPORT });

      return {
        requestedUrl,
        finalUrl: page.url(),
        title,
        description,
        viewport: { ...MOBILE_VIEWPORT },
        visibleText,
        html,
        screenshot,
        structure,
      };
    } catch (error) {
      primaryError = mapPlaywrightError(error, requestedUrl);
      throw primaryError;
    } finally {
      await closeBrowserResource("page", () => page.close(), primaryError);
    }
  } catch (error) {
    if (!primaryError) {
      primaryError = error instanceof Error ? error : new Error(String(error));
    }
    throw primaryError;
  } finally {
    if (browser) {
      await closeBrowserResource("browser", () => browser!.close(), primaryError);
    }
  }
}

function mapPlaywrightError(error: unknown, url: string): Error {
  if (!(error instanceof Error)) {
    return new Error(`Failed to inspect website: ${url}`);
  }

  const message = error.message.toLowerCase();

  if (message.includes("timeout") || message.includes("timed out")) {
    return new Error(
      `Navigation timed out for ${url}. The page may be slow or continuously loading.`,
    );
  }

  if (
    message.includes("net::") ||
    message.includes("ns_error") ||
    message.includes("err_") ||
    message.includes("navigation")
  ) {
    return new Error(`Navigation failed for ${url}: ${error.message}`);
  }

  if (message.includes("screenshot")) {
    return new Error(`Screenshot capture failed for ${url}: ${error.message}`);
  }

  return new Error(`Failed to inspect ${url}: ${error.message}`);
}
