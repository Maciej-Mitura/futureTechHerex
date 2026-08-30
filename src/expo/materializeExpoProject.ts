import fs from "fs-extra";
import path from "path";

import { validateGeneratedCode } from "../ai/validateGeneratedCode.js";

export interface MaterializeOptions {
  siteKey: string;
  cwd?: string;
  silent?: boolean;
}

export interface MaterializeResult {
  outputDir: string;
  screenPath: string;
}

function generatedArtifactPath(cwd: string, siteKey: string): string {
  return path.join(cwd, "artifacts", siteKey, "generated-index.tsx");
}

function templateDirPath(cwd: string): string {
  return path.join(cwd, "template", "expo-app");
}

function outputDirPath(cwd: string, siteKey: string): string {
  return path.join(cwd, "output", siteKey);
}

export async function materializeExpoProject(
  options: MaterializeOptions,
): Promise<MaterializeResult> {
  const cwd = options.cwd ?? process.cwd();
  const siteKey = options.siteKey.trim();
  const log = options.silent ? () => {} : console.log.bind(console);

  if (!siteKey) {
    throw new Error("Site key is required.");
  }

  const generatedPath = generatedArtifactPath(cwd, siteKey);
  const templateDir = templateDirPath(cwd);
  const outputDir = outputDirPath(cwd, siteKey);

  log("[1/3] Loading generated UI...");

  if (!(await fs.pathExists(generatedPath))) {
    throw new Error(
      [
        `Generated UI not found: ${generatedPath}`,
        "Run Google Gemini generation first, for example:",
        "  npm run generate:ai -- https://example.com",
      ].join("\n"),
    );
  }

  const generatedCode = (await fs.readFile(generatedPath, "utf-8")).trim();

  if (!generatedCode) {
    throw new Error(`Generated UI is empty: ${generatedPath}`);
  }

  validateGeneratedCode(generatedCode);

  log("[2/3] Creating Expo project...");

  if (!(await fs.pathExists(templateDir))) {
    throw new Error(`Expo template not found: ${templateDir}`);
  }

  await fs.emptyDir(outputDir);
  await fs.copy(templateDir, outputDir, {
    filter: (src) => !src.includes(`${path.sep}node_modules${path.sep}`),
  });

  log("[3/3] Writing generated screen...");

  const screenPath = path.join(outputDir, "app", "index.tsx");
  await fs.ensureDir(path.dirname(screenPath));
  await fs.writeFile(screenPath, `${generatedCode}\n`, "utf-8");

  const packageJsonPath = path.join(outputDir, "package.json");
  const packageJson = await fs.readJson(packageJsonPath);
  packageJson.name = `web-to-expo-${siteKey}`;
  await fs.writeJson(packageJsonPath, packageJson, { spaces: 2 });

  const appJsonPath = path.join(outputDir, "app.json");
  const appJson = await fs.readJson(appJsonPath);
  appJson.expo.name = siteKey;
  appJson.expo.slug = siteKey;
  await fs.writeJson(appJsonPath, appJson, { spaces: 2 });

  return { outputDir, screenPath };
}
