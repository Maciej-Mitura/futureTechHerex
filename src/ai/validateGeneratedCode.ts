import ts from "typescript";

export function validateGeneratedCode(code: string): void {
  const trimmed = code.trim();

  if (trimmed.length < 50) {
    throw new Error("Generated code is empty or too short.");
  }

  if (!/\bimport\s+/.test(trimmed)) {
    throw new Error("Generated code is missing import statements.");
  }

  if (!/\bexport\s+(default\s+)?(function|const|class)\b/.test(trimmed)) {
    throw new Error("Generated code is missing a component export.");
  }

  if (/\b(document|window)\b/.test(trimmed)) {
    throw new Error("Generated code must not reference browser APIs (document/window).");
  }

  if (/<(html|div|span|button|a|p|h[1-6])\b/i.test(trimmed)) {
    throw new Error("Generated code must not contain HTML elements.");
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
    throw new Error(`Generated code failed TypeScript syntax check: ${message}`);
  }
}
