import fs from "fs-extra";
import path from "path";

export interface GenerationUsage {
  promptTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface GenerationRecord {
  provider: "Google Gemini";
  model: string;
  sourceUrl: string;
  generatedAt: string;
  durationMs: number;
  usage: GenerationUsage;
  summary: string;
  warnings: string[];
}

export async function saveGeneration(
  artifactsDir: string,
  code: string,
  record: GenerationRecord,
): Promise<{ tsxPath: string; jsonPath: string }> {
  const tsxPath = path.join(artifactsDir, "generated-index.tsx");
  const jsonPath = path.join(artifactsDir, "generation.json");

  await fs.writeFile(tsxPath, code, "utf-8");
  await fs.writeJson(jsonPath, record, { spaces: 2 });

  return { tsxPath, jsonPath };
}
