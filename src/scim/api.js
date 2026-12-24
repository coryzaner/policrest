/** SCIM 2.0 user provisioning. */
import { y } from "../runtime/shared.js";
import { He } from "../auth/entra.js";
import { s } from "../runtime/shared.js";
import { ge } from "../workspace/api.js";

var i2 = "urn:ietf:params:scim:schemas:core:2.0:User",
  OE = "urn:ietf:params:scim:api:messages:2.0:ListResponse",
  o2 = "urn:ietf:params:scim:api:messages:2.0:Error";
var rS = { oid: "scim", name: "SCIM (Entra ID)" },
  gn = s(
    (e, t = 200) =>
      new Response(e === null ? null : JSON.stringify(e), {
        status: t,
        headers: {
          "content-type": "application/scim+json",
          "cache-control": "no-store",
        },
      }),
    "scim",
  ),
  Je = s(
    (e, t, n) =>
      gn(
        {
          schemas: [o2],
          status: String(e),
          detail: t,
          ...(n ? { scimType: n } : {}),
        },
        e,
      ),
    "scimError",
  );
async function jE(e) {
  return He(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e)));
}
s(jE, "hashToken");
var a2 = s(
    () => `pcs_${He(crypto.getRandomValues(new Uint8Array(32)))}`,
    "newToken",
  ),
  yf = s(
    (e, t) => ({
      schemas: [i2],
      id: e.oid,
      externalId: e.external_id ?? void 0,
      userName: e.email,
      name: { formatted: e.name },
      displayName: e.name,
      emails: [{ value: e.email, type: "work", primary: !0 }],
      active: Number(e.active) !== 0,
      meta: {
        resourceType: "User",
        location: `${t}/Users/${encodeURIComponent(e.oid)}`,
      },
    }),
    "toUser",
  ),
  nS = y.string().trim().toLowerCase().max(320).email(),
  DE = y.object({
    userName: y.string().trim().min(3).max(320),
    externalId: y.string().max(200).optional(),
    displayName: y.string().max(200).optional(),
    name: y
      .object({
        givenName: y.string().max(100).optional(),
        familyName: y.string().max(100).optional(),
        formatted: y.string().max(200).optional(),
      })
      .partial()
      .optional(),
    emails: y
      .array(
        y.object({
          value: y.string().max(320),
          primary: y.union([y.boolean(), y.string()]).optional(),
          type: y.string().max(40).optional(),
        }),
      )
      .max(10)
      .optional(),
    active: y.union([y.boolean(), y.string()]).optional(),
  }),
  s2 = y.object({
    Operations: y
      .array(
        y.object({
          op: y.string().max(20),
          path: y.string().max(200).optional(),
          value: y.unknown().optional(),
        }),
      )
      .min(1)
      .max(50),
  }),
  vf = s(
    (e) => (typeof e == "string" ? e.toLowerCase() === "true" : !!e),
    "bool",
  ),
  ME = s((e) => {
    let t = e.emails?.find((i) => vf(i.primary)) ?? e.emails?.[0],
      n = nS.safeParse(t?.value ?? e.userName);
    return n.success
      ? n.data
      : nS.safeParse(e.userName).success
        ? e.userName.toLowerCase()
        : null;
  }, "pickEmail"),
  UE = s(
    (e, t) =>
      (
        e.displayName ||
        e.name?.formatted ||
        [e.name?.givenName, e.name?.familyName].filter(Boolean).join(" ") ||
        t
      ).slice(0, 200),
    "displayName",
  );
