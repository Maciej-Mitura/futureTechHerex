import { ApiError } from "@google/genai";

import {
  createGeminiClient,
  getGeminiModel,
  requireGeminiApiKey,
} from "./geminiClient.js";
import type { GenerationUsage } from "./saveGeneration.js";

export interface ExpoRepairContext {
  sourceCode: string;
  typescriptErrors: string;
  packageJson: Record<string, unknown>;
  tsconfigJson?: Record<string, unknown>;
}

export interface ExpoRepairResult {
  code: string;
  explanation: string;
  model: string;
  durationMs: number;
  usage: GenerationUsage;
}

const REPAIR_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    code: {
      type: "string",
      description: "Complete corrected app/index.tsx source",
    },
    explanation: {
      type: "string",
      description: "Short explanation of the changes made",
    },
  },
  required: ["code", "explanation"],
} as const;

function buildRepairPrompt(context: ExpoRepairContext): string {
  const environment = {
    dependencies: context.packageJson.dependencies ?? {},
    devDependencies: context.packageJson.devDependencies ?? {},
    tsconfig: context.tsconfigJson ?? null,
  };

  return `You are the code-repair stage of an automated Web-to-Expo pipeline.

The supplied React Native / Expo TypeScript screen was generated automatically and failed TypeScript validation.

Repair the compiler errors while preserving the existing visual UI and functionality as closely as possible.

Requirements:
- Preserve the current design.
- Preserve existing text/content.
- Preserve existing React Native Linking/openURL interactions.
- Do not redesign the screen.
- Do not remove functionality merely to silence errors unless necessary.
- Do not install new packages.
- Only use APIs available in the supplied Expo / React Native environment.
- Fix the compiler diagnostics provided.
- Return the COMPLETE corrected app/index.tsx.
- The result must remain React Native + TypeScript.
- Do not use browser-only APIs.
- Do not return Markdown fences.

## Environment (package.json excerpt)

${JSON.stringify(environment, null, 2)}

## TypeScript compiler diagnostics

${context.typescriptErrors}

## Current app/index.tsx

${context.sourceCode}`;
}

function parseRepairResponse(rawText: string): { code: string; explanation: string } {
  let parsed: unknown;

  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("Gemini returned malformed JSON. Expected an object with code and explanation.");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("Gemini returned an invalid structured repair response (not an object).");
  }

  const result = parsed as Record<string, unknown>;

  if (typeof result.code !== "string" || result.code.trim().length === 0) {
    throw new Error("Gemini repair response is missing a non-empty 'code' field.");
  }

  if (typeof result.explanation !== "string") {
    throw new Error("Gemini repair response is missing an 'explanation' field.");
  }

  return {
    code: result.code.trim(),
    explanation: result.explanation.trim(),
  };
}

function extractUsage(usageMetadata: {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
} | undefined): GenerationUsage {
  if (!usageMetadata) {
    return {};
  }

  const usage: GenerationUsage = {};

  if (usageMetadata.promptTokenCount !== undefined) {
    usage.promptTokens = usageMetadata.promptTokenCount;
  }
  if (usageMetadata.candidatesTokenCount !== undefined) {
    usage.outputTokens = usageMetadata.candidatesTokenCount;
  }
  if (usageMetadata.totalTokenCount !== undefined) {
    usage.totalTokens = usageMetadata.totalTokenCount;
  }

  return usage;
}

function mapGeminiError(error: unknown): Error {
  if (error instanceof ApiError) {
    return new Error(`Gemini API error (${error.status ?? "unknown"}): ${error.message}`);
  }

  if (error instanceof Error) {
    return error;
  }

  return new Error(String(error));
}

export async function repairExpoScreen(context: ExpoRepairContext): Promise<ExpoRepairResult> {
  const apiKey = requireGeminiApiKey();
  const model = getGeminiModel();
  const ai = createGeminiClient(apiKey);
  const prompt = buildRepairPrompt(context);
  const startedAt = Date.now();

  let response;

  try {
    response = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        systemInstruction:
          "You repair Expo React Native TypeScript UI code. " +
          "Respond only with valid JSON matching the requested schema. " +
          "Never wrap code in markdown fences.",
        temperature: 0.1,
        maxOutputTokens: 16384,
        responseMimeType: "application/json",
        responseJsonSchema: REPAIR_RESPONSE_SCHEMA,
      },
    });
  } catch (error) {
    throw mapGeminiError(error);
  }

  const durationMs = Date.now() - startedAt;

  if (response.promptFeedback?.blockReason) {
    throw new Error(
      `Gemini blocked the repair request (${response.promptFeedback.blockReason}): ` +
        (response.promptFeedback.blockReasonMessage ?? "Content was filtered by safety settings."),
    );
  }

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error("Gemini returned an empty repair response.");
  }

  const { code, explanation } = parseRepairResponse(rawText);

  return {
    code,
    explanation,
    model,
    durationMs,
    usage: extractUsage(response.usageMetadata),
  };
}
