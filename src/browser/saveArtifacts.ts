import fs from "fs-extra";
import path from "path";

import type { WebsiteInspectionResult } from "./inspectWebsite.js";

export interface PageMetadata {
  requestedUrl: string;
  finalUrl: string;
  title: string;
  description: string;
  viewport: { width: number; height: number };
  visibleText: string;
  structureElementCount: number;
  interactionCount: number;
  interactionHintCount: number;
  carouselCount: number;
}

export async function saveArtifacts(
  hostnameDir: string,
  inspection: WebsiteInspectionResult,
): Promise<string> {
  const artifactsDir = path.join(process.cwd(), "artifacts", hostnameDir);
  await fs.ensureDir(artifactsDir);

  const metadata: PageMetadata = {
    requestedUrl: inspection.requestedUrl,
    finalUrl: inspection.finalUrl,
    title: inspection.title,
    description: inspection.description,
    viewport: inspection.viewport,
    visibleText: inspection.visibleText,
    structureElementCount: inspection.structure.elementCount,
    interactionCount: inspection.structure.interactionCount,
    interactionHintCount: inspection.structure.interactionHintCount,
    carouselCount: inspection.structure.carouselCount,
  };

  await fs.writeFile(path.join(artifactsDir, "page.html"), inspection.html, "utf-8");
  await fs.writeFile(path.join(artifactsDir, "screenshot.png"), inspection.screenshot);
  await fs.writeJson(path.join(artifactsDir, "page.json"), metadata, { spaces: 2 });
  await fs.writeJson(path.join(artifactsDir, "structure.json"), inspection.structure, { spaces: 2 });

  return artifactsDir;
}
