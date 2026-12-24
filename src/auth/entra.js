/** Microsoft Entra ID session and sign-in handlers. */
import { y } from "../runtime/shared.js";
import { __cookieSecure, s } from "../runtime/shared.js";

var Jk = __cookieSecure() ? "__Host-grc_session" : "grc_session",
  Zk = __cookieSecure() ? "__Host-grc_oidc" : "grc_oidc",
  ai = __cookieSecure() ? "__Host-grc_graph" : "grc_graph",
  C6 = "openid profile email",
  Kk =
    "openid profile email offline_access https://graph.microsoft.com/Sites.ReadWrite.All https://graph.microsoft.com/Sites.Manage.All",
  vE = 8 * 3600,
  Xk = 24 * 3600,
  O6 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  Ja = s(
    (e) => {
      const secretOk = (e.SESSION_SECRET?.length ?? 0) >= 32;
      const entra = !!(
        e.ENTRA_TENANT_ID &&
        O6.test(e.ENTRA_TENANT_ID) &&
        e.ENTRA_CLIENT_ID &&
        e.ENTRA_CLIENT_SECRET &&
        secretOk
      );
      const oidc = !!(e.OIDC_ISSUER && e.OIDC_CLIENT_ID && e.OIDC_CLIENT_SECRET && secretOk);
      const local = e.LOCAL_AUTH === "true" && secretOk;
      return entra || oidc || local;
    },
    "authEnabled",
  ),
  hn = new TextEncoder(),
  He = s(
    (e) =>
      btoa(String.fromCharCode(...new Uint8Array(e)))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, ""),
    "b64url",
  ),
  Xt = s(
    (e) =>
      Uint8Array.from(
        atob(
          e.replace(/-/g, "+").replace(/_/g, "/") +
            "===".slice((e.length + 3) % 4),
        ),
        (t) => t.charCodeAt(0),
      ),
    "fromB64url",
  ),
  Gk = s(
    (e = 32) => He(crypto.getRandomValues(new Uint8Array(e))),
    "randomToken",
  );
