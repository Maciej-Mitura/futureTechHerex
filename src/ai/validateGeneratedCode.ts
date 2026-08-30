import ts from "typescript";

export class GeneratedCodeValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeneratedCodeValidationError";
  }
}

interface BrowserApiRule {
  pattern: RegExp;
  label: string;
}

const BROWSER_API_RULES: BrowserApiRule[] = [
  { pattern: /\bwindow\s*\.\s*[a-zA-Z_$][\w$]*/, label: "window property access" },
  { pattern: /\bdocument\s*\.\s*[a-zA-Z_$][\w$]*/, label: "document property access" },
  { pattern: /\btypeof\s+window\b/, label: "typeof window" },
  { pattern: /\bglobalThis\.window\b/, label: "globalThis.window" },
  { pattern: /\bglobalThis\.document\b/, label: "globalThis.document" },
  { pattern: /\blocalStorage\s*[\.\[]/, label: "localStorage" },
  { pattern: /\bsessionStorage\s*[\.\[]/, label: "sessionStorage" },
  {
    pattern: /\bnavigator\s*\.\s*(?:userAgent|geolocation|clipboard|mediaDevices|serviceWorker|plugins|languages|hardwareConcurrency|vendor)\b/,
    label: "navigator browser API",
  },
];

function stripBlockComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, "");
}

function stripLineComments(code: string): string {
  return code.replace(/\/\/[^\n\r]*/g, "");
}

function stripStringLiterals(code: string): string {
  return code
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/`(?:\\.|[^`\\])*`/g, "``");
}

function prepareForBrowserApiScan(code: string): string {
  return stripStringLiterals(stripLineComments(stripBlockComments(code)));
}

export function detectBrowserOnlyApiUsage(code: string): string | null {
  const scanTarget = prepareForBrowserApiScan(code);

  for (const rule of BROWSER_API_RULES) {
    const match = rule.pattern.exec(scanTarget);
    if (match) {
      const snippet = match[0].trim();
      return `Generated code contains browser-only API usage: ${snippet}`;
    }
  }

  return null;
}

export function validateGeneratedCode(code: string): void {
  const trimmed = code.trim();

  if (trimmed.length < 50) {
    throw new GeneratedCodeValidationError("Generated code is empty or too short.");
  }

  if (!/\bimport\s+/.test(trimmed)) {
    throw new GeneratedCodeValidationError("Generated code is missing import statements.");
  }

  if (!/\bexport\s+(default\s+)?(function|const|class)\b/.test(trimmed)) {
    throw new GeneratedCodeValidationError("Generated code is missing a component export.");
  }

  const browserApiError = detectBrowserOnlyApiUsage(trimmed);
  if (browserApiError) {
    throw new GeneratedCodeValidationError(browserApiError);
  }

  if (/<(html|div|span|button|a|p|h[1-6])\b/i.test(trimmed)) {
    throw new GeneratedCodeValidationError("Generated code must not contain HTML elements.");
  }

  try {
    ts.transpileModule(trimmed, {
      compilerOptions: {
        jsx: ts.JsxEmit.React,
        target: ts.ScriptTarget.ES2020,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.NodeNext,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new GeneratedCodeValidationError(
      `Generated code failed TypeScript syntax check: ${message}`,
    );
  }
}
