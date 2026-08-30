# Web-to-Expo Harness

Proof of concept for a reusable AI-driven pipeline that turns any public website into an Expo / React Native representation.

## Goal

```
URL → inspect → capture artifacts → Claude → generate Expo code → write output → (optional) validate/fix
```

This repo is being built incrementally. **Current step:** project scaffolding and CLI entry point only.

## Architecture

```
src/
  index.ts        CLI entry — accepts a URL, validates it
  browser/        Playwright-based page inspection (planned)
  ai/             Claude API integration (planned)
  generator/      Expo project code generation (planned)
  utils/          Shared helpers
artifacts/        Screenshots and structural captures from the browser
output/           Generated Expo projects
```

## Setup

```bash
npm install
cp .env.example .env   # then add your ANTHROPIC_API_KEY
```

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Watch mode for development |
| `npm run generate -- <url>` | Run the pipeline for a URL |
| `npm run typecheck` | Type-check without emitting |

## Usage (current)

```bash
npm run generate -- https://example.com
```

Output:

```
Validated URL: https://example.com/
```

## Environment

| Variable | Description |
|----------|-------------|
| `ANTHROPIC_API_KEY` | Anthropic API key (not used yet) |
| `CLAUDE_MODEL` | Model identifier, e.g. `claude-sonnet-5` (not used yet) |

## Status

- [x] Project scaffold and CLI URL validation
- [ ] Browser inspection with Playwright
- [ ] Claude integration
- [ ] Expo code generation
- [ ] Automated validation / fix loop
