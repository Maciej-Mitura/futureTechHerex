import type { GenerationUsage } from "../ai/saveGeneration.js";

export function formatTokenUsage(usage: GenerationUsage): string {
  const parts: string[] = [];

  if (usage.promptTokens !== undefined) {
    parts.push(`prompt=${usage.promptTokens}`);
  }
  if (usage.outputTokens !== undefined) {
    parts.push(`output=${usage.outputTokens}`);
  }
  if (usage.totalTokens !== undefined) {
    parts.push(`total=${usage.totalTokens}`);
  }

  return parts.length > 0 ? parts.join(", ") : "unavailable";
}

export function sumUsage(usages: GenerationUsage[]): GenerationUsage {
  const total: GenerationUsage = {};

  for (const usage of usages) {
    if (usage.promptTokens !== undefined) {
      total.promptTokens = (total.promptTokens ?? 0) + usage.promptTokens;
    }
    if (usage.outputTokens !== undefined) {
      total.outputTokens = (total.outputTokens ?? 0) + usage.outputTokens;
    }
    if (usage.totalTokens !== undefined) {
      total.totalTokens = (total.totalTokens ?? 0) + usage.totalTokens;
    }
  }

  return total;
}
