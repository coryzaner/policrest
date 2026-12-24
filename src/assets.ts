import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
};

export function publicRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(here, "public"),
    path.join(here, "..", "public"),
    path.join(process.cwd(), "public"),
  ];
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, "index.html"))) return candidate;
  }
  throw new Error("Frontend files were not found next to the server");
}

/** Same paths and cache headers as the Worker entry.js ASSETS fetcher. */
export function createAssets(root = publicRoot()) {
  const base = path.resolve(root);
  return {
    async fetch(req: Request) {
      const url = new URL(req.url);
      let pathname = decodeURIComponent(url.pathname);
      if (pathname.endsWith("/") && pathname !== "/") pathname = pathname.slice(0, -1);
      if (pathname === "/") pathname = "/index.html";
      if (pathname === "/trust") pathname = "/trust.html";
      if (pathname === "/assess") pathname = "/assess.html";
      const rel = pathname.replace(/^\/+/, "");
      if (!rel || rel.includes("\0") || rel.split("/").includes("..")) {
        return new Response("Not found", { status: 404, headers: { "content-type": "text/plain" } });
      }
      const file = path.resolve(base, rel);
      if (!file.startsWith(base + path.sep) && file !== base) {
        return new Response("Not found", { status: 404, headers: { "content-type": "text/plain" } });
      }
      if (!existsSync(file)) {
        return new Response("Not found", { status: 404, headers: { "content-type": "text/plain" } });
      }
      const ext = path.extname(file).toLowerCase();
      const cache = ext === ".woff2" ? "public, max-age=31536000, immutable" : "no-cache";
      const body = readFileSync(file);
      return new Response(body, {
        headers: {
          "content-type": TYPES[ext] || "application/octet-stream",
          "cache-control": cache,
        },
      });
    },
  };
}
