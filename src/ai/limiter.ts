import net from "node:net";
import tls from "node:tls";

export interface RateLimiter {
  limit(input: { key: string }): Promise<{ success: boolean }>;
}

export function createMemoryLimiter(limit: number, windowSeconds: number): RateLimiter {
  const hits = new Map<string, number[]>();
  return {
    async limit({ key }) {
      const now = Date.now();
      const windowMs = windowSeconds * 1000;
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return { success: false };
      }
      recent.push(now);
      hits.set(key, recent);
      return { success: true };
    },
  };
}

interface RedisTarget {
  host: string;
  port: number;
  password?: string;
  tls: boolean;
  db: number;
}

function parseRedisUrl(raw: string): RedisTarget {
  const url = new URL(raw);
  return {
    host: url.hostname,
    port: Number(url.port || (url.protocol === "rediss:" ? 6380 : 6379)),
    password: url.password ? decodeURIComponent(url.password) : undefined,
    tls: url.protocol === "rediss:",
    db: Number(url.pathname.replace("/", "") || "0"),
  };
}

function encode(args: string[]): Buffer {
  const parts = [`*${args.length}\r\n`];
  for (const arg of args) {
    const buf = Buffer.from(arg);
    parts.push(`$${buf.length}\r\n${arg}\r\n`);
  }
  return Buffer.from(parts.join(""));
}

function command(target: RedisTarget, args: string[]): Promise<string> {
  const frames: Buffer[] = [];
  if (target.password) frames.push(encode(["AUTH", target.password]));
  if (target.db) frames.push(encode(["SELECT", String(target.db)]));
  frames.push(encode(args));
  const expected = frames.length;
  return new Promise((resolve, reject) => {
    const socket = target.tls
      ? tls.connect({ host: target.host, port: target.port, servername: target.host })
      : net.connect({ host: target.host, port: target.port });
    let buf = "";
    const fail = (err: Error) => {
      socket.destroy();
      reject(err);
    };
    socket.setTimeout(2000, () => fail(new Error("Redis timed out")));
    socket.on("error", fail);
    socket.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      const lines = buf.split("\r\n");
      if (lines.length - 1 < expected) return;
      socket.end();
      const replies = lines.slice(0, expected);
      const bad = replies.find((line) => line.startsWith("-"));
      if (bad) fail(new Error(bad.slice(1)));
      else resolve(replies[replies.length - 1] ?? "");
    });
    socket.on("connect", () => socket.write(Buffer.concat(frames)));
  });
}

/** Fixed-window counter. INCR + EXPIRE on the first hit of the window. */
export function createRedisLimiter(url: string, limit: number, windowSeconds: number): RateLimiter {
  const target = parseRedisUrl(url);
  const memory = createMemoryLimiter(limit, windowSeconds);
  return {
    async limit({ key }) {
      const bucket = `policrest:ai:${key}:${Math.floor(Date.now() / 1000 / windowSeconds)}`;
      try {
        const countReply = await command(target, ["INCR", bucket]);
        const count = Number(countReply.replace(/^:/, ""));
        if (count === 1) await command(target, ["EXPIRE", bucket, String(windowSeconds + 1)]);
        return { success: Number.isFinite(count) && count <= limit };
      } catch (err) {
        console.error("Redis rate limit failed, using in-memory limiter", err instanceof Error ? err.message : err);
        return memory.limit({ key });
      }
    },
  };
}

export function createLimiter(options: { redisUrl?: string; limit: number; windowSeconds: number }): RateLimiter {
  if (options.redisUrl) return createRedisLimiter(options.redisUrl, options.limit, options.windowSeconds);
  return createMemoryLimiter(options.limit, options.windowSeconds);
}
