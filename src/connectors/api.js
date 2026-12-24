/** Connector run, schedule, and admin APIs. */
import { y } from "../runtime/shared.js";
import { si, ui } from "../auth/entra.js";
import { KE } from "./aws.js";
import { Ru, _S } from "./email.js";
import { s } from "../runtime/shared.js";
import { Iu, ge } from "../workspace/api.js";

var Fe = s(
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
  cU = { oid: "system", name: "Scheduled run" };
async function dP(e, t, n, i, r = cU) {
  let o = e.DB,
    a = Ru(n),
    c = await o
      .prepare(
        "SELECT config FROM connections WHERE workspace_id = ? AND connector = ? AND status != 'disconnected'",
      )
      .bind(t, n)
      .first();
  if (!a?.available || !a.context || !c)
    throw new Error("Connector is not connected");
  let u = new Date().toISOString(),
    l = await o
      .prepare(
        "INSERT INTO connector_runs (workspace_id, connector, started_at, trigger) VALUES (?, ?, ?, ?) RETURNING id",
      )
      .bind(t, n, u, i)
      .first(),
    d;
  try {
    let k = await o
      .prepare("SELECT tenant_id FROM workspaces WHERE id = ?")
      .bind(t)
      .first();
    d = await a.context(e, JSON.parse(c.config), {
      workspaceId: t,
      tenantId: k?.tenant_id,
    });
  } catch (k) {
    let A = k.message.slice(0, 300);
    throw (
      await o.batch([
        o
          .prepare(
            "UPDATE connections SET status = 'error', last_error = ?, last_run = ? WHERE workspace_id = ? AND connector = ?",
          )
          .bind(A, u, t, n),
        o
          .prepare(
            "UPDATE connector_runs SET finished_at = ?, errors = 1 WHERE id = ?",
          )
          .bind(new Date().toISOString(), l.id),
        ge(o, t, r, "connector.error", `${a.name}: ${A}`),
      ]),
      new Error(A)
    );
  }
  let p = await Promise.all(
      a.checks.map(async (k) => {
        try {
          return [k.id, await k.run(d)];
        } catch (A) {
          return [k.id, { status: "error", summary: A.message.slice(0, 300) }];
        }
      }),
    ),
    f = new Map(
      (
        await o
          .prepare(
            "SELECT check_id, status FROM check_results WHERE workspace_id = ? AND connector = ?",
          )
          .bind(t, n)
          .all()
      ).results.map((k) => [k.check_id, k.status]),
    ),
    h = new Date().toISOString(),
    _ = s((k) => p.filter(([, A]) => A.status === k).length, "count"),
    w = p
      .filter(([k, A]) => A.status === "fail" && f.get(k) === "pass")
      .map(([k]) => a.checks.find((A) => A.id === k).title);
  return (
    await o.batch([
      ...p.map(([k, A]) =>
        o
          .prepare(
            `INSERT INTO check_results (workspace_id, connector, check_id, status, summary, findings, evidence, run_at, previous_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (workspace_id, connector, check_id) DO UPDATE SET
      previous_status = check_results.status, status = excluded.status, summary = excluded.summary, findings = excluded.findings, evidence = excluded.evidence, run_at = excluded.run_at`,
          )
          .bind(
            t,
            n,
            k,
            A.status,
            A.summary.slice(0, 500),
            JSON.stringify(A.findings ?? []).slice(0, 2e4),
            JSON.stringify(A.evidence ?? "").slice(0, 2e4),
            h,
            f.get(k) ?? null,
          ),
      ),
      o
        .prepare(
          "UPDATE connections SET status = 'active', last_error = NULL, last_run = ? WHERE workspace_id = ? AND connector = ?",
        )
        .bind(h, t, n),
      o
        .prepare(
          "UPDATE connector_runs SET finished_at = ?, passed = ?, failed = ?, errors = ? WHERE id = ?",
        )
        .bind(h, _("pass"), _("fail"), _("error"), l.id),
      ge(
        o,
        t,
        r,
        "connector.run",
        `${a.name} (${i}): ${_("pass")} passed, ${_("fail")} failed, ${_("error")} errors${w.length ? `; newly failing: ${w.join(", ")}` : ""}`,
      ),
    ]),
    { passed: _("pass"), failed: _("fail"), errors: _("error"), flipped: w }
  );
}
s(dP, "runConnector");
async function pP(e) {
  if (!e.DB || !e.PUBLIC_URL || !e.SESSION_SECRET) return;
  let t = await e.DB.prepare(
    "SELECT workspace_id, connector FROM connections WHERE status != 'disconnected'",
  ).all();
  await Promise.all(
    t.results.map(async (n) => {
      let i = await si(
          {
            ws: n.workspace_id,
            connector: n.connector,
            exp: Date.now() / 1e3 + 120,
          },
          e.SESSION_SECRET,
          "internal-run",
        ),
        r = await fetch(
          `${e.PUBLIC_URL.replace(/\/$/, "")}/internal/run-connector`,
          { method: "POST", headers: { authorization: `Bearer ${i}` } },
        ).catch((o) => o);
      (r instanceof Error || !r.ok) &&
        console.error(
          "scheduled run failed",
          n.connector,
          r instanceof Error ? r.message : r.status,
        );
    }),
  );
}
s(pP, "runScheduled");
async function mP(e, t) {
  if (e.method !== "POST" || !t.SESSION_SECRET)
    return Fe({ error: "Forbidden" }, 403);
  let n = await ui(
    (e.headers.get("authorization") ?? "").replace(/^Bearer /, ""),
    t.SESSION_SECRET,
    "internal-run",
  );
  if (
    !n ||
    typeof n.ws != "string" ||
    typeof n.connector != "string" ||
    n.exp < Date.now() / 1e3
  )
    return (
      console.warn(
        JSON.stringify({
          event: "internal-run.denied",
          ip: e.headers.get("cf-connecting-ip"),
        }),
      ),
      Fe({ error: "Forbidden" }, 403)
    );
  try {
    return Fe({ ok: !0, ...(await dP(t, n.ws, n.connector, "schedule")) });
  } catch (i) {
    return Fe({ error: i.message }, 502);
  }
}
s(mP, "handleInternalRun");
var uU = y.object({
  config: y.record(y.string(), y.string().max(2e3)).default({}),
});
async function fP(e, t, n, i) {
  if (!t.DB)
    return Fe({ error: "Connectors need the shared workspace database" }, 501);
  let r = _S.map((h) => ({
    id: h.id,
    name: h.name,
    category: h.category,
    description: h.description,
    reads: h.reads,
    neverReads: h.neverReads,
    setup: h.setup,
    fields: h.fields,
    available: h.available,
    checks: h.checks.map(
      ({
        id: _,
        title: w,
        controls: k,
        references: A,
        severity: $,
        team: P,
        remediation: E,
      }) => ({
        id: _,
        title: w,
        controls: k,
        references: A,
        severity: $,
        team: P,
        remediation: E,
      }),
    ),
  }));
  if (!i) return Fe({ catalog: r, connections: [], results: [] });
  let o = await Iu(t.DB, t, i);
  if (!o) return Fe({ catalog: r, connections: [], results: [] });
  let { ws: a, member: c } = o,
    u = t.DB;
  if (c.role === "employee")
    return Fe({ catalog: r, connections: [], results: [] });
  if (n === "/api/connectors" && e.method === "GET") {
    let [h, _, w] = await Promise.all([
      u
        .prepare(
          "SELECT connector, status, config, connected_by, connected_at, last_run, last_error FROM connections WHERE workspace_id = ? AND status != 'disconnected'",
        )
        .bind(a.id)
        .all(),
      u
        .prepare(
          "SELECT connector, check_id, status, summary, findings, evidence, run_at, previous_status FROM check_results WHERE workspace_id = ?",
        )
        .bind(a.id)
        .all(),
      u
        .prepare(
          "SELECT connector, started_at, finished_at, trigger, passed, failed, errors FROM connector_runs WHERE workspace_id = ? ORDER BY id DESC LIMIT 30",
        )
        .bind(a.id)
        .all(),
    ]);
    return Fe({
      catalog: r,
      role: c.role,
      connections: h.results.map((k) => ({
        ...k,
        config: JSON.parse(String(k.config)),
      })),
      results: _.results.map((k) => ({
        ...k,
        findings: JSON.parse(String(k.findings)),
      })),
      runs: w.results,
    });
  }
  if (n === "/api/connectors/aws/template" && e.method === "GET")
    return !t.PUBLIC_URL || !t.AWS_OIDC_KEY
      ? Fe({ error: "AWS connector isn't configured on this deployment" }, 501)
      : new Response(KE(t, a.id), {
          headers: {
            "content-type": "text/yaml; charset=utf-8",
            "content-disposition":
              'attachment; filename="policrest-aws-readonly.yaml"',
            "cache-control": "no-store",
          },
        });
  let l = n.match(
    /^\/api\/connectors\/([a-z0-9-]+)\/(connect|run|disconnect)$/,
  );
  if (!l || e.method !== "POST") return Fe({ error: "Not found" }, 404);
  let [, d, p] = l,
    f = Ru(d);
  if (!f?.available)
    return Fe({ error: "That connector isn't available yet" }, 400);
  if (
    (p !== "run" && c.role !== "admin") ||
    (p === "run" && c.role !== "admin" && c.role !== "editor")
  )
    return (
      console.warn(
        JSON.stringify({
          event: "access.denied",
          path: n,
          role: c.role,
          user: i.oid,
        }),
      ),
      Fe(
        {
          error:
            p === "run"
              ? "Your role is read-only"
              : "Only admins can connect or disconnect integrations",
        },
        403,
      )
    );
  if (p === "disconnect")
    return (
      await u.batch([
        u
          .prepare(
            "UPDATE connections SET status = 'disconnected', secret = NULL WHERE workspace_id = ? AND connector = ?",
          )
          .bind(a.id, d),
        u
          .prepare(
            "DELETE FROM check_results WHERE workspace_id = ? AND connector = ?",
          )
          .bind(a.id, d),
        ge(u, a.id, i, "connector.disconnected", f.name),
      ]),
      Fe({ ok: !0 })
    );
  if (p === "connect") {
    let h;
    try {
      h = uU.parse(await e.json());
    } catch {
      return Fe({ error: "Invalid request" }, 400);
    }
    let _ = Object.fromEntries(
      f.fields.map((w) => [w.key, (h.config[w.key] ?? "").trim()]),
    );
    await u.batch([
      u
        .prepare(
          `INSERT INTO connections (workspace_id, connector, status, config, connected_by) VALUES (?, ?, 'active', ?, ?)
        ON CONFLICT (workspace_id, connector) DO UPDATE SET status = 'active', config = excluded.config, connected_by = excluded.connected_by, connected_at = datetime('now'), last_error = NULL`,
        )
        .bind(a.id, d, JSON.stringify(_), `${i.name} <${i.email}>`),
      ge(u, a.id, i, "connector.connected", f.name),
    ]);
  } else {
    let h = await u
      .prepare(
        "SELECT started_at FROM connector_runs WHERE workspace_id = ? AND connector = ? ORDER BY id DESC LIMIT 1",
      )
      .bind(a.id, d)
      .first();
    if (h && Date.now() - Date.parse(h.started_at) < 6e4)
      return Fe({ error: "This connector ran less than a minute ago" }, 429);
  }
  try {
    return Fe({
      ok: !0,
      ...(await dP(t, a.id, d, p === "connect" ? "connect" : "manual", i)),
    });
  } catch (h) {
    return Fe({ error: h.message }, 502);
  }
}
s(fP, "handleConnectors");

export { Fe, cU, dP, fP, mP, pP, uU };
