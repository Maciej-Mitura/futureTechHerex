import { spawnSync } from "node:child_process";

import fs from "fs-extra";
import path from "path";

export async function installExpoDependencies(
  outputDir: string,
): Promise<{ installed: boolean }> {
  const expoPackagePath = path.join(outputDir, "node_modules", "expo", "package.json");

  if (await fs.pathExists(expoPackagePath)) {
    return { installed: false };
  }

  const result = spawnSync("npm", ["install"], {
    cwd: outputDir,
    encoding: "utf-8",
    shell: process.platform === "win32",
    stdio: "pipe",
  });

  if (result.status !== 0) {
    const output = [result.stdout, result.stderr].filter(Boolean).join("\n").trim();
    throw new Error(output || "npm install failed.");
  }

  return { installed: true };
}
