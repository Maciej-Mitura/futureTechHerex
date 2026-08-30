import type { PageStructure } from "./extractStructure.js";

export interface ExtractionConfig {
  url: string;
  viewport: { width: number; height: number };
  maxTextLength: number;
  maxElements: number;
  minDimension: number;
}

export function extractStructureInBrowser(config: ExtractionConfig): PageStructure;
