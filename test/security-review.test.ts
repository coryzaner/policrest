import assert from "node:assert/strict";
import http from "node:http";
import { describe, test } from "node:test";
import { resetTables } from "../src/db/migrate.ts";

process.env.COOKIE_SECURE = "false";
process.env.POLICREST_TEST = "1";
process.env.DATABASE_URL =
  process.env.DATABASE_URL || "postgres://policrest:policrest-ci-password@127.0.0.1:5432/policrest_test";

const SESSION_SECRET = "test-session-secret-must-be-32b-min";

function b64url(value: Buffer | string) {
  return Buffer.from(value).toString("base64url");
}

async function signJwt(
  alg: "RS256" | "ES256",
  privateKey: CryptoKey,
  kid: string,
  claims: Record<string, unknown>,
) {
  const header = b64url(JSON.stringify({ alg, kid, typ: "JWT" }));
  const payload = b64url(JSON.stringify(claims));
  const data = new TextEncoder().encode(`${header}.${payload}`);
  const signature = alg === "RS256"
    ? await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, data)
    : await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, data);
  return `${header}.${payload}.${b64url(Buffer.from(signature))}`;
}

function unsignedJwt(claims: Record<string, unknown>) {
  const header = b64url(JSON.stringify({ alg: "none", kid: "test-key", typ: "JWT" }));
  const payload = b64url(JSON.stringify(claims));
  return `${header}.${payload}.`;
}

