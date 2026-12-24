import { FRAMEWORKS } from "../data.js";
import { state, save, log, sync, session, trustCfg, people } from "../store.js";
import { $, $$, esc, icon, pill, toast, ago, emptyState, hydrate, tabs, bindTabs } from "../ui.js";
import { buildSnapshot, publishProblems, FW_STATUSES } from "../trust-model.js";
import { renderTrust, bindTrust } from "../trust-render.js";

const cloud = () => sync.mode === "cloud";
const isAdmin = () => !cloud() || sync.role === "admin";
const canEdit = () => !cloud() || sync.role !== "auditor";
let remote = { loaded: false, page: null, requests: [] };
let tab = 0;

/** Pending access requests (sidebar badge). */
export const pendingCount = () => (cloud() ? remote.requests : state.trustRequests ?? []).filter((r) => r.status === "pending").length;

const stripDate = (s) => JSON.stringify({ ...s, updated: "" });
const changedSincePublish = (t) => !t.published || stripDate(t.published) !== stripDate(buildSnapshot());
const publicUrl = (t) => `${location.origin}/trust/${cloud() ? t.slug : "northwind-demo"}`;

export function render() {
  const t = trustCfg();
  if (cloud() && !remote.loaded) loadRemote();
  // The demo's sample page is always live and renders this browser's data directly.
  const live = cloud() ? Boolean(t.enabled && t.published && remote.page?.enabled) : t.enabled !== false;
  const pending = pendingCount();
  return `
  <header class="page-head">
    <div><p class="eyebrow">${icon("shield", 13)} Share your security posture</p><h1>Trust Center</h1>
      <p class="muted">A public page that answers prospects' security questions before they ask: frameworks, controls in place, policies, subprocessors, and documents you share on request.</p></div>
    <div class="head-actions">${live ? `<a class="btn" href="${esc(publicUrl(t))}" target="_blank" rel="noopener">${icon("arrow")} Open public page</a>` : ""}
      ${isAdmin() ? `<button class="btn primary" id="tc-publish" type="button">${icon("upload")} ${live ? "Publish changes" : "Publish"}</button>` : ""}</div>
  </header>
  <section class="card tc-status ${live ? "on" : ""}">
    <span class="tc-dot"></span>
    <div><b>${live ? "Published" : "Not published"}</b>
      <small>${live && !cloud() ? `${esc(publicUrl(t))} · sample page, always shows this browser's demo data` : live ? `${esc(publicUrl(t))} · last published ${t.publishedAt ? ago(t.publishedAt) : "—"}${changedSincePublish(t) ? ` · <span class="warn-text">unpublished changes</span>` : ""}` : "Nothing is public until an admin publishes. Only the summaries in the preview are ever shown, never evidence or findings."}</small></div>
    ${live && isAdmin() ? `<button class="btn sm ghost" id="tc-unpublish" type="button">Unpublish</button>` : ""}
  </section>
  ${tabs("tc", ["Settings", "Preview", `Requests${pending ? ` (${pending})` : ""}`], tab)}
  <div data-panel="tc-0" ${tab === 0 ? "" : "hidden"}>${settings(t)}</div>
  <div data-panel="tc-1" ${tab === 1 ? "" : "hidden"}><div class="tc-frame" id="tc-preview"></div></div>
  <div data-panel="tc-2" ${tab === 2 ? "" : "hidden"}>${requests()}</div>`;
}

function settings(t) {
  const dis = canEdit() ? "" : "disabled";
  const approved = state.policies.filter((p) => p.status === "Approved");
  const hidden = new Set(t.hiddenPolicies ?? []);
  return `<div class="tc-settings">
  <section class="card"><div class="card-head"><h2>Page</h2></div>
    <div class="form-grid">
      <label>Address<div class="tc-slug"><span>${esc(location.host)}/trust/</span><input data-f="slug" value="${esc(cloud() ? t.slug : "northwind-demo")}" maxlength="40" placeholder="your-company" ${cloud() && isAdmin() ? "" : "disabled"}></div></label>
      <label>Security contact<input data-f="contact" value="${esc(t.contact)}" maxlength="200" placeholder="security@yourcompany.com" ${dis}></label>
    </div>
    <label>Headline<input data-f="headline" value="${esc(t.headline)}" maxlength="160" ${dis}></label>
    <label>Introduction<textarea data-f="intro" maxlength="900" rows="3" ${dis}>${esc(t.intro)}</textarea></label>
  </section>
  <section class="card"><div class="card-head"><h2>Frameworks</h2><label class="toggle"><input type="checkbox" data-b="showReadiness" ${t.showReadiness ? "checked" : ""} ${dis}><span>Show readiness %</span></label></div>
    <p class="fine muted">Only claim "Certified" or "Report available" when you hold the certificate or audit report.</p>
    <div class="tc-fw-edit">${FRAMEWORKS.map((f) => `<label>${esc(f.name)}<select data-fw="${f.id}" ${dis}>${FW_STATUSES.map((s) => `<option ${(t.frameworks?.[f.id] ?? "Hidden") === s ? "selected" : ""}>${s}</option>`).join("")}</select></label>`).join("")}</div>
  </section>
  <section class="card"><div class="card-head"><h2>Sections</h2></div>
    <div class="tc-toggles">
      <label class="toggle"><input type="checkbox" data-b="showControls" ${t.showControls ? "checked" : ""} ${dis}><span>Controls in place <small class="muted">(implemented and evidenced only)</small></span></label>
      <label class="toggle"><input type="checkbox" data-b="showMonitoring" ${t.showMonitoring ? "checked" : ""} ${dis}><span>Continuous monitoring summary <small class="muted">(passing checks only)</small></span></label>
      <label class="toggle"><input type="checkbox" data-b="showPolicies" ${t.showPolicies ? "checked" : ""} ${dis}><span>Policy titles</span></label>
      <label class="toggle"><input type="checkbox" data-b="showSubprocessors" ${t.showSubprocessors ? "checked" : ""} ${dis}><span>Subprocessors</span></label>
    </div>
    ${t.showPolicies && approved.length ? `<h4>Approved policies to list</h4><div class="tc-chips">${approved.map((p) => `<label class="chip"><input type="checkbox" data-pol="${esc(p.id)}" ${hidden.has(p.id) ? "" : "checked"} ${dis}><span>${esc(p.title)}</span></label>`).join("")}</div>` : ""}
  </section>
  <section class="card"><div class="card-head"><h2>Documents</h2>${canEdit() ? `<button class="btn sm" id="tc-add-doc" type="button">${icon("plus", 13)} Add document</button>` : ""}</div>
    <p class="fine muted">"On request" documents are never uploaded here: visitors ask, you approve, and you send the file yourself.</p>
    ${(t.documents ?? []).length ? `<div class="tc-rows">${t.documents.map((d, i) => `<div class="tc-row doc">
      <input data-doc="${i}" data-k="title" value="${esc(d.title)}" maxlength="140" placeholder="Title, e.g. SOC 2 Type II report" ${dis}>
      <input data-doc="${i}" data-k="description" value="${esc(d.description)}" maxlength="300" placeholder="Short description" ${dis}>
      <select data-doc="${i}" data-k="access" ${dis}>${[["request", "On request"], ["link", "Public link"], ["hidden", "Hidden"]].map(([v, l]) => `<option value="${v}" ${d.access === v ? "selected" : ""}>${l}</option>`).join("")}</select>
      ${d.access === "link" ? `<input data-doc="${i}" data-k="url" value="${esc(d.url)}" maxlength="500" placeholder="https://…" ${dis}>` : `<span></span>`}
      ${canEdit() ? `<button class="icon-btn" type="button" data-rmdoc="${i}" aria-label="Remove">${icon("x", 16)}</button>` : ""}</div>`).join("")}</div>`
      : emptyState("file", "No documents listed. Add your SOC 2 report, pen test summary or insurance certificate.")}
  </section>
  <section class="card"><div class="card-head"><h2>Subprocessors</h2><div class="row">${canEdit() && state.vendors.length ? `<button class="btn sm ghost" id="tc-from-vendors" type="button">Add from vendors</button>` : ""}${canEdit() ? `<button class="btn sm" id="tc-add-sub" type="button">${icon("plus", 13)} Add</button>` : ""}</div></div>
    ${(t.subprocessors ?? []).length ? `<div class="tc-rows">${t.subprocessors.map((x, i) => `<div class="tc-row sub">
      <input data-sub="${i}" data-k="name" value="${esc(x.name)}" maxlength="120" placeholder="Name" ${dis}>
      <input data-sub="${i}" data-k="purpose" value="${esc(x.purpose)}" maxlength="200" placeholder="Purpose" ${dis}>
      <input data-sub="${i}" data-k="location" value="${esc(x.location)}" maxlength="80" placeholder="Location" ${dis}>
      ${canEdit() ? `<button class="icon-btn" type="button" data-rmsub="${i}" aria-label="Remove">${icon("x", 16)}</button>` : ""}</div>`).join("")}</div>`
      : emptyState("building", "No subprocessors listed yet.")}
  </section></div>`;
}

function requests() {
  const list = cloud() ? remote.requests : state.trustRequests ?? [];
  if (cloud() && !remote.loaded) return `<div class="card">${emptyState("clock", "Loading requests…")}</div>`;
  if (!list.length) return `<div class="card">${emptyState("shield", "No access requests yet. They appear here when visitors ask for an \"on request\" document.")}</div>`;
  return `<div class="card flush"><div class="table-wrap"><table><thead><tr><th>Requester</th><th>Document</th><th>Received</th><th>Status</th><th></th></tr></thead><tbody>
    ${list.map((r) => `<tr><td><b>${esc(r.name)}</b><br><small class="muted">${esc(r.company)} · ${esc(r.email)}</small>${r.reason ? `<br><small>${esc(r.reason)}</small>` : ""}</td>
      <td>${esc(r.document_title)}</td><td class="fine">${ago(Date.parse(r.created_at))}</td>
      <td>${pill(r.status === "pending" ? "Pending" : r.status === "approved" ? "Approved" : "Denied", r.status === "pending" ? "warn" : r.status === "approved" ? "good" : "neutral")}${r.decided_by ? `<br><small class="muted">by ${esc(r.decided_by)}</small>` : ""}</td>
      <td class="right">${r.status === "pending" && canEdit() ? `<button class="btn sm primary" type="button" data-decide="${esc(r.id)}" data-to="approved">Approve</button> <button class="btn sm ghost" type="button" data-decide="${esc(r.id)}" data-to="denied">Deny</button>`
        : r.status === "approved" ? `<a class="btn sm" href="${esc(mailto(r))}">${icon("send", 13)} Email document</a>` : ""}</td></tr>`).join("")}
  </tbody></table></div></div>
  <p class="fine muted">Approving records the decision. Attach the document to the email it opens; Policrest never stores report files.</p>`;
}

function mailto(r) {
  const subject = `${r.document_title}: ${state.org?.name ?? "our"} security documentation`;
  const body = `Hi ${r.name.split(" ")[0]},\n\nThanks for your interest in our security program. As requested, please find our ${r.document_title} attached. It is shared in confidence under the terms you accepted on our Trust Center.\n\nBest regards,\n${people().find((p) => p.role)?.name ?? ""}`;
  return `mailto:${encodeURIComponent(r.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

async function loadRemote() {
  if (remote.loading) return;
  remote.loading = true;
  try {
    const res = await fetch("/api/workspace/trust");
    const d = await res.json();
    if (res.ok) remote = { loaded: true, page: d.page, requests: d.requests ?? [] };
  } catch { /* offline: settings still work */ }
  remote.loaded = true; remote.loading = false;
  document.dispatchEvent(new CustomEvent("app:refresh"));
}

export function bind(root) {
  const t = trustCfg();
  const rerender = () => root.dispatchEvent(new CustomEvent("rerender"));
  bindTabs(root, "tc");
  $("[data-tabs='tc']", root)?.addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) { tab = +b.dataset.tab; if (tab === 1) drawPreview(root); } });
  if (tab === 1) drawPreview(root);

  root.addEventListener("change", (e) => {
    const el = e.target;
    if (!canEdit()) return;
    if (el.dataset.f) { t[el.dataset.f] = el.dataset.f === "slug" ? el.value.trim().toLowerCase() : el.value; log(`updated the Trust Center ${el.dataset.f}`); }
    else if (el.dataset.b) { t[el.dataset.b] = el.checked; log(`${el.checked ? "showed" : "hid"} a Trust Center section`); rerender(); }
    else if (el.dataset.fw) { t.frameworks = { ...t.frameworks, [el.dataset.fw]: el.value }; log(`set ${FRAMEWORKS.find((f) => f.id === el.dataset.fw).name} to "${el.value}" on the Trust Center`); }
    else if (el.dataset.pol) { const h = new Set(t.hiddenPolicies ?? []); el.checked ? h.delete(el.dataset.pol) : h.add(el.dataset.pol); t.hiddenPolicies = [...h]; log("changed which policies the Trust Center lists"); }
    else if (el.dataset.doc) { t.documents[+el.dataset.doc][el.dataset.k] = el.value; log("edited a Trust Center document"); if (el.dataset.k === "access") rerender(); }
    else if (el.dataset.sub) { t.subprocessors[+el.dataset.sub][el.dataset.k] = el.value; log("edited a subprocessor"); }
    else return;
    save();
  });

  root.addEventListener("click", async (e) => {
    const c = (sel) => e.target.closest(sel);
    if (c("#tc-add-doc")) { t.documents = [...(t.documents ?? []), { id: `D-${Date.now().toString(36)}`, title: "", description: "", access: "request", url: "" }]; save(); rerender(); }
    if (c("[data-rmdoc]")) { const i = +c("[data-rmdoc]").dataset.rmdoc; const name = t.documents[i].title || "a document"; t.documents.splice(i, 1); log(`removed ${name} from the Trust Center`); save(); rerender(); }
    if (c("#tc-add-sub")) { t.subprocessors = [...(t.subprocessors ?? []), { name: "", purpose: "", location: "" }]; save(); rerender(); }
    if (c("[data-rmsub]")) { const i = +c("[data-rmsub]").dataset.rmsub; t.subprocessors.splice(i, 1); log("removed a subprocessor"); save(); rerender(); }
    if (c("#tc-from-vendors")) {
      const have = new Set((t.subprocessors ?? []).map((s) => s.name.toLowerCase()));
      const add = state.vendors.filter((v) => !have.has(v.name.toLowerCase())).map((v) => ({ name: v.name, purpose: v.service ?? "", location: "" }));
      t.subprocessors = [...(t.subprocessors ?? []), ...add]; log(`added ${add.length} vendor${add.length === 1 ? "" : "s"} as subprocessors`); save(); rerender();
    }
    if (c("#tc-publish")) await publish(c("#tc-publish"), rerender);
    if (c("#tc-unpublish")) {
      if (!confirm("Take the Trust Center offline? The public link will stop working until you publish again.")) return;
      t.enabled = false; log("unpublished the Trust Center"); save();
      if (cloud()) await setPage(t.slug, false);
      rerender();
    }
    const d = c("[data-decide]");
    if (d) {
      const to = d.dataset.to, id = d.dataset.decide;
      if (cloud()) {
        const res = await fetch(`/api/workspace/trust/requests/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: to }) });
        if (!res.ok) return toast((await res.json().catch(() => ({}))).error || "Couldn't update the request", "bad");
        const r = remote.requests.find((x) => x.id === id); if (r) { r.status = to; r.decided_by = session.user?.name ?? ""; }
        toast(to === "approved" ? "Approved. Email the document to the requester." : "Request denied");
      } else {
        const r = state.trustRequests.find((x) => x.id === id);
        r.status = to; r.decided_by = people().find((p) => p.id === "u4")?.name ?? "You";
        log(`${to} ${r.document_title} for ${r.company}`); save();
      }
      rerender();
    }
  });
}

function drawPreview(root) {
  const box = $("#tc-preview", root);
  if (!box) return;
  const snap = buildSnapshot();
  box.innerHTML = renderTrust(snap, { preview: true, demo: !cloud() });
  hydrate(box, { animate: true });
  bindTrust(box, snap, async () => { await new Promise((r) => setTimeout(r, 300)); });
}

async function setPage(slug, enabled) {
  const res = await fetch("/api/workspace/trust", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug, enabled }) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || "Couldn't update the public page");
  remote.page = { slug: d.slug, enabled: d.enabled };
}

async function publish(btn, rerender) {
  const t = trustCfg();
  const problems = publishProblems(t);
  if (problems.length) return toast(problems[0], "bad");
  btn.disabled = true;
  try {
    if (cloud()) await setPage(t.slug, true); // claims the address first, so a taken slug fails before anything goes live
    t.published = buildSnapshot(); t.publishedAt = Date.now(); t.enabled = true;
    log("published the Trust Center"); save();
    toast(cloud() ? "Published. Changes appear on the public page within a minute." : "Published (demo). The public page shows this browser's data.");
  } catch (x) { toast(x.message, "bad"); }
  btn.disabled = false;
  rerender();
}
