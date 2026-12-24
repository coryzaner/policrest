import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http from "node:http";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createPool } from "../src/db/postgres.ts";
import { absoluteRequestUrl, clientIp, requestOrigin } from "../src/request.ts";

process.env.COOKIE_SECURE = "false";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SESSION_SECRET = "test-session-secret-must-be-32b-min";
const TENANT = "11111111-1111-4111-8111-111111111111";
const CLIENT = "22222222-2222-4222-8222-222222222222";
const CHECKOUT = "11d5960a326750d5838078e36cf38b85af677262";
const SETUP_NODE = "49933ea5288caeca8642d1e84afbd3f7d6820020";

const AI_BODY = JSON.stringify({
  id: "IAM-01",
  title: "MFA for administrators",
  description: "Admins must use MFA",
  status: "Not implemented",
});

function raw(
  port: number,
  options: { path: string; method?: string; headers?: Record<string, string | undefined>; body?: string },
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const body = options.body ?? "";
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries(options.headers ?? {})) {
      if (value !== undefined) headers[key] = value;
    }
    if (body) headers["content-length"] = String(Buffer.byteLength(body));
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: options.path,
        method: options.method ?? "GET",
        headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString(),
          }),
        );
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

function location(headers: http.IncomingHttpHeaders): URL {
  const value = headers.location;
  const loc = Array.isArray(value) ? value[0] : value;
  assert.ok(loc);
  return new URL(loc);
}

async function sessionCookie(oid: string) {
  const payload = {
    name: "Ada Admin",
    email: "ada@contoso.test",
    oid,
    tid: TENANT,
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(SESSION_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`session.${body}`));
  return `grc_session=${body}.${Buffer.from(sig).toString("base64url")}`;
}

async function withApp(
  config: Record<string, unknown>,
  fn: (port: number) => Promise<void>,
) {
  const { start } = await import("../src/server.ts");
  const app = await start({
    port: 0,
    cookieSecure: false,
    aiProvider: "offline",
    aiRequiresSignin: "true",
    aiRateLimit: 10,
    aiRateWindowSeconds: 60,
    ...config,
  });
  try {
    await fn(app.port);
  } finally {
    await app.close();
  }
}

const entra = {
  sessionSecret: SESSION_SECRET,
  entraTenantId: TENANT,
  entraClientId: CLIENT,
  entraClientSecret: "test-client-secret",
};

describe("canonical origin", () => {
  test("public url wins over forwarded host, proto, and the first hop", () => {
    const headers = {
      host: "evil.example",
      "x-forwarded-proto": "http",
      "x-forwarded-host": "evil.example",
    };
    assert.equal(
      requestOrigin(headers, { publicUrl: "https://policrest.example.test/base/", trustProxy: true }),
      "https://policrest.example.test",
    );
    assert.equal(
      absoluteRequestUrl("/auth/callback?code=1", headers, {
        publicUrl: "https://policrest.example.test",
        trustProxy: true,
      }),
      "https://policrest.example.test/auth/callback?code=1",
    );
  });

  test("without a public url, only the ingress hop is trusted", () => {
    const headers = {
      host: "direct.internal",
      "x-forwarded-proto": "http, https",
      "x-forwarded-host": "evil.example, policrest.example.test",
    };
    assert.equal(requestOrigin(headers, { trustProxy: true }), "https://policrest.example.test");
    assert.equal(
      requestOrigin({ ...headers, "x-forwarded-proto": "https, http" }, { trustProxy: true }),
      "http://policrest.example.test",
    );
    assert.equal(requestOrigin(headers, { trustProxy: false }), "http://direct.internal");
  });

  test("login, logout, and csrf use the canonical origin", async () => {
    await withApp({ ...entra, publicUrl: "https://policrest.example.test" }, async (port) => {
      const login = await raw(port, {
        path: "/auth/login",
        headers: {
          "x-forwarded-proto": "http",
          "x-forwarded-host": "evil.example",
          host: "evil.example",
        },
      });
      assert.equal(login.status, 302);
      assert.equal(
        location(login.headers).searchParams.get("redirect_uri"),
        "https://policrest.example.test/auth/callback",
      );
      const logout = await raw(port, { path: "/auth/logout" });
      assert.equal(
        location(logout.headers).searchParams.get("post_logout_redirect_uri"),
        "https://policrest.example.test/",
      );
      const same = await raw(port, {
        path: "/api/ai/assess-control",
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://policrest.example.test" },
        body: AI_BODY,
      });
      assert.equal(same.status, 200);
      const spoofed = await raw(port, {
        path: "/api/ai/assess-control",
        method: "POST",
        headers: { "content-type": "application/json", origin: `http://127.0.0.1:${port}` },
        body: AI_BODY,
      });
      assert.equal(spoofed.status, 403);
    });
  });

  test("forwarded proto is ignored unless the proxy is trusted", async () => {
    await withApp({ ...entra, trustProxy: false }, async (port) => {
      const login = await raw(port, {
        path: "/auth/login",
        headers: { "x-forwarded-proto": "https", "x-forwarded-host": "evil.example" },
      });
      assert.equal(location(login.headers).searchParams.get("redirect_uri"), `http://127.0.0.1:${port}/auth/callback`);
    });
    await withApp({ ...entra, trustProxy: true }, async (port) => {
      const login = await raw(port, {
        path: "/auth/login",
        headers: {
          "x-forwarded-proto": "http, https",
          "x-forwarded-host": "evil.example, policrest.example.test",
        },
      });
      assert.equal(
        location(login.headers).searchParams.get("redirect_uri"),
        "https://policrest.example.test/auth/callback",
      );
    });
  });
});

