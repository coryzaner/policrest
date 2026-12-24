/** Customer assessments and scoring helpers. */
import { y } from "../runtime/shared.js";
import { He, Xt, ci, jt, si, ui } from "../auth/entra.js";
import { Ru } from "../connectors/email.js";
import { pi } from "../connectors/m365.js";
import { __cookieSecure, s } from "../runtime/shared.js";
import { ge } from "../workspace/api.js";

var L2 = "Policrest",
  bS = ["microsoft365", "email", "intune", "azure"],
  F2 = 30,
  yS = __cookieSecure() ? "__Host-grc_assess" : "grc_assess",
  q2 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  rP = { Critical: 10, High: 6, Medium: 3, Low: 1 },
  B2 = [
    ["Policy.Read.All", "Conditional Access, guest and app-consent settings"],
    ["Directory.Read.All", "Users, groups and organization details"],
    ["RoleManagement.Read.Directory", "Who holds admin roles"],
    ["AuditLog.Read.All", "Sign-in dates and the MFA registration report"],
    [
      "DeviceManagementManagedDevices.Read.All",
      "Intune device inventory and compliance state",
    ],
    [
      "DeviceManagementConfiguration.Read.All",
      "Intune compliance policy names",
    ],
    ["SecurityEvents.Read.All", "Microsoft Secure Score"],
    ["SecurityAlert.Read.All", "Titles of open high-severity alerts"],
    [
      "SharePointTenantSettings.Read.All",
      "SharePoint and OneDrive sharing settings",
    ],
  ],
  ae = s(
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
  Xa = s((e, t = []) => {
    let n = new Headers({ location: e, "cache-control": "no-store" });
    return (
      t.forEach((i) => n.append("set-cookie", i)),
      new Response(null, { status: 302, headers: n })
    );
  }, "redirect"),
  nP = s(
    async (e) =>
      He(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e))),
    "sha",
  ),
  zu = s(() => He(crypto.getRandomValues(new Uint8Array(24))), "newToken"),
  W2 = /^[A-Za-z0-9_-]{20,64}$/,
  H2 = 24,
  V2 = [30, 90, 180];
