import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Readable } from "node:stream";
import type { AppConfig } from "./env.js";
import { configFromEnv } from "./env.js";
import { buildBindings, type WorkerBindings } from "./bindings.js";
import { createDatabase, type D1Database } from "./db/postgres.js";
import { migrate } from "./db/migrate.js";
import { hydrateSecretsFromKeyVault } from "./azure/keyvault.js";
import { absoluteRequestUrl, clientIp, type RequestTrust } from "./request.js";
import { bootstrapLocalAdmin, handleLocalAndOidc } from "./auth/local-oidc.js";
import { assertSafeStartup } from "./security/startup.js";
import { bodyLimitFor, MAX_BODY_BYTES } from "./http/body-limit.js";

interface WorkerApp {
  fetch(request: Request, env: WorkerBindings, ctx?: unknown): Promise<Response>;
  scheduled(event: unknown, env: WorkerBindings, ctx: { waitUntil(promise: Promise<unknown>): void }): Promise<void>;
}

let workerPromise: Promise<WorkerApp> | undefined;

export function loadWorker(): Promise<WorkerApp> {
  const secure = process.env.COOKIE_SECURE !== "false";
  (globalThis as { __POLICREST_COOKIE_SECURE?: boolean }).__POLICREST_COOKIE_SECURE = secure;
  workerPromise ??= import("./app/worker.js").then((mod) => mod.default as WorkerApp);
  return workerPromise;
}

export interface RunningApp {
  config: AppConfig;
  bindings: WorkerBindings;
  db?: D1Database;
  server: ReturnType<typeof createServer>;
  port: number;
  close(): Promise<void>;
}

async function readNodeBody(req: IncomingMessage, limit = MAX_BODY_BYTES): Promise<Buffer | null> {
  const declared = Number(req.headers["content-length"] ?? "");
  if (Number.isFinite(declared) && declared > limit) return null;
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    for await (const chunk of req) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > limit) return null;
      chunks.push(buf);
    }
  } catch (err) {
    if (total > limit || req.destroyed) return null;
    throw err;
  }
  return Buffer.concat(chunks);
}

function requestHeaders(req: IncomingMessage, trust: RequestTrust): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value == null) continue;
    if (key.toLowerCase() === "cf-connecting-ip") continue;
    if (Array.isArray(value)) value.forEach((item) => headers.append(key, item));
    else headers.set(key, value);
  }
  headers.set("cf-connecting-ip", clientIp(req.headers, req.socket.remoteAddress, trust.trustProxy));
  return headers;
}

async function writeResponse(res: ServerResponse, response: Response) {
  res.statusCode = response.status;
  const cookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie") return;
    res.setHeader(key, value);
  });
  if (cookies.length) res.setHeader("set-cookie", cookies);
  if (!response.body) {
    res.end();
    return;
  }
  Readable.fromWeb(response.body as import("stream/web").ReadableStream).pipe(res);
}

export async function createApp(config: AppConfig = configFromEnv()): Promise<{
  config: AppConfig;
  bindings: WorkerBindings;
  db?: D1Database;
  handle(req: IncomingMessage, res: ServerResponse): Promise<void>;
  close(): Promise<void>;
}> {
  assertSafeStartup(config);
  let db: D1Database | undefined;
  if (config.databaseUrl) {
    db = createDatabase(config.databaseUrl, config.databaseAuth === "entra" ? "entra" : "password");
    await migrate(db);
    await bootstrapLocalAdmin(db, config);
    if (config.localAuth && config.bootstrapAdminEmail) {
      config.bootstrapAdmins = [config.bootstrapAdmins, config.bootstrapAdminEmail].filter(Boolean).join(",");
    }
  } else {
    console.warn("DATABASE_URL is not set. Shared workspace, SCIM, and connectors stay off.");
  }
  const bindings = buildBindings(config, db);
  const worker = await loadWorker();
  const trust: RequestTrust = {
    publicUrl: config.publicUrl,
    trustProxy: config.trustProxy === true,
  };

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const path = (req.url || "/").split("?")[0];
    try {
      if (path === "/healthz") {
        res.statusCode = 200;
        res.setHeader("content-type", "application/json");
        res.setHeader("cache-control", "no-store");
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      if (path === "/readyz") {
        if (!db) {
          res.statusCode = 503;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ ok: false, error: "database not configured" }));
          return;
        }
        await db.ping();
        res.statusCode = 200;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      const pathOnly = (req.url || "/").split("?")[0];
      const method = req.method || "GET";
      let body: Buffer | undefined;
      if (method !== "GET" && method !== "HEAD") {
        const read = await readNodeBody(req, bodyLimitFor(pathOnly, method));
        if (read === null) {
          res.statusCode = 413;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ error: "Request too large" }));
          req.destroy();
          return;
        }
        body = read;
      }
      if (pathOnly.startsWith("/auth/")) {
        const authReq = new Request(absoluteRequestUrl(req.url, req.headers, trust), {
          method,
          headers: requestHeaders(req, trust),
          body: body?.length ? new Uint8Array(body) : undefined,
        });
        const local = await handleLocalAndOidc(authReq, config, db, pathOnly);
        if (local) {
          await writeResponse(res, local);
          return;
        }
        const replay = new Request(authReq.url, {
          method,
          headers: authReq.headers,
          body: body?.length ? new Uint8Array(body) : undefined,
        });
        await writeResponse(res, await worker.fetch(replay, bindings));
        return;
      }
      const replay = new Request(absoluteRequestUrl(req.url, req.headers, trust), {
        method,
        headers: requestHeaders(req, trust),
        body: body?.length ? new Uint8Array(body) : undefined,
      });
      const response = await worker.fetch(replay, bindings);
      await writeResponse(res, response);
    } catch (err) {
      console.error(err);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ error: "Internal error" }));
      } else res.end();
    }
  }

  return {
    config,
    bindings,
    db,
    handle,
    async close() {
      await db?.close();
    },
  };
}

export async function start(config: AppConfig = configFromEnv()): Promise<RunningApp> {
  const app = await createApp(config);
  const server = createServer((req, res) => {
    void app.handle(req, res);
  });
  await new Promise<void>((resolve) => server.listen(config.port, "0.0.0.0", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : config.port;
  console.log(`Policrest listening on http://0.0.0.0:${port}`);
  return {
    config,
    bindings: app.bindings,
    db: app.db,
    server,
    port,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
      await app.close();
    },
  };
}

export async function runScheduled(config: AppConfig = configFromEnv()): Promise<void> {
  const app = await createApp(config);
  const worker = await loadWorker();
  const pending: Promise<unknown>[] = [];
  try {
    await worker.scheduled(
      { cron: "17 6 * * *", scheduledTime: Date.now() },
      app.bindings,
      { waitUntil(promise) { pending.push(Promise.resolve(promise)); } },
    );
    await Promise.all(pending);
  } finally {
    await app.close();
  }
}

async function main() {
  await hydrateSecretsFromKeyVault();
  const running = await start(configFromEnv());
  const shutdown = async () => {
    await running.close();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown());
  process.on("SIGINT", () => void shutdown());
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("server.js") || entry.endsWith("server.ts")) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
