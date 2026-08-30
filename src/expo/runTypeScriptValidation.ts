import { spawnSync } from "node:child_process";

export interface TypeScriptValidationResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  output: string;
  errorCount: number;
}

export function countTypeScriptErrors(output: string): number {
  const matches = output.match(/error TS\d+:/g);
  return matches?.length ?? 0;
}

export function runTypeScriptValidation(projectDir: string): TypeScriptValidationResult {
  const result = spawnSync("npx", ["tsc", "--noEmit"], {
    cwd: projectDir,
    encoding: "utf-8",
    shell: process.platform === "win32",
  });

  const stdout = result.stdout ?? "";
  const stderr = result.stderr ?? "";
  const output = [stdout, stderr].filter((chunk) => chunk.length > 0).join("\n").trim();
  const exitCode = result.status ?? 1;

  return {
    exitCode,
    stdout,
    stderr,
    output,
    errorCount: countTypeScriptErrors(output),
  };
}
