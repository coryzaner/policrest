import type { D1Database } from "../db/postgres.js";
import type { AppConfig } from "../env.js";
import { hashPassword, verifyPassword } from "./password.js";
import { oidcUrlAllowed, verifyIdToken } from "./oidc-token.js";
import { cookie, oidcCookieName, readCookie, sessionCookieName, signSession, unsignSession } from "./session.js";

const SESSION_TTL = 8 * 3600;
const LOGIN_LIMIT = 8;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const loginHits = new Map<string, number[]>();

export function resetLocalLoginLimiter(): void {
  loginHits.clear();
}

function allowLogin(ip: string): boolean {
  const now = Date.now();
  const recent = (loginHits.get(ip) ?? []).filter((stamp) => now - stamp < LOGIN_WINDOW_MS);
  if (recent.length >= LOGIN_LIMIT) {
    loginHits.set(ip, recent);
    return false;
  }
  recent.push(now);
  loginHits.set(ip, recent);
  return true;
}

export interface SessionUser {
  name: string;
  email: string;
  oid: string;
  tid: string;
  exp: number;
}

function html(title: string, body: string, status = 200): Response {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<link rel="stylesheet" href="/css/app.css"></head><body class="tc-body"><main class="tc"><section class="tc-hero">
<h1>${title}</h1>${body}</section></main></body></html>`, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

export function localAuthEnabled(config: AppConfig): boolean {
  return config.localAuth === true && (config.sessionSecret?.length ?? 0) >= 32;
}

export function oidcEnabled(config: AppConfig): boolean {
  return Boolean(config.oidcIssuer && config.oidcClientId && config.oidcClientSecret && (config.sessionSecret?.length ?? 0) >= 32);
}

export async function ensureLocalAuthSchema(db: D1Database): Promise<void> {
  await db.execScript(`
CREATE TABLE IF NOT EXISTS local_users (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'))
);`);
}

export async function bootstrapLocalAdmin(db: D1Database, config: AppConfig): Promise<void> {
  if (!localAuthEnabled(config)) return;
  await ensureLocalAuthSchema(db);
  const existing = await db.prepare("SELECT email FROM local_users LIMIT 1").first();
  if (existing) return;
  const email = (config.bootstrapAdminEmail || "admin@example.com").toLowerCase();
  const password = config.bootstrapAdminPassword;
  if (!password || password.length < 12) {
    throw new Error("LOCAL_AUTH requires BOOTSTRAP_ADMIN_PASSWORD of at least 12 characters on first start.");
  }
  await db
    .prepare("INSERT INTO local_users (email, name, password_hash, role) VALUES (?, ?, ?, 'admin')")
    .bind(email, "Local admin", await hashPassword(password))
    .run();
}

async function issueSession(user: SessionUser, config: AppConfig, location = "/#dashboard"): Promise<Response> {
  const token = await signSession(user, config.sessionSecret!, "session");
  return new Response(null, {
    status: 302,
    headers: {
      location,
      "set-cookie": cookie(sessionCookieName(config.cookieSecure), token, SESSION_TTL, config.cookieSecure),
      "cache-control": "no-store",
    },
  });
}

export async function handleLocalAndOidc(
  request: Request,
  config: AppConfig,
  db: D1Database | undefined,
  pathname: string,
): Promise<Response | null> {
  if (pathname === "/auth/error") {
    const message = new URL(request.url).searchParams.get("message") || "Sign-in failed.";
    return html("Sign-in failed", `<p>${escapeHtml(message)}</p><p><a href="/auth/login">Try again</a> · <a href="/">Back to Policrest</a></p>`, 401);
  }

  if (pathname === "/auth/login" && request.method === "GET" && (localAuthEnabled(config) || oidcEnabled(config))) {
    const entra = Boolean(config.entraTenantId && config.entraClientId && config.entraClientSecret);
    const localForm = localAuthEnabled(config)
      ? `<form method="post" action="/auth/local" style="display:grid;gap:8px;max-width:320px">
          <label>Email<input name="email" type="email" required></label>
          <label>Password<input name="password" type="password" required minlength="12"></label>
          <button type="submit">Sign in locally</button></form>`
      : "";
    const oidc = oidcEnabled(config) ? `<p><a href="/auth/oidc">Sign in with OpenID Connect</a></p>` : "";
    const entraLink = entra ? `<p><a href="/auth/entra">Sign in with Microsoft</a></p>` : "";
    return html("Sign in", `${localForm}${oidc}${entraLink}`);
  }

  if (pathname === "/auth/local" && request.method === "POST") {
    if (!localAuthEnabled(config) || !db) return html("Sign-in failed", "<p>Local sign-in is not configured.</p>", 401);
    const ip = request.headers.get("cf-connecting-ip") || "unknown";
    if (!allowLogin(ip)) {
      return html("Sign-in failed", "<p>Too many sign-in attempts. Try again later.</p>", 429);
    }
    const form = new URLSearchParams(await request.text());
    const email = (form.get("email") ?? "").trim().toLowerCase();
    const password = form.get("password") ?? "";
    const row = await db.prepare("SELECT email, name, password_hash FROM local_users WHERE email = ?").bind(email).first<{
      email: string;
      name: string;
      password_hash: string;
    }>();
    if (!row || !(await verifyPassword(password, row.password_hash))) {
      return html("Sign-in failed", "<p>Email or password is incorrect.</p><p><a href=\"/auth/login\">Try again</a></p>", 401);
    }
    return issueSession({
      name: row.name,
      email: row.email,
      oid: `local:${row.email}`,
      tid: "local",
      exp: Math.floor(Date.now() / 1000) + SESSION_TTL,
    }, config);
  }

  if (pathname === "/auth/oidc" && oidcEnabled(config)) {
    if (!oidcUrlAllowed(config.oidcIssuer!)) {
      return html("Sign-in failed", "<p>OIDC_ISSUER must use https.</p>", 502);
    }
    const discovery = await fetch(new URL("/.well-known/openid-configuration", config.oidcIssuer!.replace(/\/$/, "") + "/"));
    if (!discovery.ok) return html("Sign-in failed", "<p>Could not load the OpenID Connect discovery document.</p>", 502);
    const meta = (await discovery.json()) as { issuer?: string; authorization_endpoint?: string };
    if (meta.issuer !== config.oidcIssuer || !meta.authorization_endpoint || !oidcUrlAllowed(meta.authorization_endpoint)) {
      return html("Sign-in failed", "<p>The OpenID Connect discovery document is not acceptable.</p>", 502);
    }
    const state = crypto.randomUUID();
    const nonce = crypto.randomUUID();
    const verifier = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
    const challenge = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))).toString("base64url");
    const packed = await signSession({ state, nonce, verifier, exp: Date.now() / 1000 + 600 }, config.sessionSecret!, "oidc-flow");
    const redirect = `${new URL(request.url).origin}/auth/oidc/callback`;
    const url = new URL(meta.authorization_endpoint);
    url.search = new URLSearchParams({
      client_id: config.oidcClientId!,
      response_type: "code",
      redirect_uri: redirect,
      scope: "openid profile email",
      state,
      nonce,
      code_challenge: challenge,
      code_challenge_method: "S256",
    }).toString();
    return new Response(null, {
      status: 302,
      headers: {
        location: url.toString(),
        "set-cookie": cookie(oidcCookieName(config.cookieSecure), packed, 600, config.cookieSecure),
      },
    });
  }

  if (pathname === "/auth/oidc/callback" && oidcEnabled(config)) {
    const url = new URL(request.url);
    if (url.searchParams.get("error")) {
      return html("Sign-in failed", `<p>${escapeHtml(url.searchParams.get("error_description") || "The identity provider cancelled sign-in.")}</p>`, 401);
    }
    const flow = await unsignSession<{ state: string; nonce: string; verifier: string; exp: number }>(
      readCookie(request.headers.get("cookie"), oidcCookieName(config.cookieSecure)),
      config.sessionSecret!,
      "oidc-flow",
    );
    if (!flow || flow.exp < Date.now() / 1000 || flow.state !== url.searchParams.get("state")) {
      return html("Sign-in failed", "<p>Sign-in session expired. Please try again.</p>", 401);
    }
    if (!oidcUrlAllowed(config.oidcIssuer!)) {
      return html("Sign-in failed", "<p>OIDC_ISSUER must use https.</p>", 401);
    }
    const discovery = await fetch(new URL("/.well-known/openid-configuration", config.oidcIssuer!.replace(/\/$/, "") + "/"));
    if (!discovery.ok) return html("Sign-in failed", "<p>Could not load the OpenID Connect discovery document.</p>", 401);
    const meta = (await discovery.json()) as { token_endpoint?: string; jwks_uri?: string; issuer?: string };
    if (
      meta.issuer !== config.oidcIssuer ||
      !meta.token_endpoint ||
      !meta.jwks_uri ||
      !oidcUrlAllowed(meta.token_endpoint) ||
      !oidcUrlAllowed(meta.jwks_uri)
    ) {
      return html("Sign-in failed", "<p>The OpenID Connect discovery document is not acceptable.</p>", 401);
    }
    const tokenRes = await fetch(meta.token_endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: url.searchParams.get("code") ?? "",
        redirect_uri: `${url.origin}/auth/oidc/callback`,
        client_id: config.oidcClientId!,
        client_secret: config.oidcClientSecret!,
        code_verifier: flow.verifier,
      }),
    });
    const tokens = (await tokenRes.json()) as { id_token?: string };
    if (!tokenRes.ok || !tokens.id_token) return html("Sign-in failed", "<p>The identity provider did not return an ID token.</p>", 401);
    const payload = await verifyIdToken(tokens.id_token, {
      issuer: config.oidcIssuer!,
      audience: config.oidcClientId!,
      nonce: flow.nonce,
      jwksUri: meta.jwks_uri,
    });
    if (!payload) {
      return html("Sign-in failed", "<p>The ID token could not be validated.</p>", 401);
    }
    const email = payload.email_verified === true ? payload.email || "" : "";
    return issueSession({
      name: payload.name || email || "Signed-in user",
      email,
      oid: payload.sub || crypto.randomUUID(),
      tid: new URL(config.oidcIssuer!).host,
      exp: Math.floor(Date.now() / 1000) + SESSION_TTL,
    }, config);
  }

  return null;
}
