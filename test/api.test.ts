import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createMemoryLimiter } from "../src/ai/limiter.ts";
import { translateSql } from "../src/db/postgres.ts";
import { resetTables } from "../src/db/migrate.ts";

process.env.COOKIE_SECURE = "false";
process.env.POLICREST_TEST = "1";
process.env.DATABASE_URL =
  process.env.DATABASE_URL || "postgres://policrest:policrest-ci-password@127.0.0.1:5432/policrest_test";

const SESSION_SECRET = "test-session-secret-must-be-32b-min";
const TENANT = "11111111-1111-4111-8111-111111111111";
const CLIENT = "22222222-2222-4222-8222-222222222222";

function b64url(bytes: Buffer | Uint8Array) {
  return Buffer.from(bytes).toString("base64url");
}

async function signIdToken(
  privateKey: CryptoKey,
  payload: Record<string, unknown>,
  kid: string,
) {
  const header = b64url(Buffer.from(JSON.stringify({ alg: "RS256", kid, typ: "JWT" })));
  const body = b64url(Buffer.from(JSON.stringify(payload)));
  const data = new TextEncoder().encode(`${header}.${body}`);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, data);
  return `${header}.${body}.${b64url(new Uint8Array(sig))}`;
}

describe("core API and auth", { concurrency: 1 }, () => {
  test("sql placeholders and sqlite time functions translate", () => {
    const sql = translateSql(
      "UPDATE t SET updated_at = datetime('now'), scanned_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND note = 'a?b'",
    );
    assert.match(sql, /to_char\(now\(\) AT TIME ZONE 'UTC'/);
    assert.match(sql, /clock_timestamp\(\)/);
    assert.match(sql, /\$1/);
    assert.doesNotMatch(sql, /WHERE id = \?/);
    assert.match(sql, /'a\?b'/);
  });

  test("memory limiter blocks the next call in the window", async () => {
    const limiter = createMemoryLimiter(2, 60);
    assert.equal((await limiter.limit({ key: "u" })).success, true);
    assert.equal((await limiter.limit({ key: "u" })).success, true);
    assert.equal((await limiter.limit({ key: "u" })).success, false);
    assert.equal((await limiter.limit({ key: "other" })).success, true);
  });

  test("routes, Entra session, workspace, and SCIM", async () => {
    const { start } = await import("../src/server.ts");
    const keys = await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    );
    const privateJwk = await crypto.subtle.exportKey("jwk", keys.privateKey);
    const publicJwk = await crypto.subtle.exportKey("jwk", keys.publicKey);
    const kid = "policrest-test";
    privateJwk.kid = kid;
    privateJwk.alg = "RS256";
    privateJwk.use = "sig";
    publicJwk.kid = kid;
    publicJwk.alg = "RS256";
    publicJwk.use = "sig";

    let idToken = "unset";
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/discovery/v2.0/keys")) {
        return Response.json({ keys: [publicJwk] });
      }
      if (url.includes("/oauth2/v2.0/token")) {
        return Response.json({ id_token: idToken, token_type: "Bearer" });
      }
      if (url.startsWith("http://127.0.0.1") || url.startsWith("http://localhost")) {
        return originalFetch(input, init);
      }
      throw new Error(`unexpected outbound fetch ${url}`);
    };

    const app = await start({
      port: 0,
      databaseUrl: process.env.DATABASE_URL,
      publicUrl: "https://policrest.example.test",
      cookieSecure: false,
      sessionSecret: SESSION_SECRET,
      entraTenantId: TENANT,
      entraClientId: CLIENT,
      entraClientSecret: "test-client-secret",
      bootstrapAdmins: "admin@contoso.test",
      aiProvider: "offline",
      aiRequiresSignin: "true",
      aiRateLimit: 10,
      aiRateWindowSeconds: 60,
      awsOidcKey: JSON.stringify(privateJwk),
    });
    const base = `http://127.0.0.1:${app.port}`;
    try {
      assert.ok(app.db);
      await resetTables(app.db);

      const health = await fetch(`${base}/healthz`);
      assert.equal(health.status, 200);
      const ready = await fetch(`${base}/readyz`);
      assert.equal(ready.status, 200);

      const home = await fetch(`${base}/`);
      assert.equal(home.status, 200);
      assert.match(await home.text(), /Policrest/);
      const script = await fetch(`${base}/js/app.js`);
      assert.equal(script.headers.get("content-type"), "application/javascript; charset=utf-8");
      const font = await fetch(`${base}/fonts/inter-latin.woff2`);
      assert.match(font.headers.get("cache-control") || "", /immutable/);
      assert.equal((await fetch(`${base}/nope`)).status, 404);

      const status = await fetch(`${base}/api/status`);
      assert.equal(status.status, 200);
      const statusBody = await status.json();
      assert.equal(statusBody.ai, "offline");
      assert.equal(statusBody.auth.enabled, true);
      assert.equal(status.headers.get("strict-transport-security"), null);

      const csrf = await fetch(`${base}/api/ai/assess-control`, {
        method: "POST",
        headers: { origin: "https://evil.example", "content-type": "application/json" },
        body: "{}",
      });
      assert.equal(csrf.status, 403);

      const offline = await fetch(`${base}/api/ai/assess-control`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: "IAM-01",
          title: "MFA for administrators",
          description: "Admins must use MFA",
          status: "Not implemented",
        }),
      });
      assert.equal(offline.status, 200);
      const offlineBody = await offline.json();
      assert.equal(offlineBody.mode, "offline");
      assert.equal(offlineBody.result.suggested_status, "Not implemented");

      const catalogRes = await fetch(`${base}/api/connectors`);
      assert.equal(catalogRes.status, 200);
      const catalog = await catalogRes.json();
      const byId = Object.fromEntries(catalog.catalog.map((item: { id: string; available: boolean }) => [item.id, item.available]));
      for (const id of ["aws", "azure", "microsoft365", "intune", "email"]) assert.equal(byId[id], true, id);
      for (const id of ["active-directory", "splunk", "glpi"]) assert.equal(byId[id], false, id);

      assert.equal((await fetch(`${base}/internal/run-connector`, { method: "POST" })).status, 403);
      assert.equal((await fetch(`${base}/internal/run-assessment`, { method: "POST" })).status, 403);
      assert.equal((await fetch(`${base}/scim/v2/Users`)).status, 401);

      const oidc = await fetch(`${base}/.well-known/openid-configuration`);
      assert.equal(oidc.status, 200);
      const oidcBody = await oidc.json();
      assert.equal(oidcBody.issuer, "https://policrest.example.test");
      const jwks = await fetch(`${base}/.well-known/jwks.json`);
      const jwksBody = await jwks.json();
      assert.equal(jwksBody.keys[0].kid, kid);
      assert.equal(jwksBody.keys[0].d, undefined);

      const login = await fetch(`${base}/auth/login`, { redirect: "manual" });
      assert.equal(login.status, 302);
      assert.match(login.headers.get("location") || "", /login\.microsoftonline\.com/);
      const loginUrl = new URL(login.headers.get("location") || "");
      assert.equal(loginUrl.searchParams.get("redirect_uri"), "https://policrest.example.test/auth/callback");
      const oidcCookie = login.headers.getSetCookie().find((cookie) => cookie.startsWith("grc_oidc="));
      assert.ok(oidcCookie);
      const oidcValue = oidcCookie.split(";")[0].slice("grc_oidc=".length);
      const flow = JSON.parse(Buffer.from(oidcValue.split(".")[0], "base64url").toString());
      const now = Math.floor(Date.now() / 1000);
      idToken = await signIdToken(
        keys.privateKey,
        {
          iss: `https://login.microsoftonline.com/${TENANT}/v2.0`,
          aud: CLIENT,
          tid: TENANT,
          oid: "33333333-3333-4333-8333-333333333333",
          name: "Ada Admin",
          preferred_username: "admin@contoso.test",
          nonce: flow.nonce,
          nbf: now - 10,
          exp: now + 3600,
        },
        kid,
      );
      const callback = await fetch(`${base}/auth/callback?code=abc&state=${encodeURIComponent(flow.state)}`, {
        redirect: "manual",
        headers: { cookie: `grc_oidc=${oidcValue}` },
      });
      assert.equal(callback.status, 302, callback.headers.get("location") || "");
      assert.match(callback.headers.get("location") || "", /#dashboard/);
      const sessionCookie = callback.headers.getSetCookie().find((cookie) => cookie.startsWith("grc_session="));
      assert.ok(sessionCookie);
      const session = sessionCookie.split(";")[0];

      const workspace = await fetch(`${base}/api/workspace`, { headers: { cookie: session } });
      assert.equal(workspace.status, 200);
      const ws = await workspace.json();
      assert.equal(ws.role, "admin");
      assert.equal(ws.version, 0);
      assert.equal(ws.workspace.name, "contoso.test");

      const saved = await fetch(`${base}/api/workspace`, {
        method: "PUT",
        headers: { cookie: session, "content-type": "application/json" },
        body: JSON.stringify({
          baseVersion: 0,
          data: { controls: [{ id: "IAM-01", title: "MFA" }] },
          changes: ["added a control"],
        }),
      });
      assert.equal(saved.status, 200, await saved.clone().text());
      assert.equal((await saved.json()).version, 1);

      const conflict = await fetch(`${base}/api/workspace`, {
        method: "PUT",
        headers: { cookie: session, "content-type": "application/json" },
        body: JSON.stringify({ baseVersion: 0, data: { controls: [] }, changes: [] }),
      });
      assert.equal(conflict.status, 409);

      const scimAdmin = await fetch(`${base}/api/workspace/scim`, {
        method: "POST",
        headers: { cookie: session },
      });
      assert.equal(scimAdmin.status, 200);
      const scimBody = await scimAdmin.json();
      assert.match(scimBody.token, /^pcs_/);
      assert.equal(scimBody.endpoint, "https://policrest.example.test/scim/v2");

      const created = await fetch(`${base}/scim/v2/Users`, {
        method: "POST",
        headers: { authorization: `Bearer ${scimBody.token}`, "content-type": "application/json" },
        body: JSON.stringify({ userName: "employee@contoso.test", displayName: "Emp Loyee", active: true }),
      });
      assert.equal(created.status, 201, await created.clone().text());
      const listed = await fetch(
        `${base}/scim/v2/Users?filter=${encodeURIComponent('userName eq "employee@contoso.test"')}`,
        { headers: { authorization: `Bearer ${scimBody.token}` } },
      );
      const listBody = await listed.json();
      assert.equal(listBody.totalResults, 1);
      assert.equal(listBody.Resources[0].userName, "employee@contoso.test");
      assert.equal((await fetch(`${base}/scim/v2/Users`, { headers: { authorization: "Bearer nope" } })).status, 401);

      const assessment = await fetch(`${base}/api/workspace/assessments`, {
        method: "POST",
        headers: { cookie: session, "content-type": "application/json" },
        body: JSON.stringify({ customer: "Northwind Traders" }),
      });
      assert.equal(assessment.status, 200, await assessment.clone().text());
      const assessmentBody = await assessment.json();
      assert.match(assessmentBody.link, /^https:\/\/policrest\.example\.test\/assess\/[A-Za-z0-9_-]{20,}$/);

      const unsigned = await fetch(`${base}/api/workspace`);
      assert.equal(unsigned.status, 401);

      const worker = (await import("../src/recovered/platform.js")).default;
      const pending: Promise<unknown>[] = [];
      await worker.scheduled({ cron: "17 6 * * *" }, app.bindings as unknown as Record<string, unknown>, {
        waitUntil(promise: Promise<unknown>) {
          pending.push(promise);
        },
      });
      await Promise.all(pending);
    } finally {
      globalThis.fetch = originalFetch;
      await app.close();
    }
  });

  test("azure provider rate limit falls back then blocks", async () => {
    const { start } = await import("../src/server.ts");
    const { createServer: createStub } = await import("node:http");
    const stub = createStub((_req, res) => {
      res.statusCode = 503;
      res.end("unavailable");
    });
    await new Promise<void>((resolve) => stub.listen(0, "127.0.0.1", resolve));
    const stubPort = (stub.address() as { port: number }).port;
    const app = await start({
      port: 0,
      databaseUrl: process.env.DATABASE_URL,
      cookieSecure: false,
      aiProvider: "azure-openai",
      aiRateLimit: 2,
      aiRateWindowSeconds: 60,
      azureOpenAIEndpoint: `http://127.0.0.1:${stubPort}`,
      azureOpenAIDeployment: "gpt-test",
      azureOpenAIApiKey: "test-key",
      aiRequiresSignin: "false",
    });
    const base = `http://127.0.0.1:${app.port}`;
    const body = JSON.stringify({
      id: "IAM-01",
      title: "MFA for administrators",
      description: "Admins must use MFA",
      status: "Partially implemented",
      implementation: "MFA is planned for next quarter",
    });
    try {
      const first = await fetch(`${base}/api/ai/assess-control`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      });
      assert.equal(first.status, 200);
      const firstBody = await first.json();
      assert.equal(firstBody.mode, "offline");
      assert.match(firstBody.notice, /rule-based/);
      assert.equal((await fetch(`${base}/api/ai/assess-control`, { method: "POST", headers: { "content-type": "application/json" }, body })).status, 200);
      const blocked = await fetch(`${base}/api/ai/assess-control`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      });
      assert.equal(blocked.status, 429);
    } finally {
      await app.close();
      await new Promise<void>((resolve, reject) => stub.close((err) => (err ? reject(err) : resolve())));
    }
  });
});
