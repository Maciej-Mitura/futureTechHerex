import fs from "fs-extra";
import path from "path";

import type { GenerationUsage } from "./saveGeneration.js";

export interface RejectedGenerationRecord {
  provider: "Google Gemini";
  model: string;
  sourceUrl: string;
  validationError: string;
  generatedAt: string;
  durationMs: number;
  usage: GenerationUsage;
}

export async function saveRejectedGeneration(
  artifactsDir: string,
  code: string,
  record: RejectedGenerationRecord,
): Promise<{ tsxPath: string; jsonPath: string }> {
  const tsxPath = path.join(artifactsDir, "generated-index.rejected.tsx");
  const jsonPath = path.join(artifactsDir, "generation-rejected.json");

  await fs.writeFile(tsxPath, code, "utf-8");
  await fs.writeJson(jsonPath, record, { spaces: 2 });

  return { tsxPath, jsonPath };
}
