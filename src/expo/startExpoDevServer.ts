import net from "node:net";
import { spawn, type ChildProcess } from "node:child_process";

const EXPO_PORT_CANDIDATES = [8081, 8082, 8083, 8084, 8085] as const;

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();

    server.once("error", () => {
      resolve(false);
    });

    server.listen(port, () => {
      server.close(() => {
        resolve(true);
      });
    });
  });
}

async function resolveExpoPort(): Promise<number> {
  for (const port of EXPO_PORT_CANDIDATES) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }

  return EXPO_PORT_CANDIDATES[1];
}

export async function startExpoDevServer(outputDir: string): Promise<ChildProcess> {
  const port = await resolveExpoPort();

  if (port !== EXPO_PORT_CANDIDATES[0]) {
    console.log(`Using Expo dev server port ${port} (${EXPO_PORT_CANDIDATES[0]} is unavailable).`);
  }

  const child = spawn("npx", ["expo", "start", "--port", String(port)], {
    cwd: outputDir,
    stdio: "inherit",
    shell: process.platform === "win32",
  });

  const shutdown = (): void => {
    if (!child.killed) {
      child.kill("SIGTERM");
    }
  };

  process.once("SIGINT", () => {
    shutdown();
    process.exit(0);
  });

  process.once("SIGTERM", () => {
    shutdown();
    process.exit(0);
  });

  child.once("error", (error) => {
    console.error(`Expo failed to start: ${error.message}`);
    process.exit(1);
  });

  child.once("exit", (code) => {
    if (code && code !== 0) {
      process.exit(code);
    }
  });

  return child;
}
