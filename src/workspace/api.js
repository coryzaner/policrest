/** Shared workspace persistence and membership. */
import { y } from "../runtime/shared.js";
import { aP } from "../assessments/api.js";
import { CE } from "../portal/training.js";
import { s } from "../runtime/shared.js";
import { FE } from "../scim/api.js";
import { PE } from "../trust/api.js";

var eU = s((e) => e === "admin" || e === "editor", "canWriteRole"),
  kS = {
    controls: ["controls", "evidence", "baseline", "exceptions", "assessment"],
    risks: ["risks"],
    vendors: ["vendors", "cloud"],
    policies: ["policies"],
    audits: ["audits"],
    trust: ["trust", "trustRequests", "questionnaires"],
  },
  tU = new Set([
    "activity",
    "history",
    "dismissedSuggestions",
    "onboardingHidden",
    "tasks",
  ]);
function rU(e) {
  let t = e
    .split(",")
    .map((n) => n.trim())
    .filter((n) => n in kS);
  return t.length ? new Set([...tU, ...t.flatMap((n) => kS[n])]) : null;
}
s(rU, "writableKeys");
var uP = 15e5,
  nU = 50,
  fe = s(
    (e, t = 200) =>
      new Response(JSON.stringify(e), {
        status: t,
        headers: {
          "content-type": "application/json",
          "cache-control": "no-store",
        },
      }),
    "json",
  ),
  iU = y.object({
    baseVersion: y.number().int().min(0),
    data: y.record(y.string(), y.unknown()),
    changes: y.array(y.string().max(300)).max(50).default([]),
  }),
  oU = y.object({
    oid: y.string().min(1).max(64),
    role: y.enum(["admin", "editor", "auditor", "employee"]),
    permissions: y
      .array(y.enum(Object.keys(kS)))
      .max(10)
      .optional(),
  }),
  aU = y.object({ version: y.number().int().min(1) });