describe("client ip", () => {
  test("the last forwarded hop is the client, and an invalid hop does not fall back to an earlier one", () => {
    assert.equal(
      clientIp(
        { "x-forwarded-for": "198.51.100.9, 203.0.113.10", "cf-connecting-ip": "198.51.100.9" },
        "10.0.0.4",
        true,
      ),
      "203.0.113.10",
    );
    assert.equal(clientIp({ "x-forwarded-for": "203.0.113.10, nope" }, "10.0.0.4", true), "10.0.0.4");
    assert.equal(clientIp({ "x-forwarded-for": "203.0.113.10", "cf-connecting-ip": "198.51.100.1" }, "10.0.0.4", false), "10.0.0.4");
    assert.equal(clientIp({}, "::ffff:127.0.0.1", false), "127.0.0.1");
  });
});

describe("ai sign-in", () => {
  test("azure openai and claude require a session when the flag is on", async () => {
    let stubHits = 0;
    const stub = http.createServer((_req, res) => {
      stubHits += 1;
      res.statusCode = 503;
      res.end("unavailable");
    });
    await new Promise<void>((resolve) => stub.listen(0, "127.0.0.1", resolve));
    const stubPort = (stub.address() as { port: number }).port;
    let upstream = 0;
    const original = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith("http://127.0.0.1") || url.startsWith("http://localhost")) return original(input, init);
      upstream += 1;
      return new Response("no", { status: 500 });
    };
    try {
      await withApp(
        {
          ...entra,
          aiProvider: "azure-openai",
          aiRequiresSignin: "true",
          azureOpenAIEndpoint: `http://127.0.0.1:${stubPort}`,
          azureOpenAIDeployment: "gpt-test",
          azureOpenAIApiKey: "test-key",
        },
        async (port) => {
          const anon = await raw(port, {
            path: "/api/ai/assess-control",
            method: "POST",
            headers: { "content-type": "application/json" },
            body: AI_BODY,
          });
          assert.equal(anon.status, 401);
          assert.match(anon.body, /Sign in required/);
          const copilot = await raw(port, {
            path: "/api/ai/copilot",
            method: "POST",
            headers: { "content-type": "application/json" },
            body: "{}",
          });
          assert.equal(copilot.status, 401);
          const status = await raw(port, { path: "/api/status" });
          const statusBody = JSON.parse(status.body);
          assert.equal(statusBody.liveAiNeedsSignin, true);
          assert.equal(statusBody.auth.user, null);
          assert.equal(stubHits, 0);

          const cookie = await sessionCookie("33333333-3333-4333-8333-333333333333");
          const signed = await raw(port, {
            path: "/api/ai/assess-control",
            method: "POST",
            headers: { "content-type": "application/json", cookie },
            body: AI_BODY,
          });
          assert.equal(signed.status, 200);
          const signedStatus = JSON.parse((await raw(port, { path: "/api/status", headers: { cookie } })).body);
          assert.equal(signedStatus.liveAiNeedsSignin, false);
          assert.equal(signedStatus.ai, "azure-openai");
          assert.equal(stubHits, 1);
        },
      );
      assert.equal(upstream, 0);

      upstream = 0;
      await withApp(
        {
          ...entra,
          aiProvider: "claude",
          aiRequiresSignin: "true",
          anthropicApiKey: "test-anthropic-key",
        },
        async (port) => {
          const anon = await raw(port, {
            path: "/api/ai/assess-control",
            method: "POST",
            headers: { "content-type": "application/json" },
            body: AI_BODY,
          });
          assert.equal(anon.status, 401);
          assert.equal(upstream, 0);
          const cookie = await sessionCookie("33333333-3333-4333-8333-333333333333");
          const signed = await raw(port, {
            path: "/api/ai/assess-control",
            method: "POST",
            headers: { "content-type": "application/json", cookie },
            body: AI_BODY,
          });
          assert.notEqual(signed.status, 401);
        },
      );
      assert.equal(upstream, 1);
    } finally {
      globalThis.fetch = original;
      await new Promise<void>((resolve, reject) => stub.close((err) => (err ? reject(err) : resolve())));
    }
  });

  test("the limiter keys signed-in calls by user and anonymous calls by the ingress hop", async () => {
    const stub = http.createServer((_req, res) => {
      res.statusCode = 503;
      res.end("unavailable");
    });
    await new Promise<void>((resolve) => stub.listen(0, "127.0.0.1", resolve));
    const stubPort = (stub.address() as { port: number }).port;
    const post = (port: number, headers: Record<string, string | undefined>) =>
      raw(port, {
        path: "/api/ai/assess-control",
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: AI_BODY,
      });
    try {
      await withApp(
        {
          ...entra,
          trustProxy: true,
          aiProvider: "azure-openai",
          aiRequiresSignin: "false",
          aiRateLimit: 1,
          azureOpenAIEndpoint: `http://127.0.0.1:${stubPort}`,
          azureOpenAIDeployment: "gpt-test",
          azureOpenAIApiKey: "test-key",
        },
        async (port) => {
          assert.equal((await post(port, { "x-forwarded-for": "203.0.113.10" })).status, 200);
          const rotated = await post(port, {
            "x-forwarded-for": "198.51.100.8, 203.0.113.10",
            "cf-connecting-ip": "198.51.100.8",
          });
          assert.equal(rotated.status, 429);
          assert.equal((await post(port, { "x-forwarded-for": "203.0.113.11" })).status, 200);
          const userA = await sessionCookie("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
          const userB = await sessionCookie("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
          assert.equal((await post(port, { "x-forwarded-for": "203.0.113.10", cookie: userA })).status, 200);
          assert.equal((await post(port, { "x-forwarded-for": "203.0.113.99", cookie: userA })).status, 429);
          assert.equal((await post(port, { "x-forwarded-for": "203.0.113.10", cookie: userB })).status, 200);
        },
      );

      await withApp(
        {
          trustProxy: false,
          aiProvider: "azure-openai",
          aiRequiresSignin: "false",
          aiRateLimit: 1,
          azureOpenAIEndpoint: `http://127.0.0.1:${stubPort}`,
          azureOpenAIDeployment: "gpt-test",
          azureOpenAIApiKey: "test-key",
        },
        async (port) => {
          assert.equal(
            (await post(port, { "x-forwarded-for": "203.0.113.10", "cf-connecting-ip": "203.0.113.10" })).status,
            200,
          );
          assert.equal(
            (await post(port, { "x-forwarded-for": "203.0.113.11", "cf-connecting-ip": "198.51.100.11" })).status,
            429,
          );
        },
      );
    } finally {
      await new Promise<void>((resolve, reject) => stub.close((err) => (err ? reject(err) : resolve())));
    }
  });
});