function ci(e, t) {
  for (let n of (e.headers.get("cookie") ?? "").split(/;\s*/)) {
    let i = n.indexOf("=");
    if (i > 0 && n.slice(0, i) === t) return n.slice(i + 1);
  }
  return null;
}
s(ci, "readCookie");
var jt = s(
  (e, t, n) =>
    `${e}=${t}; Path=/; HttpOnly${__cookieSecure() ? "; Secure" : ""}; SameSite=Lax; Max-Age=${n}`,
  "cookie",
);
async function bE(e) {
  return crypto.subtle.importKey(
    "raw",
    hn.encode(e),
    { name: "HMAC", hash: "SHA-256" },
    !1,
    ["sign", "verify"],
  );
}
s(bE, "hmacKey");
async function si(e, t, n) {
  let i = He(hn.encode(JSON.stringify(e))),
    r = await crypto.subtle.sign("HMAC", await bE(t), hn.encode(`${n}.${i}`));
  return `${i}.${He(r)}`;
}
s(si, "sign");
async function ui(e, t, n) {
  if (!e || e.length > 4096) return null;
  let [i, r, o] = e.split(".");
  if (!i || !r || o !== void 0) return null;
  try {
    return (await crypto.subtle.verify(
      "HMAC",
      await bE(t),
      Xt(r),
      hn.encode(`${n}.${i}`),
    ))
      ? JSON.parse(new TextDecoder().decode(Xt(i)))
      : null;
  } catch {
    return null;
  }
}
s(ui, "unsign");
async function wE(e) {
  let t = await crypto.subtle.digest("SHA-256", hn.encode(`graph-token:${e}`));
  return crypto.subtle.importKey("raw", t, "AES-GCM", !1, [
    "encrypt",
    "decrypt",
  ]);
}
s(wE, "aesKey");
async function Yk(e, t) {
  let n = crypto.getRandomValues(new Uint8Array(12)),
    i = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: n },
      await wE(t),
      hn.encode(e),
    );
  return `${He(n)}.${He(i)}`;
}
s(Yk, "encrypt");
async function kE(e, t) {
  if (!e) return null;
  let [n, i] = e.split(".");
  try {
    let r = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: Xt(n) },
      await wE(t),
      Xt(i),
    );
    return new TextDecoder().decode(r);
  } catch {
    return null;
  }
}
s(kE, "decrypt");
var D6 = y.object({
  name: y.string().max(200),
  email: y.string().max(320),
  oid: y.string().min(1).max(64),
  tid: y.string().max(64).optional(),
  exp: y.number(),
});
async function SE(e, t) {
  if (!Ja(t)) return null;
  let n = D6.safeParse(await ui(ci(e, Jk), t.SESSION_SECRET, "session"));
  return n.success && n.data.exp > Date.now() / 1e3 ? n.data : null;
}
s(SE, "currentUser");
async function M6(e, t, n) {
  let [i, r, o] = e.split(".");
  if (!i || !r || !o) throw new Error("Malformed id_token");
  let a = JSON.parse(new TextDecoder().decode(Xt(i)));
  if (a.alg !== "RS256") throw new Error("Unexpected id_token algorithm");
  let c = await fetch(
      `https://login.microsoftonline.com/${t.ENTRA_TENANT_ID}/discovery/v2.0/keys`,
    ),
    { keys: u } = await c.json(),
    l = u.find((h) => h.kid === a.kid);
  if (!l) throw new Error("Unknown signing key");
  let d = await crypto.subtle.importKey(
    "jwk",
    { kty: l.kty, n: l.n, e: l.e, alg: "RS256", ext: !0 },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    !1,
    ["verify"],
  );
  if (
    !(await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      d,
      Xt(o),
      hn.encode(`${i}.${r}`),
    ))
  )
    throw new Error("Bad id_token signature");
  let p = JSON.parse(new TextDecoder().decode(Xt(r))),
    f = Date.now() / 1e3;
  if (p.iss !== `https://login.microsoftonline.com/${t.ENTRA_TENANT_ID}/v2.0`)
    throw new Error("Wrong issuer");
  if (p.aud !== t.ENTRA_CLIENT_ID) throw new Error("Wrong audience");
  if (p.tid?.toLowerCase() !== t.ENTRA_TENANT_ID.toLowerCase())
    throw new Error("Account is not in the allowed tenant");
  if (p.nonce !== n) throw new Error("Nonce mismatch");
  if (p.exp < f - 60 || (p.nbf && p.nbf > f + 60))
    throw new Error("id_token expired");
  return p;
}
s(M6, "verifyIdToken");
var $u = s((e, t = []) => {
    let n = new Headers({ location: e, "cache-control": "no-store" });
    return (
      t.forEach((i) => n.append("set-cookie", i)),
      new Response(null, { status: 302, headers: n })
    );
  }, "redirect"),
  xu = s(
    (e) => `https://login.microsoftonline.com/${e.ENTRA_TENANT_ID}/oauth2/v2.0`,
    "authority",
  );
