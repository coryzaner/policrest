/** Microsoft Graph and SharePoint policy storage. */
import { y } from "../runtime/shared.js";
import { Kk, Xk, Yk, ai, ci, jt, kE, xu } from "../auth/entra.js";
import { s } from "../runtime/shared.js";

var xE = "https://graph.microsoft.com/v1.0",
  gf = y.string().regex(/^[A-Za-z0-9!_.,-]{1,200}$/),
  IE = y
    .string()
    .trim()
    .max(200)
    .regex(/^[^\\:*?"<>|#%]*$/)
    .default("Policies"),
  U6 = y.object({
    siteUrl: y.string().url().max(300),
    library: y.string().trim().max(120).default(""),
  }),
  j6 = y.object({ driveId: gf, folder: IE }),
  eS = [
    { name: "GrcPolicyId", displayName: "Policy ID", text: {} },
    { name: "GrcStatus", displayName: "Policy status", text: {} },
    { name: "GrcOwner", displayName: "Policy owner", text: {} },
    {
      name: "GrcNextReview",
      displayName: "Next review",
      dateTime: { format: "dateOnly" },
    },
    { name: "GrcAudience", displayName: "Applies to", text: {} },
    { name: "GrcFrameworks", displayName: "Frameworks", text: {} },
    {
      name: "GrcRequirements",
      displayName: "Mapped requirements",
      text: { allowMultipleLines: !0, linesForEditing: 6 },
    },
    {
      name: "GrcSummary",
      displayName: "Policy summary",
      text: { allowMultipleLines: !0, linesForEditing: 4 },
    },
    {
      name: "GrcKeywords",
      displayName: "Search keywords",
      text: { allowMultipleLines: !0, linesForEditing: 2 },
    },
    {
      name: "GrcQuestions",
      displayName: "Questions answered",
      text: { allowMultipleLines: !0, linesForEditing: 6 },
    },
  ],
  L6 = y.union([y.string().max(8e3), y.null()]),
  F6 = y
    .object({
      Title: y.string().max(255).optional(),
      ...Object.fromEntries(eS.map((e) => [e.name, L6.optional()])),
    })
    .strict(),
  q6 = y.object({
    driveId: gf,
    folder: IE,
    filename: y
      .string()
      .trim()
      .min(1)
      .max(150)
      .regex(/^[^\\/:*?"<>|#%]+\.(md|txt)$/),
    content: y.string().max(2e5),
    fields: F6.optional(),
  }),
  B6 = y.object({
    siteId: y.string().regex(/^[A-Za-z0-9.,-]{1,300}$/),
    listId: y.string().regex(/^[A-Fa-f0-9-]{36}$/),
  }),
  W6 = y.object({ driveId: gf, itemId: gf }),
  zt = s((e, t = 200, n) => {
    let i = new Headers({
      "content-type": "application/json",
      "cache-control": "no-store",
    });
    return (
      n && i.append("set-cookie", n),
      new Response(JSON.stringify(e), { status: t, headers: i })
    );
  }, "json"),
  li = class extends Error {
    static {
      s(this, "GraphError");
    }
    status;
    constructor(t, n) {
      (super(n), (this.status = t));
    }
  };
async function H6(e, t) {
  let n = await kE(ci(e, ai), t.SESSION_SECRET);
  if (!n) throw new li(401, "SharePoint is not connected");
  let i = await fetch(`${xu(t)}/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: t.ENTRA_CLIENT_ID,
        client_secret: t.ENTRA_CLIENT_SECRET,
        grant_type: "refresh_token",
        refresh_token: n,
        scope: Kk,
      }),
    }),
    r = await i.json();
  if (!i.ok || !r.access_token)
    throw new li(401, "SharePoint connection expired. Reconnect in Settings.");
  let o = r.refresh_token
    ? jt(ai, await Yk(r.refresh_token, t.SESSION_SECRET), Xk)
    : void 0;
  return { token: r.access_token, rotated: o };
}
s(H6, "graphToken");
async function Rr(e, t, n = {}) {
  let i = await fetch(`${xE}${t}`, {
    ...n,
    headers: { authorization: `Bearer ${e}`, ...(n.headers ?? {}) },
  });
  if (!i.ok) {
    let r = await i.json().catch(() => ({}));
    throw new li(
      i.status === 404 ? 404 : i.status === 403 ? 403 : 502,
      r.error?.message ?? `Graph request failed (${i.status})`,
    );
  }
  return i;
}
s(Rr, "graph");
var Qk = s(
  (e) => e.split("/").filter(Boolean).map(encodeURIComponent).join("/"),
  "enc",
);
async function AE(e, t, n, i) {
  if (n === "/api/storage/sharepoint/status")
    return zt({ signedIn: !!i, connected: !!(i && ci(e, ai)) });
  if (!i) return zt({ error: "Sign in with Microsoft first" }, 401);
  if (e.method !== "POST") return zt({ error: "Method not allowed" }, 405);
  if (n === "/api/storage/sharepoint/disconnect")
    return zt({ ok: !0 }, 200, jt(ai, "", 0));
  let r;
  try {
    r = await e.json();
  } catch {
    return zt({ error: "Invalid JSON" }, 400);
  }
  try {
    let { token: o, rotated: a } = await H6(e, t),
      c = s((u) => zt(u, 200, a), "ok");
    if (n === "/api/storage/sharepoint/resolve") {
      let { siteUrl: u, library: l } = U6.parse(r),
        d = new URL(u);
      if (!d.hostname.endsWith(".sharepoint.com"))
        return zt(
          { error: "Use a https://<tenant>.sharepoint.com/sites/... URL" },
          400,
          a,
        );
      let p = await (
          await Rr(o, `/sites/${d.hostname}:/${Qk(d.pathname)}`)
        ).json(),
        f = (
          await (
            await Rr(o, `/sites/${p.id}/drives?$select=id,name,webUrl`)
          ).json()
        ).value,
        h =
          f.find((w) => w.name.toLowerCase() === l.toLowerCase()) ??
          f.find((w) => w.name === "Documents") ??
          f[0];
      if (!h)
        return zt(
          { error: "No document libraries found on that site" },
          404,
          a,
        );
      let _ = await (await Rr(o, `/drives/${h.id}/list?$select=id`)).json();
      return c({
        siteName: p.displayName,
        siteWebUrl: p.webUrl,
        siteId: p.id,
        listId: _.id,
        driveId: h.id,
        library: h.name,
        libraries: f.map((w) => w.name),
      });
    }
    if (n === "/api/storage/sharepoint/setup-columns") {
      let { siteId: u, listId: l } = B6.parse(r),
        d = (
          await (
            await Rr(o, `/sites/${u}/lists/${l}/columns?$select=name`)
          ).json()
        ).value.map((f) => f.name),
        p = [];
      for (let f of eS)
        d.includes(f.name) ||
          (await Rr(o, `/sites/${u}/lists/${l}/columns`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(f),
          }),
          p.push(f.displayName));
      return c({ created: p, total: eS.length });
    }
    if (n === "/api/storage/sharepoint/list") {
      let { driveId: u, folder: l } = j6.parse(r),
        d = await fetch(
          `${xE}/drives/${u}/root:/${Qk(l)}:/children?$select=id,name,size,webUrl,lastModifiedDateTime,file&$top=200`,
          { headers: { authorization: `Bearer ${o}` } },
        );
      if (d.status === 404) return c({ files: [] });
      if (!d.ok) throw new li(502, `Could not list folder (${d.status})`);
      let p = (await d.json()).value;
      return c({
        files: p
          .filter((f) => f.file)
          .map(
            ({
              id: f,
              name: h,
              size: _,
              webUrl: w,
              lastModifiedDateTime: k,
            }) => ({ id: f, name: h, size: _, webUrl: w, modified: k }),
          ),
      });
    }
    if (n === "/api/storage/sharepoint/save") {
      let {
          driveId: u,
          folder: l,
          filename: d,
          content: p,
          fields: f,
        } = q6.parse(r),
        h = await (
          await Rr(o, `/drives/${u}/root:/${Qk(`${l}/${d}`)}:/content`, {
            method: "PUT",
            headers: { "content-type": "text/markdown; charset=utf-8" },
            body: p,
          })
        ).json(),
        _ = "skipped";
      if (f)
        try {
          (await Rr(o, `/drives/${u}/items/${h.id}/listItem/fields`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(f),
          }),
            (_ = "saved"));
        } catch (w) {
          _ = `Metadata not saved: ${w.message}. Create the metadata columns in Settings.`;
        }
      return c({
        id: h.id,
        webUrl: h.webUrl,
        modified: h.lastModifiedDateTime,
        metadata: _,
      });
    }
    if (n === "/api/storage/sharepoint/read") {
      let { driveId: u, itemId: l } = W6.parse(r),
        d = await (
          await Rr(o, `/drives/${u}/items/${l}?$select=name,size`)
        ).json();
      if (d.size > 5e6)
        return zt({ error: "File too large (5 MB max)" }, 413, a);
      let p = await Rr(o, `/drives/${u}/items/${l}/content`),
        f = new Headers({
          "content-type": "application/octet-stream",
          "cache-control": "no-store",
          "x-filename": encodeURIComponent(d.name),
        });
      return (
        a && f.append("set-cookie", a),
        new Response(p.body, { headers: f })
      );
    }
    return zt({ error: "Not found" }, 404, a);
  } catch (o) {
    return o instanceof y.ZodError
      ? zt({ error: "Invalid request", issues: o.issues.slice(0, 3) }, 400)
      : o instanceof li
        ? zt({ error: o.message }, o.status)
        : (console.error("SharePoint storage error", o),
          zt({ error: "SharePoint request failed" }, 500));
  }
}
s(AE, "handleSharePoint");

export { AE, B6, F6, H6, IE, L6, Qk, Rr, U6, W6, eS, gf, j6, li, q6, xE, zt };