async function iP(e, t, n, i, r) {
  let o = Ru(i),
    a = JSON.parse(n.results),
    c = { ran_at: new Date().toISOString(), checks: [] },
    u = null;
  try {
    let d = await o.context(
      e,
      {},
      { workspaceId: `assessment:${n.id}`, tenantId: n.tenant_id },
    );
    for (let p of o.checks) {
      let f;
      try {
        f = await p.run(d);
      } catch (h) {
        f = { status: "error", summary: h.message.slice(0, 300) };
      }
      c.checks.push({
        ...f,
        findings: (f.findings ?? []).slice(0, 50),
        id: p.id,
        title: p.title,
        severity: p.severity,
        remediation: p.remediation,
        references: p.references,
        controls: p.controls,
      });
    }
  } catch (d) {
    ((c.error = d.message.slice(0, 300)),
      i !== "azure" && /sign-in failed|AADSTS/i.test(c.error) && (u = c.error),
      (c.checks = o.checks.map((p) => ({
        id: p.id,
        title: p.title,
        severity: p.severity,
        remediation: p.remediation,
        references: p.references,
        controls: p.controls,
        status: "na",
        summary: c.error,
      }))));
  }
  u || (a[i] = c);
  let l = G2(a);
  return (
    await t.batch([
      u
        ? t
            .prepare("UPDATE assessments SET last_error = ? WHERE id = ?")
            .bind(u, n.id)
        : t
            .prepare(
              "UPDATE assessments SET results = ?, score = ?, grade = ?, scanned_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), last_error = CASE WHEN ? THEN NULL ELSE last_error END WHERE id = ?",
            )
            .bind(
              JSON.stringify(a),
              l.score,
              l.grade,
              i === "microsoft365" ? 1 : 0,
              n.id,
            ),
      ge(
        t,
        n.workspace_id,
        r,
        u ? "assessment.access" : "assessment.scanned",
        `${n.customer}: ${o.name} ${u ? `access refused (${u.slice(0, 120)})` : `(${c.checks.filter((d) => d.status === "fail").length} failing)`}`,
      ),
    ]),
    (n.results = JSON.stringify(a)),
    { connector: i, ...l, error: c.error ?? null, accessError: u }
  );
}
s(iP, "scanConnector");
async function oP(e, t, n) {
  let i = await e
    .prepare("SELECT results, score, grade FROM assessments WHERE id = ?")
    .bind(t.id)
    .first();
  i &&
    (await e.batch([
      e
        .prepare(
          "INSERT INTO assessment_runs (assessment_id, trigger, score, grade, results) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(t.id, n, i.score, i.grade, i.results),
      e
        .prepare(
          "DELETE FROM assessment_runs WHERE assessment_id = ? AND id NOT IN (SELECT id FROM assessment_runs WHERE assessment_id = ? ORDER BY id DESC LIMIT ?)",
        )
        .bind(t.id, t.id, H2),
    ]));
}
s(oP, "snapshot");
async function Z2(e, t = Date.now()) {
  return (
    await e
      .prepare(
        "SELECT * FROM assessments WHERE tenant_id IS NOT NULL AND rescan_days IS NOT NULL AND (last_error IS NULL OR last_error = '')",
      )
      .all()
  ).results.filter(
    (i) =>
      !i.scanned_at ||
      Date.parse(i.scanned_at) < t - (i.rescan_days ?? 0) * 864e5 + 36e5,
  );
}
s(Z2, "dueAssessments");
async function vS(e, t) {
  if (!W2.test(t)) return null;
  let n = await e
    .prepare("SELECT * FROM assessments WHERE token_hash = ?")
    .bind(await nP(t))
    .first();
  return !n || !n.token_expires || Date.parse(n.token_expires) < Date.now()
    ? null
    : n;
}
s(vS, "byToken");
function G2(e) {
  let t = Object.values(e).flatMap((c) => c.checks ?? []),
    n = t.filter((c) => c.status === "pass" || c.status === "fail"),
    i = n.reduce((c, u) => c + (rP[u.severity] ?? 1), 0),
    r = n
      .filter((c) => c.status === "pass")
      .reduce((c, u) => c + (rP[u.severity] ?? 1), 0),
    o = i ? Math.round((r / i) * 100) : 0,
    a = i
      ? o >= 90
        ? "A"
        : o >= 80
          ? "B"
          : o >= 70
            ? "C"
            : o >= 60
              ? "D"
              : "F"
      : null;
  return {
    score: i ? o : null,
    grade: a,
    passed: n.filter((c) => c.status === "pass").length,
    failed: n.filter((c) => c.status === "fail").length,
    na: t.length - n.length,
  };
}
s(G2, "score");
async function J2(e, t, n, i) {
  let [r, o, a] = e.split(".");
  if (!r || !o || !a) throw new Error("Malformed id_token");
  let c = JSON.parse(new TextDecoder().decode(Xt(r)));
  if (c.alg !== "RS256") throw new Error("Unexpected algorithm");
  let u = (await i()).keys.find((f) => f.kid === c.kid);
  if (!u) throw new Error("Unknown signing key");
  let l = await crypto.subtle.importKey(
    "jwk",
    { kty: u.kty, n: u.n, e: u.e, alg: "RS256", ext: !0 },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    !1,
    ["verify"],
  );
  if (
    !(await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      l,
      Xt(a),
      new TextEncoder().encode(`${r}.${o}`),
    ))
  )
    throw new Error("Bad signature");
  let d = JSON.parse(new TextDecoder().decode(Xt(o))),
    p = Date.now() / 1e3;
  if (!q2.test(d.tid ?? "")) throw new Error("Missing tenant");
  if (d.iss !== `https://login.microsoftonline.com/${d.tid}/v2.0`)
    throw new Error("Issuer doesn't match the tenant");
  if (d.aud !== t) throw new Error("Wrong audience");
  if (d.nonce !== n) throw new Error("Nonce mismatch");
  if (d.exp < p - 60 || (d.nbf && d.nbf > p + 60)) throw new Error("Expired");
  return d;
}
s(J2, "verifyCustomerIdToken");
var K2 = s(
  async () =>
    (
      await fetch(
        "https://login.microsoftonline.com/common/discovery/v2.0/keys",
      )
    ).json(),
  "commonKeys",
);
async function wS(e, t, n) {
  if (
    !t.DB ||
    !t.ENTRA_CLIENT_ID ||
    !t.ENTRA_CLIENT_SECRET ||
    !t.SESSION_SECRET
  )
    return ae({ error: "Assessments aren't configured" }, 501);
  let i = t.DB,
    r = new URL(e.url),
    o = r.origin,
    a = `${o}/assess/callback`,
    c = /^\/api\/assess\/([A-Za-z0-9_-]{20,64})$/.exec(n);
  if (c && e.method === "GET") {
    let l = await vS(i, c[1]);
    return l
      ? ae({
          customer: l.customer,
          provider: L2,
          appId: t.ENTRA_CLIENT_ID,
          status: l.status,
          tenantName: l.tenant_name,
          consentedAt: l.consented_at,
          permissions: B2.map(([d, p]) => ({ permission: d, why: p })),
          linkExpires: l.token_expires,
        })
      : ae(
          {
            error:
              "This assessment link is invalid or has expired. Ask your contact for a new one.",
          },
          404,
        );
  }
  let u = /^\/assess\/([A-Za-z0-9_-]{20,64})\/consent$/.exec(n);
  if (u && e.method === "GET") {
    let l = await vS(i, u[1]);
    if (!l || l.status === "complete") return Xa(`/assess/${u[1]}`);
    let d = zu() + zu(),
      p = zu(),
      f = zu(),
      h = He(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(d)),
      ),
      _ = await si(
        {
          token: u[1],
          verifier: d,
          state: p,
          nonce: f,
          exp: Date.now() / 1e3 + 900,
        },
        t.SESSION_SECRET,
        "assess-flow",
      ),
      w = new URLSearchParams({
        client_id: t.ENTRA_CLIENT_ID,
        response_type: "code",
        redirect_uri: a,
        response_mode: "query",
        scope: "openid profile email https://graph.microsoft.com/.default",
        state: p,
        nonce: f,
        code_challenge: h,
        code_challenge_method: "S256",
        prompt: "admin_consent",
      });
    return Xa(
      `https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize?${w}`,
      [jt(yS, _, 900)],
    );
  }
  if (n === "/assess/callback" && e.method === "GET") {
    let l = jt(yS, "", 0),
      d = await ui(ci(e, yS), t.SESSION_SECRET, "assess-flow");
    if (
      !d ||
      d.exp < Date.now() / 1e3 ||
      d.state !== r.searchParams.get("state")
    )
      return Xa("/assess/expired", [l]);
    let p = s(
      (P) => Xa(`/assess/${d.token}?error=${encodeURIComponent(P)}`, [l]),
      "back",
    );
    if (r.searchParams.get("error")) {
      let P = r.searchParams.get("error_description") ?? "";
      return p(
        /AADSTS90094|AADSTS65001|admin/i.test(P)
          ? "Granting access needs a Global Administrator (or Privileged Role / Cloud Application Administrator). Please ask yours to open this link."
          : "Sign-in was cancelled.",
      );
    }
    let f = await vS(i, d.token);
    if (!f) return Xa("/assess/expired", [l]);
    let h = await fetch(
        "https://login.microsoftonline.com/organizations/oauth2/v2.0/token",
        {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: t.ENTRA_CLIENT_ID,
            client_secret: t.ENTRA_CLIENT_SECRET,
            grant_type: "authorization_code",
            code: r.searchParams.get("code") ?? "",
            redirect_uri: a,
            code_verifier: d.verifier,
            scope: "openid profile email",
          }),
        },
      ),
      _ = await h.json();
    if (!h.ok || !_.id_token)
      return p("Microsoft sign-in failed. Please try again.");
    let w;
    try {
      w = await J2(_.id_token, t.ENTRA_CLIENT_ID, d.nonce, K2);
    } catch (P) {
      return (
        console.warn(
          JSON.stringify({ event: "assess.rejected", reason: P.message }),
        ),
        p("We couldn't verify the sign-in. Please try again.")
      );
    }
    if (f.tenant_id && f.tenant_id.toLowerCase() !== w.tid.toLowerCase())
      return p(
        "This link was already used by a different organization. Ask your contact for a new link.",
      );
    let k = "",
      A = [];
    try {
      let E = (
        await (
          await pi(t, { tenantId: w.tid })
        ).get("/organization?$select=displayName,verifiedDomains")
      ).value?.[0];
      ((k = E?.displayName ?? ""),
        (A = (E?.verifiedDomains ?? []).map((z) => z.name).slice(0, 20)));
    } catch {
      return p(
        "Access wasn't granted yet. Please make sure you accept the permissions on the Microsoft screen.",
      );
    }
    let $ = `${w.name ?? ""} <${w.preferred_username ?? ""}>`.slice(0, 300);
    return (
      await i.batch([
        i
          .prepare(
            "UPDATE assessments SET tenant_id = ?, tenant_name = ?, tenant_domains = ?, consented_by = ?, consented_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), status = CASE WHEN status = 'complete' THEN status ELSE 'consented' END WHERE id = ?",
          )
          .bind(w.tid, k, JSON.stringify(A), $, f.id),
        ge(
          i,
          f.workspace_id,
          { oid: "customer", name: $ },
          "assessment.consented",
          `${f.customer}: ${k || w.tid} granted read-only access`,
        ),
      ]),
      Xa(`/assess/${d.token}?done=1`, [l])
    );
  }
  return ae({ error: "Not found" }, 404);
}
s(wS, "handleAssessPublic");
var X2 = y.object({
    customer: y.string().trim().min(2).max(160),
    contactEmail: y.string().trim().max(200).default(""),
    notes: y.string().max(2e3).default(""),
  }),
  Y2 = y.object({
    notes: y.string().max(4e3).optional(),
    summary: y.string().max(2e4).optional(),
    rescanDays: y
      .union([y.literal(0), y.literal(30), y.literal(90), y.literal(180)])
      .optional(),
  });
