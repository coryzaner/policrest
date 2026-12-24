/** Public and admin Trust Center APIs. */
import { y } from "../runtime/shared.js";
import { s } from "../runtime/shared.js";
import { ge } from "../workspace/api.js";

var Ae = s(
    (e, t = 200, n = {}) =>
      new Response(JSON.stringify(e), {
        status: t,
        headers: {
          "content-type": "application/json",
          "cache-control": "no-store",
          ...n,
        },
      }),
    "json",
  ),
  TE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/,
  V6 = new Set([
    "northwind-demo",
    "demo",
    "admin",
    "api",
    "www",
    "trust",
    "policrest",
  ]),
  Z6 = s((e) => TE.test(e) && !V6.has(e) && !e.includes("--"), "validSlug"),
  Pe = s((e) => y.string().max(e), "str"),
  G6 = y
    .string()
    .max(500)
    .refine((e) => {
      try {
        return new URL(e).protocol === "https:";
      } catch {
        return !1;
      }
    }, "https URL required"),
  J6 = y
    .object({
      id: Pe(40),
      title: Pe(140),
      description: Pe(300).default(""),
      access: y.enum(["request", "link"]),
      url: G6.optional(),
    })
    .refine((e) => e.access !== "link" || !!e.url, "link documents need a URL"),
  K6 = y.object({
    v: y.literal(1),
    org: y.object({ name: Pe(120) }),
    headline: Pe(160),
    intro: Pe(900).default(""),
    contact: Pe(200).default(""),
    updated: Pe(30),
    frameworks: y
      .array(
        y.object({
          id: Pe(20),
          name: Pe(60),
          full: Pe(120).default(""),
          status: y.enum(["Certified", "Attested", "In progress", "Aligned"]),
          readiness: y.number().int().min(0).max(100).optional(),
        }),
      )
      .max(20),
    domains: y
      .array(
        y.object({
          name: Pe(60),
          controls: y
            .array(
              y.object({ title: Pe(160), monitored: y.boolean().default(!1) }),
            )
            .max(60),
        }),
      )
      .max(30),
    monitoring: y
      .object({
        sources: y.array(Pe(80)).max(20),
        passing: y.number().int().min(0),
        total: y.number().int().min(0),
        checkedAt: Pe(30).default(""),
      })
      .nullable()
      .default(null),
    policies: y
      .array(y.object({ title: Pe(140), reviewed: Pe(30).default("") }))
      .max(60),
    documents: y.array(J6).max(30),
    subprocessors: y
      .array(
        y.object({
          name: Pe(120),
          purpose: Pe(200).default(""),
          location: Pe(80).default(""),
        }),
      )
      .max(100),
  }),
  X6 = y.object({
    documentId: Pe(40).min(1),
    name: y.string().trim().min(2).max(120),
    email: y.string().trim().max(200).email(),
    company: y.string().trim().min(2).max(160),
    reason: y.string().trim().max(1e3).default(""),
    nda: y.literal(!0),
    website: y.string().max(0).optional(),
  });
async function Y6(e, t) {
  let n = await e
    .prepare(
      "SELECT p.workspace_id AS ws, s.data AS data FROM trust_pages p JOIN workspace_state s ON s.workspace_id = p.workspace_id WHERE p.slug = ? AND p.enabled = 1",
    )
    .bind(t)
    .first();
  if (!n) return null;
  let i = JSON.parse(n.data).trust;
  if (!i?.enabled || !i.published) return null;
  let r = K6.safeParse(i.published);
  return r.success ? { ws: n.ws, snapshot: r.data } : null;
}
s(Y6, "publishedFor");
async function EE(e, t, n) {
  if (!t.DB) return Ae({ error: "Not available" }, 404);
  let [, , , i, r] = n.split("/");
  if (!i || !TE.test(i)) return Ae({ error: "Not found" }, 404);
  let o = await Y6(t.DB, i);
  if (!o) return Ae({ error: "This Trust Center isn't published." }, 404);
  if (!r && e.method === "GET") {
    const snapshot = { ...o.snapshot };
    if (snapshot.monitoring) {
      const { total, ...rest } = snapshot.monitoring;
      void total;
      snapshot.monitoring = rest;
    }
    return Ae({ snapshot }, 200, {
      "cache-control": "public, max-age=60",
    });
  }
  if (r === "request" && e.method === "POST") {
    if (t.AI_LIMITER) {
      let { success: d } = await t.AI_LIMITER.limit({
        key: `trust:${e.headers.get("cf-connecting-ip") ?? "unknown"}`,
      });
      if (!d)
        return Ae({ error: "Too many requests. Try again in a minute." }, 429);
    }
    let a = await e.text();
    if (a.length > 8e3) return Ae({ error: "Request too large" }, 413);
    let c;
    try {
      c = X6.parse(JSON.parse(a));
    } catch {
      return Ae(
        { error: "Please complete every field and accept the NDA terms." },
        400,
      );
    }
    let u = o.snapshot.documents.find(
      (d) => d.id === c.documentId && d.access === "request",
    );
    return u
      ? ((
          await t.DB.prepare(
            "SELECT COUNT(*) AS n FROM trust_requests WHERE workspace_id = ? AND status = 'pending'",
          )
            .bind(o.ws)
            .first()
        )?.n ?? 0) >= 500
        ? Ae(
            { error: "This company isn't accepting new requests right now." },
            429,
          )
        : (await t.DB.prepare(
            "INSERT INTO trust_requests (id, workspace_id, document_id, document_title, name, email, company, reason, nda) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)",
          )
            .bind(
              crypto.randomUUID(),
              o.ws,
              u.id,
              u.title,
              c.name,
              c.email.toLowerCase(),
              c.company,
              c.reason,
            )
            .run(),
          Ae({ ok: !0 }))
      : Ae({ error: "That document isn't available on request." }, 404);
  }
  return Ae({ error: "Not found" }, 404);
}
s(EE, "handleTrustPublic");
var Q6 = y.object({ slug: y.string().max(40), enabled: y.boolean() }),
  e2 = y.object({ status: y.enum(["approved", "denied"]) });
