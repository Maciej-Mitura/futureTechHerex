export interface GenerateArgs {
  url: string;
  enableAi: boolean;
}

export function parseGenerateArgs(argv: string[]): GenerateArgs {
  const enableAi = argv.includes("--ai");
  const url = argv.find((arg) => !arg.startsWith("--"));

  if (!url) {
    throw new Error("missing-url");
  }

  return { url, enableAi };
}

export function printGenerateUsage(): void {
  console.error("Usage: npm run generate -- <url> [--ai]");
  console.error("");
  console.error("Examples:");
  console.error("  npm run generate -- https://example.com");
  console.error("  npm run generate -- https://example.com --ai");
}