async function aP(e, t, n, i, r, o, a) {
  if (r.role !== "admin" && r.role !== "editor")
    return ae({ error: "Only admins and editors can run assessments" }, 403);
  let c = new URL(e.url).origin,
    u = s((_) => `${c}/assess/${_}`, "link"),
    l = s(async (_) => {
      let w = zu();
      return (
        await n
          .prepare(
            "UPDATE assessments SET token_hash = ?, token_expires = ? WHERE id = ? AND workspace_id = ?",
          )
          .bind(
            await nP(w),
            new Date(Date.now() + F2 * 864e5).toISOString(),
            _,
            i.id,
          )
          .run(),
        w
      );
    }, "issueToken");
  if (a === "/api/workspace/assessments" && e.method === "GET") {
    let _ = await n
      .prepare(
        "SELECT id, customer, contact_email, status, tenant_id IS NOT NULL AS has_tenant, tenant_name, consented_at, score, grade, scanned_at, created_at, token_expires, rescan_days, last_error FROM assessments WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 200",
      )
      .bind(i.id)
      .all();
    return ae({ assessments: _.results });
  }
  if (a === "/api/workspace/assessments" && e.method === "POST") {
    let _;
    try {
      _ = X2.parse(await e.json());
    } catch {
      return ae({ error: "Customer name is required" }, 400);
    }
    let w = `AS-${Date.now().toString(36).toUpperCase()}`;
    return (
      await n.batch([
        n
          .prepare(
            "INSERT INTO assessments (id, workspace_id, customer, contact_email, notes, created_by) VALUES (?, ?, ?, ?, ?, ?)",
          )
          .bind(w, i.id, _.customer, _.contactEmail, _.notes, o.email),
        ge(n, i.id, o, "assessment.created", _.customer),
      ]),
      ae({ id: w, link: u(await l(w)) })
    );
  }
  let d =
    /^\/api\/workspace\/assessments\/(AS-[A-Z0-9]{4,20})(?:\/(link|run|finalize|snapshot))?$/.exec(
      a,
    );
  if (!d) return ae({ error: "Not found" }, 404);
  let [, p, f] = d,
    h = await n
      .prepare("SELECT * FROM assessments WHERE id = ? AND workspace_id = ?")
      .bind(p, i.id)
      .first();
  if (!h) return ae({ error: "Assessment not found" }, 404);
  if (!f && e.method === "GET") {
    let { token_expires: _, token_hash: w, ...k } = h,
      A = (
        await n
          .prepare(
            "SELECT id, ran_at, trigger, score, grade FROM assessment_runs WHERE assessment_id = ? ORDER BY id DESC LIMIT 12",
          )
          .bind(p)
          .all()
      ).results,
      $ = A[1]
        ? await n
            .prepare(
              "SELECT ran_at, score, grade, results FROM assessment_runs WHERE id = ?",
            )
            .bind(A[1].id)
            .first()
        : null;
    return ae({
      assessment: {
        ...k,
        has_tenant: !!h.tenant_id,
        tenant_domains: JSON.parse(h.tenant_domains),
        results: JSON.parse(h.results),
        summary: h.summary ? JSON.parse(h.summary) : null,
        linkExpires: h.token_expires,
        history: A.map(({ id: P, ...E }) => E).reverse(),
        previous: $ ? { ...$, results: JSON.parse($.results) } : null,
      },
    });
  }
  if (!f && e.method === "PATCH") {
    let _;
    try {
      _ = Y2.parse(await e.json());
    } catch {
      return ae({ error: "Invalid request" }, 400);
    }
    if (_.summary !== void 0)
      try {
        JSON.parse(_.summary);
      } catch {
        return ae({ error: "Invalid summary" }, 400);
      }
    if (
      (await n
        .prepare(
          "UPDATE assessments SET notes = COALESCE(?, notes), summary = COALESCE(?, summary) WHERE id = ?",
        )
        .bind(_.notes ?? null, _.summary ?? null, p)
        .run(),
      _.rescanDays !== void 0)
    ) {
      if (_.rescanDays && !V2.includes(_.rescanDays))
        return ae({ error: "Invalid schedule" }, 400);
      await n.batch([
        n
          .prepare("UPDATE assessments SET rescan_days = ? WHERE id = ?")
          .bind(_.rescanDays || null, p),
        ge(
          n,
          i.id,
          o,
          "assessment.schedule",
          `${h.customer}: ${_.rescanDays ? `re-scan every ${_.rescanDays} days` : "no re-scan schedule"}`,
        ),
      ]);
    }
    return ae({ ok: !0 });
  }
  if (!f && e.method === "DELETE")
    return (
      await n.batch([
        n
          .prepare("DELETE FROM assessment_runs WHERE assessment_id = ?")
          .bind(p),
        n
          .prepare("DELETE FROM assessments WHERE id = ? AND workspace_id = ?")
          .bind(p, i.id),
        ge(
          n,
          i.id,
          o,
          "assessment.deleted",
          `${h.customer} (results destroyed)`,
        ),
      ]),
      ae({ ok: !0 })
    );
  if (f === "link" && e.method === "POST") {
    if (h.status === "complete" && !h.last_error)
      return ae({ error: "This assessment is complete" }, 409);
    let _ = await l(p);
    return (
      h.last_error &&
        (await n
          .prepare(
            "UPDATE assessments SET status = 'awaiting_consent' WHERE id = ?",
          )
          .bind(p)
          .run()),
      await ge(
        n,
        i.id,
        o,
        "assessment.link",
        `new link for ${h.customer} (previous link revoked)`,
      ).run(),
      ae({ link: u(_) })
    );
  }
  if (f === "run" && e.method === "POST") {
    if (!h.tenant_id)
      return ae({ error: "The customer hasn't granted access yet" }, 409);
    let _ = new URL(e.url).searchParams.get("connector") ?? "";
    return bS.includes(_)
      ? ae(await iP(t, n, h, _, o))
      : ae({ error: "Unknown connector" }, 400);
  }
  return f === "snapshot" && e.method === "POST"
    ? h.scanned_at
      ? (await oP(n, h, "manual"), ae({ ok: !0 }))
      : ae({ error: "Nothing scanned yet" }, 409)
    : f === "finalize" && e.method === "POST"
      ? (await n.batch([
          n
            .prepare(
              "UPDATE assessments SET status = 'complete', token_hash = NULL, token_expires = NULL WHERE id = ?",
            )
            .bind(p),
          ge(
            n,
            i.id,
            o,
            "assessment.complete",
            `${h.customer} report finalized; customer link closed`,
          ),
        ]),
        ae({ ok: !0 }))
      : ae({ error: "Not found" }, 404);
}
s(aP, "handleAssessAdmin");
var Q2 = { oid: "schedule", name: "Scheduled re-assessment" };
async function sP(e) {
  if (!e.DB || !e.PUBLIC_URL || !e.SESSION_SECRET) return;
  let t = await Z2(e.DB);
  for (let n of t.slice(0, 50))
    for (let i of [...bS, "snapshot"]) {
      let r = await si(
          {
            kind: "assessment",
            id: n.id,
            step: i,
            exp: Date.now() / 1e3 + 300,
          },
          e.SESSION_SECRET,
          "internal-run",
        ),
        o = await fetch(
          `${e.PUBLIC_URL.replace(/\/$/, "")}/internal/run-assessment`,
          { method: "POST", headers: { authorization: `Bearer ${r}` } },
        ).catch((c) => c);
      if (o instanceof Error || !o.ok) {
        console.error(
          "scheduled assessment step failed",
          n.id,
          i,
          o instanceof Error ? o.message : o.status,
        );
        break;
      }
      if ((await o.json().catch(() => ({}))).accessError) break;
    }
}
s(sP, "runScheduledAssessments");
async function cP(e, t) {
  if (e.method !== "POST" || !t.DB || !t.SESSION_SECRET)
    return ae({ error: "Forbidden" }, 403);
  let n = await ui(
    (e.headers.get("authorization") ?? "").replace(/^Bearer /, ""),
    t.SESSION_SECRET,
    "internal-run",
  );
  if (
    !n ||
    n.kind !== "assessment" ||
    typeof n.id != "string" ||
    typeof n.step != "string" ||
    n.exp < Date.now() / 1e3
  )
    return (
      console.warn(
        JSON.stringify({
          event: "internal-assessment.denied",
          ip: e.headers.get("cf-connecting-ip"),
        }),
      ),
      ae({ error: "Forbidden" }, 403)
    );
  let i = await t.DB.prepare("SELECT * FROM assessments WHERE id = ?")
    .bind(n.id)
    .first();
  return i?.tenant_id
    ? n.step === "snapshot"
      ? (await oP(t.DB, i, "schedule"), ae({ ok: !0 }))
      : bS.includes(n.step)
        ? ae(await iP(t, t.DB, i, n.step, Q2))
        : ae({ error: "Unknown step" }, 400)
    : ae({ error: "Not found" }, 404);
}
s(cP, "handleInternalAssessment");

export { B2, F2, G2, H2, J2, K2, L2, Q2, V2, W2, X2, Xa, Y2, Z2, aP, ae, bS, cP, iP, nP, oP, q2, rP, sP, vS, wS, yS, zu };