async function startIdp(keys: Record<string, unknown>[], tokenFor: (nonce: string) => Promise<string> | string) {
  const server = http.createServer((req, res) => {
    const port = (server.address() as { port: number }).port;
    const issuer = `http://127.0.0.1:${port}`;
    res.setHeader("content-type", "application/json");
    if (req.url === "/.well-known/openid-configuration") {
      res.end(JSON.stringify({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/jwks`,
      }));
      return;
    }
    if (req.url === "/jwks") {
      res.end(JSON.stringify({ keys }));
      return;
    }
    if (req.url === "/token") {
      const chunks: Buffer[] = [];
      req.on("data", (chunk) => chunks.push(chunk));
      req.on("end", () => {
        void Promise.resolve(tokenFor(currentNonce)).then((idToken) => {
          res.end(JSON.stringify({ id_token: idToken }));
        });
      });
      return;
    }
    res.statusCode = 404;
    res.end("{}");
  });
  let currentNonce = "";
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    issuer: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    setNonce(nonce: string) { currentNonce = nonce; },
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

async function oidcCallback(appPort: number, idp: { setNonce(nonce: string): void }) {
  const base = `http://127.0.0.1:${appPort}`;
  const start = await fetch(`${base}/auth/oidc`, { redirect: "manual" });
  assert.equal(start.status, 302);
  const location = new URL(start.headers.get("location") || "");
  const nonce = location.searchParams.get("nonce") || "";
  idp.setNonce(nonce);
  const cookie = (start.headers.getSetCookie?.() ?? []).map((item) => item.split(";")[0]).join("; ");
  return fetch(`${base}/auth/oidc/callback?code=test-code&state=${location.searchParams.get("state")}`, {
    headers: { cookie },
    redirect: "manual",
  });
}

function chunkedUntilLimit(port: number, path: string, totalBytes: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: "127.0.0.1",
      port,
      path,
      method: "POST",
      headers: { "content-type": "application/json", "transfer-encoding": "chunked", origin: `http://127.0.0.1:${port}` },
    }, (res) => {
      clearTimeout(timer);
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on("error", (err) => {
      if ((err as NodeJS.ErrnoException).code === "ECONNRESET") return;
      clearTimeout(timer);
      reject(err);
    });
    const timer = setTimeout(() => {
      req.destroy();
      reject(new Error("server buffered the chunked body instead of returning 413"));
    }, 4000);
    req.on("response", () => clearTimeout(timer));
    const chunk = Buffer.alloc(16 * 1024, 0x61);
    let sent = 0;
    const pump = () => {
      if (sent >= totalBytes) return;
      sent += chunk.length;
      if (!req.write(chunk)) req.once("drain", pump);
      else pump();
    };
    pump();
  });
}

describe("security review regressions", { concurrency: 1 }, () => {
  test("OIDC rejects alg none and bad signatures and accepts RS256 and ES256", async () => {
    const rsa = await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    );
    const ec = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const other = await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    );
    const rsaJwk = await crypto.subtle.exportKey("jwk", rsa.publicKey);
    const ecJwk = await crypto.subtle.exportKey("jwk", ec.publicKey);
    let mode: "none" | "bad" | "rs256" | "es256" = "none";
    let nonce = "";
    const idp = await startIdp(
      [
        { ...rsaJwk, kid: "rsa", alg: "RS256", use: "sig" },
        { ...ecJwk, kid: "ec", alg: "ES256", use: "sig" },
      ],
      async () => {
        const claims = {
          iss: idp.issuer,
          aud: "policrest",
          nonce,
          exp: Math.floor(Date.now() / 1000) + 300,
          sub: "user-1",
          email: "admin@example.com",
          email_verified: true,
          name: "Admin",
        };
        if (mode === "none") return unsignedJwt(claims);
        if (mode === "bad") return signJwt("RS256", other.privateKey, "rsa", claims);
        if (mode === "es256") return signJwt("ES256", ec.privateKey, "ec", claims);
        return signJwt("RS256", rsa.privateKey, "rsa", claims);
      },
    );
    const { start } = await import("../src/server.ts");
    const app = await start({
      port: 0,
      cookieSecure: false,
      sessionSecret: SESSION_SECRET,
      oidcIssuer: idp.issuer,
      oidcClientId: "policrest",
      oidcClientSecret: "oidc-secret",
      aiProvider: "offline",
      aiRateLimit: 10,
      aiRateWindowSeconds: 60,
    });
    try {
      for (const next of ["none", "bad", "rs256", "es256"] as const) {
        mode = next;
        const base = `http://127.0.0.1:${app.port}`;
        const begin = await fetch(`${base}/auth/oidc`, { redirect: "manual" });
        nonce = new URL(begin.headers.get("location") || "").searchParams.get("nonce") || "";
        idp.setNonce(nonce);
        const cookie = (begin.headers.getSetCookie?.() ?? []).map((item) => item.split(";")[0]).join("; ");
        const callback = await fetch(`${base}/auth/oidc/callback?code=test-code&state=${new URL(begin.headers.get("location") || "").searchParams.get("state")}`, {
          headers: { cookie },
          redirect: "manual",
        });
        if (next === "none" || next === "bad") assert.equal(callback.status, 401, next);
        else {
          assert.equal(callback.status, 302, next);
          assert.match(callback.headers.get("set-cookie") || "", /grc_session=/);
        }
      }
    } finally {
      await app.close();
      await idp.close();
    }
  });

  test("workspace saves allow 150 KB and reject bodies over 2 MiB", async () => {
    const { resetLocalLoginLimiter, bootstrapLocalAdmin } = await import("../src/auth/local-oidc.ts");
    resetLocalLoginLimiter();
    const { start } = await import("../src/server.ts");
    const app = await start({
      port: 0,
      databaseUrl: process.env.DATABASE_URL,
      cookieSecure: false,
      sessionSecret: SESSION_SECRET,
      localAuth: true,
      bootstrapAdminEmail: "admin@example.com",
      bootstrapAdminPassword: "bootstrap-admin-password",
      bootstrapAdmins: "admin@example.com",
      aiProvider: "offline",
      aiRateLimit: 10,
      aiRateWindowSeconds: 60,
    });
    const base = `http://127.0.0.1:${app.port}`;
    try {
      assert.ok(app.db);
      await resetTables(app.db);
      await bootstrapLocalAdmin(app.db, app.config);
      const login = await fetch(`${base}/auth/local`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "email=admin%40example.com&password=bootstrap-admin-password",
        redirect: "manual",
      });
      assert.equal(login.status, 302);
      const cookie = (login.headers.getSetCookie?.() ?? [])[0]?.split(";")[0] ?? "";
      const workspace = await fetch(`${base}/api/workspace`, { headers: { cookie } });
      assert.equal(workspace.status, 200);
      const current = await workspace.json() as { version?: number; data?: Record<string, unknown> };
      const padded = { ...(current.data ?? {}), pad: "x".repeat(150 * 1024) };
      const save = await fetch(`${base}/api/workspace`, {
        method: "PUT",
        headers: { cookie, "content-type": "application/json", origin: base },
        body: JSON.stringify({ baseVersion: current.version ?? 0, data: padded, changes: ["size check"] }),
      });
      assert.equal(save.status, 200);

      const tooBig = await fetch(`${base}/api/workspace`, {
        method: "PUT",
        headers: { cookie, "content-type": "application/json", origin: base },
        body: JSON.stringify({ baseVersion: 1, data: { pad: "y".repeat(2 * 1024 * 1024) }, changes: [] }),
      });
      assert.equal(tooBig.status, 413);
    } finally {
      await app.close();
    }
  });

  test("chunked bodies over 96 KiB are rejected on AI and auth routes before the full payload arrives", async () => {
    const { start } = await import("../src/server.ts");
    const app = await start({
      port: 0,
      cookieSecure: false,
      sessionSecret: SESSION_SECRET,
      aiProvider: "offline",
      aiRateLimit: 10,
      aiRateWindowSeconds: 60,
    });
    try {
      assert.equal(await chunkedUntilLimit(app.port, "/api/ai/assess-control", 128 * 1024), 413);
      assert.equal(await chunkedUntilLimit(app.port, "/auth/local", 128 * 1024), 413);
    } finally {
      await app.close();
    }
  });

  test("local password login is rate limited", async () => {
    const { resetLocalLoginLimiter, bootstrapLocalAdmin } = await import("../src/auth/local-oidc.ts");
    resetLocalLoginLimiter();
    const { start } = await import("../src/server.ts");
    const app = await start({
      port: 0,
      databaseUrl: process.env.DATABASE_URL,
      cookieSecure: false,
      sessionSecret: SESSION_SECRET,
      localAuth: true,
      bootstrapAdminEmail: "admin@example.com",
      bootstrapAdminPassword: "bootstrap-admin-password",
      bootstrapAdmins: "admin@example.com",
      aiProvider: "offline",
      aiRateLimit: 10,
      aiRateWindowSeconds: 60,
    });
    const base = `http://127.0.0.1:${app.port}`;
    try {
      assert.ok(app.db);
      await resetTables(app.db);
      await bootstrapLocalAdmin(app.db, app.config);
      let last = 0;
      for (let i = 0; i < 8; i++) {
        const res = await fetch(`${base}/auth/local`, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: "email=admin%40example.com&password=wrong-password-value",
        });
        last = res.status;
        assert.equal(res.status, 401);
      }
      const blocked = await fetch(`${base}/auth/local`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "email=admin%40example.com&password=wrong-password-value",
      });
      assert.equal(last, 401);
      assert.equal(blocked.status, 429);
    } finally {
      await app.close();
    }
  });

  test("offline gap assessment counts a failing connector check as a gap", async () => {
    const { start } = await import("../src/server.ts");
    const app = await start({
      port: 0,
      cookieSecure: false,
      sessionSecret: SESSION_SECRET,
      aiProvider: "offline",
      aiRateLimit: 10,
      aiRateWindowSeconds: 60,
    });
    try {
      const res = await fetch(`http://127.0.0.1:${app.port}/api/ai/gap-assessment`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          frameworks: ["NIST CSF 2.0"],
          workspace: JSON.stringify({
            frameworks: [{ id: "csf", name: "NIST CSF 2.0" }],
            controls: [{
              id: "IAM-01",
              title: "MFA for administrators",
              status: "Implemented",
              maps: { csf: ["PR.AA-01"] },
              evidence: [{ name: "export", status: "Fresh" }],
              last_test: "Pass",
            }],
            checks: [{ status: "fail", controls: ["IAM-01"] }],
          }),
        }),
      });
      assert.equal(res.status, 200);
      const body = await res.json() as { result: { frameworks: { readiness_percent: number }[]; audit_readiness: string } };
      const scored = (body as { result: { result: { frameworks: { readiness_percent: number }[]; audit_readiness: string } } }).result.result;
      assert.equal(scored.frameworks[0]?.readiness_percent, 0);
      assert.equal(scored.audit_readiness, "Not ready");
    } finally {
      await app.close();
    }
  });
});