async function PE(e, t, n, i, r, o) {
  if (o === "/api/workspace/trust" && e.method === "GET") {
    let c = await t
        .prepare("SELECT slug, enabled FROM trust_pages WHERE workspace_id = ?")
        .bind(n.id)
        .first(),
      u =
        i.role !== "admin" && i.role !== "editor"
          ? { results: [] }
          : await t
              .prepare(
                "SELECT id, document_id, document_title, name, email, company, reason, status, created_at, decided_by, decided_at FROM trust_requests WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 200",
              )
              .bind(n.id)
              .all();
    return Ae({
      page: c ? { slug: c.slug, enabled: !!c.enabled } : null,
      requests: u.results,
    });
  }
  if (o === "/api/workspace/trust" && e.method === "PUT") {
    if (i.role !== "admin")
      return Ae({ error: "Only admins can publish the Trust Center" }, 403);
    let c;
    try {
      c = Q6.parse(await e.json());
    } catch {
      return Ae({ error: "Invalid request" }, 400);
    }
    let u = c.slug.toLowerCase();
    if (!Z6(u))
      return Ae(
        {
          error: "Use 3\u201340 lowercase letters, numbers and single hyphens.",
        },
        400,
      );
    let l = await t
      .prepare("SELECT workspace_id FROM trust_pages WHERE slug = ?")
      .bind(u)
      .first();
    return l && l.workspace_id !== n.id
      ? Ae({ error: "That address is taken. Try another." }, 409)
      : (await t.batch([
          t
            .prepare(
              "DELETE FROM trust_pages WHERE workspace_id = ? AND slug <> ?",
            )
            .bind(n.id, u),
          t
            .prepare(
              "INSERT INTO trust_pages (slug, workspace_id, enabled) VALUES (?, ?, ?) ON CONFLICT(slug) DO UPDATE SET enabled = excluded.enabled, updated_at = datetime('now')",
            )
            .bind(u, n.id, c.enabled ? 1 : 0),
          ge(
            t,
            n.id,
            r,
            "trust.page",
            `${c.enabled ? "published" : "unpublished"} /trust/${u}`,
          ),
        ]),
        Ae({ ok: !0, slug: u, enabled: c.enabled }));
  }
  let a = /^\/api\/workspace\/trust\/requests\/([0-9a-f-]{36})$/.exec(o);
  if (a && e.method === "POST") {
    if (i.role !== "admin" && i.role !== "editor")
      return Ae({ error: "Your role is read-only" }, 403);
    let c;
    try {
      c = e2.parse(await e.json());
    } catch {
      return Ae({ error: "Invalid request" }, 400);
    }
    let u = await t
      .prepare(
        "SELECT email, document_title FROM trust_requests WHERE id = ? AND workspace_id = ?",
      )
      .bind(a[1], n.id)
      .first();
    return u
      ? (await t.batch([
          t
            .prepare(
              "UPDATE trust_requests SET status = ?, decided_by = ?, decided_at = datetime('now') WHERE id = ? AND workspace_id = ?",
            )
            .bind(c.status, r.name, a[1], n.id),
          ge(
            t,
            n.id,
            r,
            "trust.request",
            `${c.status} ${u.document_title} for ${u.email}`,
          ),
        ]),
        Ae({ ok: !0 }))
      : Ae({ error: "Request not found" }, 404);
  }
  return Ae({ error: "Not found" }, 404);
}
s(PE, "handleTrustAdmin");

export { Ae, EE, G6, J6, K6, PE, Pe, Q6, TE, V6, X6, Y6, Z6, e2 };