describe("entra database token", () => {
  test("a passwordless azure url asks for a database token per connection", async () => {
    const seen: URL[] = [];
    const stub = http.createServer((req, res) => {
      seen.push(new URL(req.url || "/", "http://127.0.0.1"));
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ access_token: "db-token", expires_in: "3600" }));
    });
    await new Promise<void>((resolve) => stub.listen(0, "127.0.0.1", resolve));
    const previous = {
      IDENTITY_ENDPOINT: process.env.IDENTITY_ENDPOINT,
      IDENTITY_HEADER: process.env.IDENTITY_HEADER,
      MSI_ENDPOINT: process.env.MSI_ENDPOINT,
      AZURE_CLIENT_ID: process.env.AZURE_CLIENT_ID,
    };
    process.env.IDENTITY_ENDPOINT = `http://127.0.0.1:${(stub.address() as { port: number }).port}/token`;
    process.env.IDENTITY_HEADER = "test-header";
    delete process.env.MSI_ENDPOINT;
    process.env.AZURE_CLIENT_ID = "app-client-id";
    try {
      const pool = createPool(
        "postgres://policrest_app@db.postgres.database.azure.com:5432/policrest?sslmode=require",
        "entra",
      );
      const password = pool.options.password;
      assert.equal(typeof password, "function");
      assert.equal(await password(), "db-token");
      await pool.end();
      assert.equal(seen.length, 1);
      assert.equal(seen[0].searchParams.get("resource"), "https://ossrdbms-aad.database.windows.net");
      assert.equal(seen[0].searchParams.get("client_id"), "app-client-id");
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
      await new Promise<void>((resolve, reject) => stub.close((err) => (err ? reject(err) : resolve())));
    }
  });
});