async function Iu(e, t, n) {
  let i = (n.tid ?? t.ENTRA_TENANT_ID ?? "").toLowerCase();
  if (!i) return null;
  let r = (t.BOOTSTRAP_ADMINS ?? "")
      .split(",")
      .map((c) => c.trim().toLowerCase())
      .filter(Boolean)
      .includes(n.email.toLowerCase()),
    o = await e
      .prepare("SELECT id, name FROM workspaces WHERE tenant_id = ?")
      .bind(i)
      .first();
  if (!o) {
    if (!r) return null;
    ((o = {
      id: crypto.randomUUID(),
      name: n.email.split("@")[1] ?? "Workspace",
    }),
      await e
        .prepare(
          "INSERT INTO workspaces (id, tenant_id, name) VALUES (?, ?, ?)",
        )
        .bind(o.id, i, o.name)
        .run());
  }
  let a = await e
    .prepare(
      "SELECT oid, email, name, role, permissions, active FROM members WHERE workspace_id = ? AND oid = ?",
    )
    .bind(o.id, n.oid)
    .first();
  if (!a && n.email) {
    let c = await e
      .prepare(
        "SELECT oid FROM members WHERE workspace_id = ? AND lower(email) = lower(?) AND oid LIKE 'scim:%'",
      )
      .bind(o.id, n.email)
      .first();
    c &&
      (await e
        .prepare(
          "UPDATE members SET oid = ? WHERE workspace_id = ? AND oid = ?",
        )
        .bind(n.oid, o.id, c.oid)
        .run(),
      (a = await e
        .prepare(
          "SELECT oid, email, name, role, permissions, active FROM members WHERE workspace_id = ? AND oid = ?",
        )
        .bind(o.id, n.oid)
        .first()));
  }
  return a && Number(a.active) === 0
    ? (console.warn(
        JSON.stringify({ event: "access.deprovisioned", user: n.oid }),
      ),
      null)
    : (a
        ? await e
            .prepare(
              "UPDATE members SET last_seen = datetime('now'), name = ?, email = ? WHERE workspace_id = ? AND oid = ?",
            )
            .bind(n.name, n.email, o.id, n.oid)
            .run()
        : ((a = {
            oid: n.oid,
            email: n.email,
            name: n.name,
            role: r ? "admin" : "employee",
            permissions: "",
            active: 1,
          }),
          await e.batch([
            e
              .prepare(
                "INSERT INTO members (workspace_id, oid, email, name, role) VALUES (?, ?, ?, ?, ?)",
              )
              .bind(o.id, a.oid, a.email, a.name, a.role),
            ge(e, o.id, n, "member.joined", `${n.email} joined as ${a.role}`),
          ])),
      { ws: o, member: a });
}
s(Iu, "resolve");
var ge = s(
  (e, t, n, i, r = "") =>
    e
      .prepare(
        "INSERT INTO audit_log (workspace_id, actor_oid, actor_name, action, detail) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(t, n.oid, n.name, i, r.slice(0, 500)),
  "audit",
);
function sU(e, t) {
  if (!e) return "initial version";
  let n = [];
  for (let i of Object.keys(t)) {
    if (i === "activity") continue;
    let r = e?.[i] ?? null,
      o = t[i];
    if (JSON.stringify(r) !== JSON.stringify(o))
      if (Array.isArray(r) && Array.isArray(o)) {
        let a = s(
            (f) =>
              new Map(f.map((h, _) => [String(h?.id ?? _), JSON.stringify(h)])),
            "ids",
          ),
          c = a(r),
          u = a(o),
          l = [...u.keys()].filter((f) => !c.has(f)).length,
          d = [...c.keys()].filter((f) => !u.has(f)).length,
          p = [...u.keys()].filter(
            (f) => c.has(f) && c.get(f) !== u.get(f),
          ).length;
        n.push(
          `${i}: ${[l && `${l} added`, p && `${p} changed`, d && `${d} removed`].filter(Boolean).join(", ") || "reordered"}`,
        );
      } else n.push(`${i}: updated`);
  }
  return n.join("; ");
}
s(sU, "summarize");
async function lP(e, t, n, i) {
  if (!t.DB) return fe({ error: "Shared workspaces are not configured" }, 501);
  if (!i)
    return fe(
      { error: "Sign in with Microsoft to use the shared workspace" },
      401,
    );
  let r = t.DB,
    o = await Iu(r, t, i);
  if (!o)
    return fe(
      {
        error:
          "No shared workspace for your organization yet. An administrator must sign in first.",
      },
      404,
    );
  let { ws: a, member: c } = o,
    u = eU(c.role);
  if (c.role === "employee")
    return n === "/api/workspace" && e.method === "GET"
      ? fe({
          workspace: { id: a.id, name: a.name },
          role: "employee",
          data: null,
          version: 0,
        })
      : (console.warn(
          JSON.stringify({
            event: "access.denied",
            path: n,
            role: c.role,
            user: i.oid,
          }),
        ),
        fe({ error: "Your account has employee portal access only" }, 403));
  if (n === "/api/workspace" && e.method === "GET") {
    let l = await r
      .prepare(
        "SELECT version, data, updated_at, updated_by FROM workspace_state WHERE workspace_id = ?",
      )
      .bind(a.id)
      .first();
    return fe({
      workspace: { id: a.id, name: a.name },
      role: c.role,
      version: l?.version ?? 0,
      updatedAt: l?.updated_at ?? null,
      updatedBy: l?.updated_by ?? null,
      data: l ? JSON.parse(l.data) : null,
    });
  }
  if (n === "/api/workspace" && e.method === "PUT") {
    if (!u)
      return (
        console.warn(
          JSON.stringify({
            event: "access.denied",
            path: n,
            role: c.role,
            user: i.oid,
          }),
        ),
        fe(
          {
            error:
              "Your role is read-only (auditor). Ask an admin for editor access.",
          },
          403,
        )
      );
    let l = await e.text();
    if (l.length > uP + 2e4) return fe({ error: "Workspace too large" }, 413);
    let d;
    try {
      d = iU.parse(JSON.parse(l));
    } catch {
      return fe({ error: "Invalid request" }, 400);
    }
    let p = await r
        .prepare(
          "SELECT version, data FROM workspace_state WHERE workspace_id = ?",
        )
        .bind(a.id)
        .first(),
      f = p?.version ?? 0;
    if (c.role !== "admin") {
      let E = (p ? JSON.parse(p.data) : {}).trust ?? {},
        z = d.data.trust && typeof d.data.trust == "object" ? d.data.trust : E;
      (Object.keys(z).length || E.published) &&
        (d.data.trust = {
          ...z,
          published: E.published ?? null,
          publishedAt: E.publishedAt ?? null,
          enabled: E.enabled ?? !1,
        });
    }
    let h = c.role === "editor" ? rU(c.permissions ?? "") : null;
    if (h && p) {
      let E = JSON.parse(p.data),
        j = [...new Set([...Object.keys(E), ...Object.keys(d.data)])]
          .filter(
            (F) =>
              JSON.stringify(E[F] ?? null) !==
              JSON.stringify(d.data[F] ?? null),
          )
          .filter((F) => !h.has(F));
      if (j.length)
        return (
          console.warn(
            JSON.stringify({
              event: "access.denied",
              path: n,
              role: c.role,
              user: i.oid,
              keys: j,
            }),
          ),
          fe(
            {
              error: `Your role can't change ${j.join(", ")}. Ask an admin for access.`,
              revert: !0,
            },
            403,
          )
        );
    }
    let _ = JSON.stringify(d.data);
    if (_.length > uP) return fe({ error: "Workspace too large" }, 413);
    if (d.baseVersion !== f)
      return fe(
        {
          error: "Someone else saved changes. Reloading the latest version.",
          conflict: !0,
          version: f,
          data: p ? JSON.parse(p.data) : null,
        },
        409,
      );
    let w = f + 1,
      k = sU(p ? JSON.parse(p.data) : null, d.data) || "no changes",
      A = `${i.name} <${i.email}>`,
      $ = p
        ? r
            .prepare(
              "UPDATE workspace_state SET version = ?, data = ?, updated_at = datetime('now'), updated_by = ? WHERE workspace_id = ? AND version = ?",
            )
            .bind(w, _, A, a.id, f)
        : r
            .prepare(
              "INSERT INTO workspace_state (workspace_id, version, data, updated_by) VALUES (?, ?, ?, ?)",
            )
            .bind(a.id, w, _, A),
      P = 0;
    try {
      const saved = await r.batch([
        $,
        r
          .prepare(
            "INSERT INTO versions (workspace_id, version, data, created_by, summary) VALUES (?, ?, ?, ?, ?)",
          )
          .bind(a.id, w, _, A, k),
        r
          .prepare(
            "DELETE FROM versions WHERE workspace_id = ? AND version <= ?",
          )
          .bind(a.id, w - nU),
        ge(r, a.id, i, "workspace.saved", k),
        ...d.changes.slice(0, 20).map((E) => ge(r, a.id, i, "activity", E)),
      ]);
      P = saved[0].meta.changes;
    } catch {
      P = 0;
    }
    return P
      ? fe({ version: w, summary: k })
      : fe(
          {
            error: "Someone else saved changes. Reloading the latest version.",
            conflict: !0,
          },
          409,
        );
  }
  if (n === "/api/workspace/trust" || n.startsWith("/api/workspace/trust/"))
    return PE(e, r, a, c, i, n);
  if (n === "/api/workspace/portal" && e.method === "GET")
    return fe(await CE(r, a.id));
  if (n === "/api/workspace/scim")
    return FE(e, r, a, c, i, new URL(e.url).origin);
  if (
    n === "/api/workspace/assessments" ||
    n.startsWith("/api/workspace/assessments/")
  )
    return aP(e, t, r, a, c, i, n);
  if (n === "/api/workspace/audit" && e.method === "GET") {
    let l = Math.min(
        200,
        Math.max(1, Number(new URL(e.url).searchParams.get("limit")) || 100),
      ),
      d = await r
        .prepare(
          "SELECT id, at, actor_name, action, detail FROM audit_log WHERE workspace_id = ? ORDER BY id DESC LIMIT ?",
        )
        .bind(a.id, l)
        .all();
    return fe({ entries: d.results });
  }
  if (n === "/api/workspace/versions" && e.method === "GET") {
    let l = await r
      .prepare(
        "SELECT version, created_at, created_by, summary FROM versions WHERE workspace_id = ? ORDER BY version DESC",
      )
      .bind(a.id)
      .all();
    return fe({ versions: l.results });
  }
  if (n === "/api/workspace/restore" && e.method === "POST") {
    if (c.role !== "admin")
      return fe({ error: "Only admins can restore versions" }, 403);
    let l;
    try {
      l = aU.parse(await e.json());
    } catch {
      return fe({ error: "Invalid request" }, 400);
    }
    let d = await r
        .prepare(
          "SELECT data FROM versions WHERE workspace_id = ? AND version = ?",
        )
        .bind(a.id, l.version)
        .first(),
      p = await r
        .prepare("SELECT version FROM workspace_state WHERE workspace_id = ?")
        .bind(a.id)
        .first();
    if (!d || !p) return fe({ error: "Version not found" }, 404);
    let f = p.version + 1,
      h = `${i.name} <${i.email}>`;
    return (
      await r.batch([
        r
          .prepare(
            "UPDATE workspace_state SET version = ?, data = ?, updated_at = datetime('now'), updated_by = ? WHERE workspace_id = ?",
          )
          .bind(f, d.data, h, a.id),
        r
          .prepare(
            "INSERT INTO versions (workspace_id, version, data, created_by, summary) VALUES (?, ?, ?, ?, ?)",
          )
          .bind(a.id, f, d.data, h, `restored version ${l.version}`),
        ge(r, a.id, i, "workspace.restored", `restored version ${l.version}`),
      ]),
      fe({ version: f, data: JSON.parse(d.data) })
    );
  }
  if (n === "/api/workspace/members" && e.method === "GET") {
    if (c.role !== "admin") return fe({ members: [{ ...c }] });
    let l = await r
      .prepare(
        "SELECT oid, email, name, role, permissions, active, source, last_seen FROM members WHERE workspace_id = ? ORDER BY name",
      )
      .bind(a.id)
      .all();
    return fe({ members: l.results });
  }
  if (n === "/api/workspace/members" && e.method === "POST") {
    if (c.role !== "admin")
      return fe({ error: "Only admins can change roles" }, 403);
    let l;
    try {
      l = oU.parse(await e.json());
    } catch {
      return fe({ error: "Invalid request" }, 400);
    }
    if (
      l.oid === i.oid &&
      l.role !== "admin" &&
      ((
        await r
          .prepare(
            "SELECT COUNT(*) AS n FROM members WHERE workspace_id = ? AND role = 'admin'",
          )
          .bind(a.id)
          .first()
      )?.n ?? 0) <= 1
    )
      return fe(
        { error: "You are the only admin; promote someone else first" },
        400,
      );
    let d = await r
      .prepare("SELECT email FROM members WHERE workspace_id = ? AND oid = ?")
      .bind(a.id, l.oid)
      .first();
    if (!d) return fe({ error: "Member not found" }, 404);
    let p = l.role === "editor" ? (l.permissions ?? []).join(",") : "";
    return (
      await r.batch([
        r
          .prepare(
            "UPDATE members SET role = ?, permissions = ? WHERE workspace_id = ? AND oid = ?",
          )
          .bind(l.role, p, a.id, l.oid),
        ge(
          r,
          a.id,
          i,
          "member.role",
          `${d.email} set to ${l.role}${p ? ` (${p})` : ""}`,
        ),
      ]),
      fe({ ok: !0 })
    );
  }
  return fe({ error: "Not found" }, 404);
}
s(lP, "handleWorkspace");

export { Iu, aU, eU, fe, ge, iU, kS, lP, nU, oU, rU, sU, tU, uP };
