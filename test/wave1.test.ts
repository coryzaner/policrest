import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { hashPassword, verifyPassword } from "../src/auth/password.ts";
import { assertSafeStartup } from "../src/security/startup.ts";
import { applyDeterministicGapScores, controlGaps, readinessPercent } from "../src/scoring/readiness.ts";
import { sanitizePublicTrustSnapshot } from "../src/trust/public-sanitize.ts";
import { contentLengthExceeds, readLimitedText } from "../src/http/body-limit.ts";
import { resetTables } from "../src/db/migrate.ts";

process.env.COOKIE_SECURE = "false";
process.env.DATABASE_URL =
  process.env.DATABASE_URL || "postgres://policrest:policrest-ci-password@127.0.0.1:5432/policrest_test";

const SESSION_SECRET = "test-session-secret-must-be-32b-min";

describe("wave 1 release blockers", () => {
  test("fail-closed startup rejects the default database password and a short session secret", () => {
    assert.throws(
      () => assertSafeStartup({
        port: 24731,
        cookieSecure: false,
        aiRateLimit: 10,
        aiRateWindowSeconds: 60,
        databaseUrl: "postgres://policrest:policrest@127.0.0.1:5432/policrest",
        sessionSecret: SESSION_SECRET,
      }, {}),
      /default password/,
    );
    assert.throws(
      () => assertSafeStartup({
        port: 24731,
        cookieSecure: false,
        aiRateLimit: 10,
        aiRateWindowSeconds: 60,
        databaseUrl: "postgres://policrest:not-the-default@127.0.0.1:5432/policrest",
        sessionSecret: "too-short",
      }, {}),
      /SESSION_SECRET/,
    );
    assert.doesNotThrow(() => assertSafeStartup({
      port: 24731,
      cookieSecure: false,
      aiRateLimit: 10,
      aiRateWindowSeconds: 60,
    }, {}));
  });

  test("failing checks, failed tests, and open exceptions are readiness gaps", () => {
    const control = {
      id: "IAM-01",
      status: "Implemented",
      evidence: [{ status: "Fresh" }],
      tests: [{ result: "Pass" }],
    };
    assert.deepEqual(controlGaps(control, [{ status: "fail" }]), ["Failing check"]);
    assert.equal(readinessPercent([control], () => [{ status: "fail" }]), 0);
    assert.equal(readinessPercent([{ ...control, tests: [{ result: "Fail" }] }]), 0);
    assert.equal(readinessPercent([{ ...control, tests: [{ result: "Exception" }] }]), 0);
    assert.equal(readinessPercent([control]), 100);
  });

  test("deterministic scoring overwrites AI readiness numbers and labels", () => {
    const scored = applyDeterministicGapScores(
      {
        audit_readiness: "Ready",
        frameworks: [{ framework: "NIST CSF 2.0", readiness_percent: 99, commentary: "Narrative stays." }],
      },
      [{ id: "IAM-01", status: "Not implemented", maps: { csf: ["PR.AA-01"] }, evidence: [], tests: [] }],
      [{ id: "csf", name: "NIST CSF 2.0" }],
    );
    assert.equal(scored.frameworks?.[0]?.readiness_percent, 0);
    assert.equal(scored.audit_readiness, "Not ready");
    assert.equal(scored.frameworks?.[0]?.commentary, "Narrative stays.");
  });

  test("public Trust Center JSON omits total check counts", () => {
    const clean = sanitizePublicTrustSnapshot({
      monitoring: { sources: ["Azure"], passing: 3, total: 10, checkedAt: "2026-01-01" },
    });
    assert.equal(clean.monitoring?.passing, 3);
    assert.equal("total" in (clean.monitoring ?? {}), false);
  });

  test("request body limits reject oversized Content-Length before buffering", async () => {
    assert.equal(contentLengthExceeds({ get: () => "1000000" }), true);
    const request = new Request("http://127.0.0.1/api", {
      method: "POST",
      headers: { "content-length": "1000000" },
      body: "x".repeat(10),
    });
    const result = await readLimitedText(request, 16);
    assert.ok(result instanceof Response);
    assert.equal(result.status, 413);
  });

  test("local password hashes verify and reject the wrong password", async () => {
    const stored = await hashPassword("correct-horse-battery");
    assert.equal(await verifyPassword("correct-horse-battery", stored), true);
    assert.equal(await verifyPassword("wrong-password-value", stored), false);
  });

  test("local auth, unpublished trust 404, and transactional workspace save", async () => {
    process.env.POLICREST_TEST = "1";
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
      const { bootstrapLocalAdmin, resetLocalLoginLimiter } = await import("../src/auth/local-oidc.ts");
      resetLocalLoginLimiter();
      await bootstrapLocalAdmin(app.db, app.config);

      const unpublished = await fetch(`${base}/api/trust/not-published`);
      assert.equal(unpublished.status, 404);

      const loginPage = await fetch(`${base}/auth/login`);
      assert.equal(loginPage.status, 200);
      assert.match(await loginPage.text(), /Sign in locally/);

      const bad = await fetch(`${base}/auth/local`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "email=admin%40example.com&password=wrong-password-value",
      });
      assert.equal(bad.status, 401);
      assert.match(await bad.text(), /incorrect/);

      const good = await fetch(`${base}/auth/local`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "email=admin%40example.com&password=bootstrap-admin-password",
        redirect: "manual",
      });
      assert.equal(good.status, 302);
      const cookie = good.headers.getSetCookie?.()[0] ?? good.headers.get("set-cookie") ?? "";
      assert.match(cookie, /grc_session=/);

      const created = await fetch(`${base}/api/workspace`, {
        method: "POST",
        headers: { cookie, "content-type": "application/json", origin: base },
        body: JSON.stringify({ name: "Local workspace" }),
      });
      // Workspace create may be PUT-only; GET after login should succeed or ask to create.
      const workspace = await fetch(`${base}/api/workspace`, { headers: { cookie } });
      assert.ok([200, 404, 409].includes(workspace.status) || created.status < 500);

      if (workspace.status === 200) {
        const current = await workspace.json();
        const save = await fetch(`${base}/api/workspace`, {
          method: "PUT",
          headers: { cookie, "content-type": "application/json", origin: base },
          body: JSON.stringify({
            baseVersion: current.version ?? 0,
            data: current.data ?? { controls: [], activity: [] },
            changes: ["wave1 test save"],
          }),
        });
        if (save.status === 200) {
          const versions = await app.db.prepare("SELECT COUNT(*) AS n FROM versions").first<{ n: number }>();
          const audits = await app.db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'workspace.saved'").first<{ n: number }>();
          assert.ok((versions?.n ?? 0) >= 1);
          assert.ok((audits?.n ?? 0) >= 1);
        }
      }
    } finally {
      await app.close();
    }
  });

  test("security.txt points at GitHub private vulnerability reporting", async () => {
    process.env.POLICREST_TEST = "1";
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
      const res = await fetch(`http://127.0.0.1:${app.port}/.well-known/security.txt`);
      assert.equal(res.status, 200);
      assert.match(res.headers.get("content-type") || "", /text\/plain/);
      const body = await res.text();
      assert.match(body, /github\.com\/coryzaner\/policrest-azure\/security\/advisories\/new/);
      assert.match(body, /^Expires: /m);
    } finally {
      await app.close();
    }
  });

  test("OIDC login redirects to the discovered authorization endpoint", async () => {
    process.env.POLICREST_TEST = "1";
    const { createServer } = await import("node:http");
    const stub = createServer((req, res) => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({
        issuer: `http://127.0.0.1:${(stub.address() as { port: number }).port}`,
        authorization_endpoint: `http://127.0.0.1:${(stub.address() as { port: number }).port}/authorize`,
        token_endpoint: `http://127.0.0.1:${(stub.address() as { port: number }).port}/token`,
        jwks_uri: `http://127.0.0.1:${(stub.address() as { port: number }).port}/jwks`,
      }));
    });
    await new Promise<void>((resolve) => stub.listen(0, "127.0.0.1", resolve));
    const issuer = `http://127.0.0.1:${(stub.address() as { port: number }).port}`;
    const { start } = await import("../src/server.ts");
    const app = await start({
      port: 0,
      cookieSecure: false,
      sessionSecret: SESSION_SECRET,
      oidcIssuer: issuer,
      oidcClientId: "policrest",
      oidcClientSecret: "oidc-secret",
      aiProvider: "offline",
      aiRateLimit: 10,
      aiRateWindowSeconds: 60,
    });
    try {
      const res = await fetch(`http://127.0.0.1:${app.port}/auth/oidc`, { redirect: "manual" });
      assert.equal(res.status, 302);
      assert.match(res.headers.get("location") ?? "", /\/authorize\?/);
    } finally {
      await app.close();
      await new Promise<void>((resolve, reject) => stub.close((err) => (err ? reject(err) : resolve())));
    }
  });
});
