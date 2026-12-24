import type { AppConfig } from "../env.js";

const DEFAULT_DB_PASSWORD = "policrest";

export function databasePassword(databaseUrl: string | undefined): string | undefined {
  if (!databaseUrl) return undefined;
  try {
    const url = new URL(databaseUrl);
    return url.password ? decodeURIComponent(url.password) : undefined;
  } catch {
    return undefined;
  }
}

/** Demo mode is the process with no DATABASE_URL. Shared workspaces fail closed. */
export function assertSafeStartup(config: AppConfig, env: NodeJS.ProcessEnv = process.env): void {
  if (!config.databaseUrl) return;
  if (env.POLICREST_TEST === "1") return;
  const password = databasePassword(config.databaseUrl);
  if (password === DEFAULT_DB_PASSWORD) {
    throw new Error("Refusing to start: DATABASE_URL uses the default password 'policrest'.");
  }
  if (!config.sessionSecret || config.sessionSecret.length < 32) {
    throw new Error("Refusing to start: SESSION_SECRET must be at least 32 characters when a database is configured.");
  }
}