describe("template locks", () => {
  test("postgres is private, the app role is not the admin, and actions are pinned", () => {
    const bicep = readFileSync(join(root, "infra/main.bicep"), "utf8");
    const wait = readFileSync(join(root, "infra/wait-pg-role.sh"), "utf8");
    const role = readFileSync(join(root, "src/pg-role.ts"), "utf8");
    const compose = readFileSync(join(root, "compose.yaml"), "utf8");
    const build = readFileSync(join(root, ".github/workflows/build.yml"), "utf8");
    const publish = readFileSync(join(root, ".github/workflows/publish-ghcr.yml"), "utf8");
    const lock = readFileSync(join(root, "package-lock.json"), "utf8");
    assert.match(bicep, /publicNetworkAccess: 'Disabled'/);
    assert.doesNotMatch(bicep, /0\.0\.0\.0/);
    assert.doesNotMatch(bicep, /AllowAzureServices/);
    assert.doesNotMatch(bicep, /snet-jobs|Microsoft\.ContainerInstance|NatGateway|natGateway|pg8000/);
    assert.match(bicep, /delegatedSubnetResourceId:/);
    assert.match(bicep, /enablePurgeProtection: true/);
    assert.match(bicep, /activeDirectoryAuth: 'Enabled'/);
    assert.match(bicep, /@minLength\(32\)/);
    assert.match(bicep, /var databaseUser = 'policrest_app'/);
    assert.match(bicep, /postgres:\/\/\$\{databaseUser\}@/);
    assert.doesNotMatch(bicep, /postgres:\/\/\$\{postgresAdminLogin\}/);
    assert.match(bicep, /DATABASE_AUTH', value: 'entra'/);
    assert.match(bicep, /TRUST_PROXY', value: 'true'/);
    assert.match(bicep, /command: \['node', 'dist\/pg-role\.js'\]/);
    assert.match(bicep, /triggerType: 'Manual'/);
    assert.match(bicep, /dependsOn: \[kvSecretsUser, pgRoleWait\]/);
    assert.match(bicep, /loadTextContent\('wait-pg-role\.sh'\)/);
    assert.doesNotMatch(bicep, /containerSettings|subnetIds/);
    assert.match(wait, /az containerapp job start/);
    assert.match(wait, /Succeeded\) return 0/);
    assert.doesNotMatch(wait, /pip |pg8000|pypi/i);
    assert.match(role, /from "pg"/);
    assert.match(role, /'service', false, false/);
    assert.doesNotMatch(role, /pg8000|pip install|pypi/i);
    assert.match(lock, /"node_modules\/pg": \{\s*"version": "8\.23\.1"/);
    assert.match(compose, /127\.0\.0\.1:24731:24731/);
    assert.match(compose, /127\.0\.0\.1:54329:5432/);
    assert.doesNotMatch(compose, /POSTGRES_PASSWORD:-policrest/);
    assert.match(compose, /DATABASE_AUTH: password/);
    assert.match(compose, /COOKIE_SECURE: "false"/);
    assert.match(compose, /PUBLIC_URL: http:\/\/127\.0\.0\.1:24731/);
    assert.match(compose, /LOCAL_AUTH: "true"/);
    assert.doesNotMatch(build, /uses:\s+\S+@v\d+/);
    assert.doesNotMatch(publish, /uses:\s+\S+@v\d+/);
    assert.match(build, new RegExp(CHECKOUT));
    assert.match(build, new RegExp(SETUP_NODE));
    assert.match(publish, new RegExp(CHECKOUT));
  });
});
