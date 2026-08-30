import fs from "fs-extra";
import path from "path";

import { ApiError } from "@google/genai";

import type { PageMetadata } from "../browser/saveArtifacts.js";
import type { PageStructure } from "../browser/extractStructure.js";
import {
  createGeminiClient,
  getGeminiModel,
  requireGeminiApiKey,
} from "./geminiClient.js";
import type { GenerationRecord, GenerationUsage } from "./saveGeneration.js";
import { saveRejectedGeneration } from "./saveRejectedGeneration.js";
import {
  GeneratedCodeValidationError,
  validateGeneratedCode,
} from "./validateGeneratedCode.js";

export interface GeminiGenerationResult {
  code: string;
  summary: string;
  warnings: string[];
}

export interface GenerateReactNativeUIResult {
  generation: GeminiGenerationResult;
  record: GenerationRecord;
}

const GENERATION_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    code: {
      type: "string",
      description: "Complete TypeScript source for app/index.tsx",
    },
    summary: {
      type: "string",
      description: "Short description of what was recreated",
    },
    warnings: {
      type: "array",
      items: { type: "string" },
      description: "Elements or aspects that could not be reproduced reliably",
    },
  },
  required: ["code", "summary", "warnings"],
} as const;

function buildPrompt(metadata: PageMetadata, structure: PageStructure): string {
  const pageContext = {
    requestedUrl: metadata.requestedUrl,
    finalUrl: metadata.finalUrl,
    title: metadata.title,
    description: metadata.description,
    viewport: metadata.viewport,
    structureElementCount: metadata.structureElementCount,
    interactionCount: metadata.interactionCount,
    interactionHintCount: metadata.interactionHintCount,
    carouselCount: metadata.carouselCount,
  };

  return `You are the UI conversion component in an automated Web-to-Expo pipeline.

Your task: generate the complete contents of ONE file — app/index.tsx — that reconstructs the supplied website as a mobile React Native screen using Expo + React Native + TypeScript.

## Source context

**Page metadata (JSON):**
${JSON.stringify(pageContext, null, 2)}

**Visible UI structure (JSON):**
${JSON.stringify(structure, null, 2)}

A screenshot of the rendered page is attached as an image. Use it as visual ground truth.

## Generation rules

- Reconstruct the supplied website as a mobile React Native screen.
- Use the screenshot as visual ground truth.
- Use structure.json for exact content, semantic information, dimensions, colors, spacing, and element relationships.
- The target viewport is approximately 390px wide.
- Adapt desktop layouts intelligently for mobile rather than blindly copying desktop positioning.
- Preserve important visible content and visual hierarchy.
- Approximate typography, colors, backgrounds, spacing, borders, and layout.
- Use a ScrollView when content extends vertically.
- Use React Native StyleSheet styling.

## Interaction preservation

The captured structure includes interaction metadata on elements and in \`interactionGroups\`.

### Declarative links

Elements with a non-null \`href\` represent a source link or button associated with a safe destination URL.

When an element has \`href\`:
- Render it with Pressable, TouchableOpacity, or another appropriate React Native pressable control.
- Attach an \`onPress\` handler that calls \`Linking.openURL(href)\`.
- Use the exact \`href\` value from structure.json. Do not invent or modify URLs.

Supported destination protocols: https, http, mailto, tel.

### Local UI interactions (use React state)

You may import \`useState\` from \`react\`.

Use \`interactionHint\` and \`interactionGroup\` fields to recreate supported local interactions ONLY when the metadata supports them:

- **carousel-next / carousel-previous / carousel-dot** with \`interactionGroup\`: maintain a current slide index in state. Use images from the matching \`interactionGroups\` carousel \`items\`. Next/previous buttons update the index (clamp or loop reasonably).
- **tab** with \`interactionGroup\`: maintain active tab state and show the corresponding local content panel.
- **accordion-toggle** with \`interactionGroup\`: maintain expanded/collapsed state for the section.
- **modal-open / modal-close**: maintain visible/hidden modal state locally.
- **menu-toggle** with \`interactionGroup\`: maintain open/closed mobile menu visibility.

When \`interactionHint\` is \`unknown-button\` or interaction purpose is unclear:
- Preserve visual appearance only.
- Do NOT invent arbitrary behaviour.

Do not reproduce JavaScript event handlers, onclick attributes, backend logic, or form submissions.

## Allowed imports (ONLY these)

- react (including useState)
- react-native (including Linking from react-native)

## Forbidden

- HTML elements (div, span, button, a, etc.)
- CSS files, Tailwind, NativeWind
- browser APIs (document, window, DOM)
- Expo Router APIs
- third-party npm packages
- navigation libraries
- backend/API logic

Images may use React Native Image with publicly accessible remote image URLs from the captured structure data when appropriate.

Return JSON with:
- code: the full valid TypeScript/TSX source for app/index.tsx (no markdown fences)
- summary: a short description of what was recreated
- warnings: an array of strings for anything you could not reproduce reliably (empty array if none)`;
}