function c2(e) {
  if (!e) return null;
  let t = /^\s*(userName|externalId)\s+eq\s+"((?:[^"\\]|\\.)*)"\s*$/i.exec(e);
  return t
    ? { attr: t[1].toLowerCase(), value: t[2].replace(/\\(.)/g, "$1") }
    : void 0;
}
s(c2, "parseFilter");
async function u2(e, t) {
  return (
    (
      await e
        .prepare(
          "SELECT COUNT(*) AS n FROM members WHERE workspace_id = ? AND role = 'admin' AND active = 1",
        )
        .bind(t)
        .first()
    )?.n ?? 0
  );
}
s(u2, "activeAdmins");
async function LE(e, t, n) {
  if (!t.DB) return Je(501, "SCIM is not configured");
  let i = t.DB,
    r = (e.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!r || r.length > 200) return Je(401, "Bearer token required");
  let o = await i
    .prepare("SELECT workspace_id FROM scim_tokens WHERE token_hash = ?")
    .bind(await jE(r))
    .first();
  if (!o)
    return (
      console.warn(
        JSON.stringify({
          event: "scim.denied",
          ip: e.headers.get("cf-connecting-ip"),
        }),
      ),
      Je(401, "Invalid token")
    );
  let a = o.workspace_id,
    c = `${new URL(e.url).origin}/scim/v2`,
    u = n.replace(/^\/scim\/v2/, "") || "/",
    l = e.method === "GET" || e.method === "DELETE" ? "" : await e.text();
  if (l.length > 64e3) return Je(413, "Request too large");
  let d = s(() => {
    try {
      return JSON.parse(l);
    } catch {
      return null;
    }
  }, "body");
  if (u === "/ServiceProviderConfig")
    return gn({
      schemas: ["urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig"],
      patch: { supported: !0 },
      bulk: { supported: !1, maxOperations: 0, maxPayloadSize: 0 },
      filter: { supported: !0, maxResults: 200 },
      changePassword: { supported: !1 },
      sort: { supported: !1 },
      etag: { supported: !1 },
      authenticationSchemes: [
        {
          type: "oauthbearertoken",
          name: "Bearer token",
          description: "Workspace SCIM token from Policrest Settings",
        },
      ],
    });
  if (u.startsWith("/Groups"))
    return e.method === "GET"
      ? gn({
          schemas: [OE],
          totalResults: 0,
          startIndex: 1,
          itemsPerPage: 0,
          Resources: [],
        })
      : Je(
          403,
          "Group provisioning isn't supported. Turn off group sync in Entra; roles are managed in Policrest.",
        );
  if (u === "/Users" && e.method === "GET") {
    let w = new URL(e.url),
      k = c2(w.searchParams.get("filter"));
    if (k === void 0) return Je(400, "Unsupported filter", "invalidFilter");
    let A = Math.max(1, Number(w.searchParams.get("startIndex")) || 1),
      $ = Math.min(
        200,
        Math.max(0, Number(w.searchParams.get("count") ?? 100)),
      ),
      P = k
        ? k.attr === "username"
          ? " AND lower(email) = lower(?)"
          : " AND external_id = ?"
        : "",
      E = k ? [a, k.value] : [a],
      z =
        (
          await i
            .prepare(
              `SELECT COUNT(*) AS n FROM members WHERE workspace_id = ?${P}`,
            )
            .bind(...E)
            .first()
        )?.n ?? 0,
      j = await i
        .prepare(
          `SELECT oid, email, name, role, active, external_id, source FROM members WHERE workspace_id = ?${P} ORDER BY email LIMIT ? OFFSET ?`,
        )
        .bind(...E, $, A - 1)
        .all();
    return gn({
      schemas: [OE],
      totalResults: z,
      startIndex: A,
      itemsPerPage: j.results.length,
      Resources: j.results.map((F) => yf(F, c)),
    });
  }
  if (u === "/Users" && e.method === "POST") {
    let w = DE.safeParse(d());
    if (!w.success) return Je(400, "Invalid user", "invalidValue");
    let k = w.data,
      A = ME(k);
    if (!A)
      return Je(
        400,
        "userName or a primary email must be an email address",
        "invalidValue",
      );
    if (
      await i
        .prepare(
          "SELECT oid FROM members WHERE workspace_id = ? AND lower(email) = lower(?)",
        )
        .bind(a, A)
        .first()
    )
      return Je(409, "A user with this userName already exists", "uniqueness");
    let P = {
      oid: `scim:${crypto.randomUUID()}`,
      email: A,
      name: UE(k, A),
      role: "employee",
      active: k.active === void 0 || vf(k.active) ? 1 : 0,
      external_id: k.externalId ?? null,
      source: "scim",
    };
    return (
      await i.batch([
        i
          .prepare(
            "INSERT INTO members (workspace_id, oid, email, name, role, active, source, external_id) VALUES (?, ?, ?, ?, 'employee', ?, 'scim', ?)",
          )
          .bind(a, P.oid, P.email, P.name, P.active, P.external_id),
        ge(i, a, rS, "scim.created", `${P.email} provisioned as employee`),
      ]),
      gn(yf(P, c), 201)
    );
  }
  let p = /^\/Users\/([^/]{1,120})$/.exec(u);
  if (!p) return Je(404, "Not found");
  let f = decodeURIComponent(p[1]),
    h = await i
      .prepare(
        "SELECT oid, email, name, role, active, external_id, source FROM members WHERE workspace_id = ? AND oid = ?",
      )
      .bind(a, f)
      .first();
  if (!h) return Je(404, "User not found");
  if (e.method === "GET") return gn(yf(h, c));
  let _ = s(
    async (w) =>
      !w && Number(h.active) && h.role === "admin" && (await u2(i, a)) <= 1
        ? Je(
            409,
            "Refusing to deactivate the last active admin. Assign another admin in Policrest first.",
            "mutability",
          )
        : null,
    "setActive",
  );
  if (e.method === "DELETE") {
    let w = await _(0);
    return (
      w ||
      (await i.batch([
        i
          .prepare(
            "UPDATE members SET active = 0 WHERE workspace_id = ? AND oid = ?",
          )
          .bind(a, f),
        ge(i, a, rS, "scim.deactivated", `${h.email} deprovisioned`),
      ]),
      gn(null, 204))
    );
  }
  if (e.method === "PATCH" || e.method === "PUT") {
    let w = { ...h };
    if (e.method === "PUT") {
      let A = DE.safeParse(d());
      if (!A.success) return Je(400, "Invalid user", "invalidValue");
      let $ = ME(A.data);
      ($ && (w.email = $),
        (w.name = UE(A.data, w.name)),
        A.data.active !== void 0 && (w.active = vf(A.data.active) ? 1 : 0),
        A.data.externalId !== void 0 && (w.external_id = A.data.externalId));
    } else {
      let A = s2.safeParse(d());
      if (!A.success) return Je(400, "Invalid patch", "invalidSyntax");
      for (let $ of A.data.Operations) {
        let P = $.op.toLowerCase();
        if (P !== "replace" && P !== "add") continue;
        let E = s((z, j) => {
          let F = z.toLowerCase();
          if (F === "active") w.active = vf(j) ? 1 : 0;
          else if (F === "displayname" || F === "name.formatted")
            w.name = String(j).slice(0, 200);
          else if (F === "username" || F.startsWith("emails")) {
            let K = nS.safeParse(String(j));
            K.success && (w.email = K.data);
          } else
            F === "externalid" && (w.external_id = String(j).slice(0, 200));
        }, "apply");
        if ($.path) E($.path, $.value);
        else if ($.value && typeof $.value == "object")
          for (let [z, j] of Object.entries($.value)) E(z, j);
      }
    }
    if (w.active !== h.active) {
      let A = await _(w.active);
      if (A) return A;
    }
    if (
      w.email !== h.email &&
      (await i
        .prepare(
          "SELECT oid FROM members WHERE workspace_id = ? AND lower(email) = lower(?) AND oid <> ?",
        )
        .bind(a, w.email, f)
        .first())
    )
      return Je(409, "Another user has this userName", "uniqueness");
    let k = [
      w.active !== h.active ? (w.active ? "reactivated" : "deactivated") : "",
      w.email !== h.email ? `email ${w.email}` : "",
      w.name !== h.name ? `name ${w.name}` : "",
    ].filter(Boolean);
    return (
      await i.batch([
        i
          .prepare(
            "UPDATE members SET email = ?, name = ?, active = ?, external_id = ? WHERE workspace_id = ? AND oid = ?",
          )
          .bind(w.email, w.name, w.active, w.external_id, a, f),
        ...(k.length
          ? [
              ge(
                i,
                a,
                rS,
                w.active !== h.active && !w.active
                  ? "scim.deactivated"
                  : "scim.updated",
                `${h.email}: ${k.join(", ")}`,
              ),
            ]
          : []),
      ]),
      gn(yf(w, c))
    );
  }
  return Je(405, "Method not allowed");
}
s(LE, "handleScim");
async function FE(e, t, n, i, r, o) {
  let a = s(
    (u, l = 200) =>
      new Response(JSON.stringify(u), {
        status: l,
        headers: {
          "content-type": "application/json",
          "cache-control": "no-store",
        },
      }),
    "json",
  );
  if (i.role !== "admin")
    return a({ error: "Only admins can manage SCIM" }, 403);
  let c = `${o}/scim/v2`;
  if (e.method === "GET") {
    let u = await t
      .prepare(
        "SELECT created_by, created_at FROM scim_tokens WHERE workspace_id = ?",
      )
      .bind(n.id)
      .first();
    return a({
      endpoint: c,
      configured: !!u,
      createdBy: u?.created_by ?? null,
      createdAt: u?.created_at ?? null,
    });
  }
  if (e.method === "POST") {
    let u = a2();
    return (
      await t.batch([
        t
          .prepare(
            "INSERT INTO scim_tokens (workspace_id, token_hash, created_by) VALUES (?, ?, ?) ON CONFLICT (workspace_id) DO UPDATE SET token_hash = excluded.token_hash, created_by = excluded.created_by, created_at = datetime('now')",
          )
          .bind(n.id, await jE(u), r.email),
        ge(
          t,
          n.id,
          r,
          "scim.token",
          "generated a new SCIM token (previous token revoked)",
        ),
      ]),
      a({ endpoint: c, token: u })
    );
  }
  return e.method === "DELETE"
    ? (await t.batch([
        t.prepare("DELETE FROM scim_tokens WHERE workspace_id = ?").bind(n.id),
        ge(t, n.id, r, "scim.token", "revoked the SCIM token"),
      ]),
      a({ ok: !0 }))
    : a({ error: "Method not allowed" }, 405);
}
s(FE, "handleScimAdmin");

export { DE, FE, Je, LE, ME, OE, UE, a2, c2, gn, i2, jE, nS, o2, rS, s2, u2, vf, yf };
