# Web-to-Expo Harness

Proof of concept for a reusable AI-driven pipeline that turns any public website into an Expo / React Native representation.

## Goal

```
URL → inspect → capture artifacts → Google Gemini → generate Expo code → materialize Expo project
```

This repo is being built incrementally. **Current step:** full pipeline through Expo project materialization using **Google Gemini** for UI generation.

## Architecture

```
src/
  index.ts                    CLI entry — inspect + optional Gemini generation
  build-expo.ts                 CLI entry — materialize artifacts into Expo (no AI)
  browser/
    inspectWebsite.ts         Playwright-based page inspection
    extractStructure.ts       Visible DOM / UI structure extraction
    saveArtifacts.ts          Writes capture artifacts to disk
  ai/
    geminiClient.ts           Google Gemini client configuration
    generateReactNativeUI.ts  Multimodal Gemini generation
    validateGeneratedCode.ts  Lightweight TSX sanity checks
    saveGeneration.ts         Persists generated UI artifacts
  expo/
    materializeExpoProject.ts Copies template + writes generated screen
  utils/                      Shared helpers
template/
  expo-app/                   Reusable minimal Expo + TypeScript template
artifacts/                    Screenshots, structure, and generated TSX
output/                       Materialized runnable Expo projects
```

## Setup

```bash
npm install
npx playwright install chromium
cp .env.example .env   # then add your GEMINI_API_KEY
```

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Watch mode for development |
| `npm run generate -- <url>` | Inspect a URL and save artifacts (no AI) |
| `npm run generate -- <url> --ai` | Inspect + call **Google Gemini** to generate TSX |
| `npm run generate:ai -- <url>` | Same as above (reliable on Windows if `--ai` is dropped) |
| `npm run build:expo -- <site-key>` | Materialize an existing artifact into a runnable Expo project (no AI) |
| `npm run typecheck` | Type-check harness source and generated artifact TSX |
| `npm run typecheck:artifacts` | Type-check only `artifacts/**/generated-index.tsx` |

## Usage

### 1. Inspection only (no API cost)

```bash
npm run generate -- https://example.com
```

Captures artifacts under `artifacts/<hostname>/`:

```
artifacts/example-com/
  screenshot.png
  page.html
  page.json
  structure.json
```

### 2. Inspection + Google Gemini generation

```bash
npm run generate -- https://example.com --ai
# or, if --ai is not forwarded on your shell:
npm run generate:ai -- https://example.com
```

Requires `GEMINI_API_KEY` in `.env`. This deliberately calls the paid **Google Gemini** API.

Additional outputs:

```
artifacts/example-com/
  generated-index.tsx   Gemini-generated screen source
  generation.json       Model, timing, token usage, summary, warnings
```

### 3. Materialize into a runnable Expo project (no API cost)

After Gemini has produced `generated-index.tsx`, build a local Expo app from the artifact:

```bash
npm run build:expo -- example-com
```

This step is fully local. It does **not** re-inspect the website or call **Google Gemini**.

Output:

```
output/example-com/
  app/
    index.tsx           Copied from artifacts/example-com/generated-index.tsx
  index.ts              Expo entry — registers the generated screen
  package.json
  tsconfig.json
  app.json
  babel.config.js
  ...
```

Run the generated app:

```bash
cd output/example-com
npm install
npx expo start
```

Generated files under `artifacts/` use a dedicated TypeScript config (`artifacts/tsconfig.json`) with `react` and `react-native` types so IDE import resolution works for Gemini output.

## Environment

| Variable | Description |
|----------|-------------|
| `GEMINI_API_KEY` | Google Gemini API key (required for `--ai`) |
| `GEMINI_MODEL` | Model identifier, default `gemini-3.1-pro-preview` |

## Status

- [x] Project scaffold and CLI URL validation
- [x] Browser inspection with Playwright
- [x] Visible UI structure extraction
- [x] Google Gemini UI code generation (`--ai`)
- [x] Expo project materialization (`build:expo`)
- [ ] Automated validation / fix loop