async function $E(e, t, n) {
  let i = new URL(e.url);
  if (!Ja(t)) {
    return new Response("<!doctype html><title>Sign-in failed</title><h1>Sign-in failed</h1><p>Sign-in is not configured on this deployment.</p><p><a href=\"/\">Back to Policrest</a></p>", { status: 401, headers: { "content-type": "text/html; charset=utf-8" } });
  }
  let r = `${i.origin}/auth/callback`;
  if (n === "/auth/entra") n = "/auth/login";
  if (n === "/auth/login" || n === "/auth/connect-sharepoint") {
    let o = n === "/auth/connect-sharepoint",
      a = o ? Kk : C6,
      c = Gk(48),
      u = Gk(),
      l = Gk(),
      d = He(await crypto.subtle.digest("SHA-256", hn.encode(c))),
      p = await si(
        {
          verifier: c,
          state: u,
          nonce: l,
          scope: a,
          graph: o,
          exp: Date.now() / 1e3 + 600,
        },
        t.SESSION_SECRET,
        "oidc-flow",
      ),
      f = new URLSearchParams({
        client_id: t.ENTRA_CLIENT_ID,
        response_type: "code",
        redirect_uri: r,
        response_mode: "query",
        scope: a,
        state: u,
        nonce: l,
        code_challenge: d,
        code_challenge_method: "S256",
        prompt: o ? "consent" : "select_account",
      });
    return $u(`${xu(t)}/authorize?${f}`, [jt(Zk, p, 600)]);
  }
  if (n === "/auth/callback") {
    let o = jt(Zk, "", 0),
      a = s(
        (p) => $u(`/#dashboard?signin=${encodeURIComponent(p)}`, [o]),
        "fail",
      );
    a = (p) => new Response(`<!doctype html><title>Sign-in failed</title><h1>Sign-in failed</h1><p>${String(p).replace(/[&<>]/g, "")}</p><p><a href="/auth/login">Try again</a></p>`, { status: 401, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
    if (i.searchParams.get("error"))
      return a(
        i.searchParams.get("error_description")?.split(`
`)[0] ?? "Sign-in was cancelled",
      );
    let c = await ui(ci(e, Zk), t.SESSION_SECRET, "oidc-flow");
    if (
      !c ||
      c.exp < Date.now() / 1e3 ||
      c.state !== i.searchParams.get("state")
    )
      return a("Sign-in session expired, please try again");
    let u = i.searchParams.get("code");
    if (!u) return a("Missing authorization code");
    let l = await fetch(`${xu(t)}/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: t.ENTRA_CLIENT_ID,
          client_secret: t.ENTRA_CLIENT_SECRET,
          grant_type: "authorization_code",
          code: u,
          redirect_uri: r,
          code_verifier: c.verifier,
          scope: c.scope,
        }),
      }),
      d = await l.json();
    if (!l.ok || !d.id_token)
      return (
        console.error(
          "Entra token exchange failed",
          l.status,
          d.error_description?.split(`
`)[0],
        ),
        a("Microsoft sign-in failed")
      );
    try {
      let p = await M6(d.id_token, t, c.nonce),
        f = {
          name: p.name ?? p.preferred_username ?? "Signed-in user",
          email: p.preferred_username ?? p.email ?? "",
          oid: p.oid,
          tid: p.tid,
          exp: Math.floor(Date.now() / 1e3) + vE,
        },
        h = [o, jt(Jk, await si(f, t.SESSION_SECRET, "session"), vE)];
      return (
        c.graph &&
          d.refresh_token &&
          h.push(jt(ai, await Yk(d.refresh_token, t.SESSION_SECRET), Xk)),
        $u(c.graph ? "/#settings?connected=sharepoint" : "/#dashboard", h)
      );
    } catch (p) {
      return (
        console.warn(
          JSON.stringify({
            event: "auth.rejected",
            reason: p.message,
            ip: e.headers.get("cf-connecting-ip"),
          }),
        ),
        a(
          p.message.includes("tenant")
            ? "Your account isn't allowed for this demo"
            : "Microsoft sign-in failed",
        )
      );
    }
  }
  if (n === "/auth/logout") {
    let o = new URLSearchParams({ post_logout_redirect_uri: `${i.origin}/` });
    return $u(`${xu(t)}/logout?${o}`, [jt(Jk, "", 0), jt(ai, "", 0)]);
  }
  return new Response("Not found", { status: 404 });
}
s($E, "handleAuth");

export { $E, $u, C6, D6, Gk, He, Ja, Jk, Kk, M6, O6, SE, Xk, Xt, Yk, Zk, ai, bE, ci, hn, jt, kE, si, ui, vE, wE, xu };