function parseStructuredResponse(rawText: string): GeminiGenerationResult {
  let parsed: unknown;

  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("Gemini returned malformed JSON. Expected a JSON object with code, summary, and warnings.");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("Gemini returned an invalid structured response (not an object).");
  }

  const result = parsed as Record<string, unknown>;

  if (typeof result.code !== "string" || result.code.trim().length === 0) {
    throw new Error("Gemini structured response is missing a non-empty 'code' field.");
  }

  if (typeof result.summary !== "string") {
    throw new Error("Gemini structured response is missing a 'summary' field.");
  }

  if (!Array.isArray(result.warnings)) {
    throw new Error("Gemini structured response is missing a 'warnings' array.");
  }

  const warnings = result.warnings.filter((item): item is string => typeof item === "string");

  return {
    code: result.code.trim(),
    summary: result.summary.trim(),
    warnings,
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

async function readGenerationInputs(artifactsDir: string): Promise<{
  screenshotBase64: string;
  metadata: PageMetadata;
  structure: PageStructure;
}> {
  const screenshotPath = path.join(artifactsDir, "screenshot.png");
  const pageJsonPath = path.join(artifactsDir, "page.json");
  const structureJsonPath = path.join(artifactsDir, "structure.json");

  for (const filePath of [screenshotPath, pageJsonPath, structureJsonPath]) {
    if (!(await fs.pathExists(filePath))) {
      throw new Error(`Missing required artifact: ${filePath}`);
    }
  }

  const screenshotBuffer = await fs.readFile(screenshotPath);
  const metadata = (await fs.readJson(pageJsonPath)) as PageMetadata;
  const structure = (await fs.readJson(structureJsonPath)) as PageStructure;

  return {
    screenshotBase64: screenshotBuffer.toString("base64"),
    metadata,
    structure,
  };
}

export async function generateReactNativeUI(artifactsDir: string): Promise<GenerateReactNativeUIResult> {
  const apiKey = requireGeminiApiKey();
  const model = getGeminiModel();
  const ai = createGeminiClient(apiKey);

  const { screenshotBase64, metadata, structure } = await readGenerationInputs(artifactsDir);
  const prompt = buildPrompt(metadata, structure);

  const startedAt = Date.now();

  let response;

  try {
    response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType: "image/png",
                data: screenshotBase64,
              },
            },
            { text: prompt },
          ],
        },
      ],
      config: {
        systemInstruction:
          "You generate production-quality Expo React Native TypeScript UI code. " +
          "Respond only with valid JSON matching the requested schema. " +
          "Never wrap code in markdown fences.",
        temperature: 0.2,
        maxOutputTokens: 16384,
        responseMimeType: "application/json",
        responseJsonSchema: GENERATION_RESPONSE_SCHEMA,
      },
    });
  } catch (error) {
    throw mapGeminiError(error);
  }

  const durationMs = Date.now() - startedAt;

  if (response.promptFeedback?.blockReason) {
    throw new Error(
      `Gemini blocked the request (${response.promptFeedback.blockReason}): ` +
        (response.promptFeedback.blockReasonMessage ?? "Content was filtered by safety settings."),
    );
  }

  const rawText = response.text?.trim();
  if (!rawText) {
    throw new Error("Gemini returned an empty response.");
  }

  const generation = parseStructuredResponse(rawText);
  const usage = extractUsage(response.usageMetadata);

  try {
    validateGeneratedCode(generation.code);
  } catch (error) {
    if (error instanceof GeneratedCodeValidationError) {
      await saveRejectedGeneration(artifactsDir, generation.code, {
        provider: "Google Gemini",
        model,
        sourceUrl: metadata.finalUrl,
        validationError: error.message,
        generatedAt: new Date().toISOString(),
        durationMs,
        usage,
      });
    }

    throw error;
  }

  const record: GenerationRecord = {
    provider: "Google Gemini",
    model,
    sourceUrl: metadata.finalUrl,
    generatedAt: new Date().toISOString(),
    durationMs,
    usage,
    summary: generation.summary,
    warnings: generation.warnings,
  };

  return { generation, record };
}
