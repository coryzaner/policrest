import { state, save, log, nextId, today, session, addTask, user, ME } from "../store.js";
import { $, $$, esc, icon, pill, list, fmtDate, toast, ago } from "../ui.js";
import { api, runAI, modeBadge } from "../ai.js";
import { ring } from "../charts.js";

const DATA_TYPES = ["Public", "Internal", "Confidential", "Customer PII", "Employee PII", "Health data (PHI)", "Payment card data", "Source code", "Credentials / secrets", "Financial records"];
const CERTS = ["SOC 2 Type II", "SOC 2 Type I", "ISO 27001", "ISO 27701", "FedRAMP", "HIPAA BAA available", "PCI DSS", "None / unknown"];
const STATUSES = ["Submitted", "In review", "Needs info", "Approved", "Approved with conditions", "Rejected"];
const TONE = { Submitted: "info", "In review": "info", "Needs info": "warn", Approved: "good", "Approved with conditions": "good", Rejected: "bad" };
const RT = { Low: "good", Medium: "warn", High: "bad", Critical: "bad" };

export function render(param) {
  if (param === "new") return form();
  const r = state.cloud.find((x) => x.id === param);
  return r ? report(r) : queue();
}

// ---------- queue ----------
function queue() {
  const pending = state.cloud.filter((r) => ["Submitted", "In review", "Needs info"].includes(r.status));
  const reviewed = state.cloud.filter((r) => r.review);
  const avg = reviewed.length ? Math.round(reviewed.reduce((s, r) => s + r.review.result.risk_score, 0) / reviewed.length) : 0;
  return `
  <header class="page-head">
    <div><p class="eyebrow">Third-party risk</p><h1>Cloud app reviews</h1><p class="muted">Anyone can request a security review before adopting a cloud application. AI produces a risk assessment for the GRC team to approve.</p></div>
    <div class="head-actions"><a class="btn ai" href="#cloud/new">${icon("plus")} Request a review</a></div>
  </header>
  <section class="tier-strip">
    <div class="card tier"><span>Pending decision</span><strong>${pending.length}</strong></div>
    <div class="card tier"><span>Approved</span><strong>${state.cloud.filter((r) => r.status.startsWith("Approved")).length}</strong></div>
    <div class="card tier"><span>Rejected</span><strong>${state.cloud.filter((r) => r.status === "Rejected").length}</strong></div>
    <div class="card tier"><span>Average risk score</span><strong>${avg}</strong></div>
  </section>
  <div class="card flush"><div class="table-wrap"><table>
    <thead><tr><th>Application</th><th>Requested by</th><th>Data</th><th>AI risk</th><th>Recommendation</th><th>Status</th></tr></thead>
    <tbody>${[...state.cloud].reverse().map((r) => { const res = r.review?.result;
      return `<tr data-href="#cloud/${r.id}" tabindex="0"><td><div class="cell-title"><b>${esc(r.id)}</b><span>${esc(r.app.name)}</span></div><small class="muted">${esc(r.app.category)} · ${esc(r.app.vendor)}</small></td>
        <td>${esc(r.requester)}<br><small class="muted">${esc(r.department)} · ${fmtDate(r.submitted)}</small></td>
        <td>${r.data.types.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</td>
        <td>${res ? `${pill(`${res.overall_rating} · ${res.risk_score}`, RT[res.overall_rating])}` : `<span class="muted">Not run</span>`}</td>
        <td>${res ? esc(res.decision) : "—"}</td><td>${pill(r.status, TONE[r.status])}</td></tr>`; }).join("")}</tbody>
  </table></div></div>`;
}

// ---------- intake form ----------
const field = (id, label, attrs = "", hint = "") => `<label>${label}${hint ? ` <span class="muted">${hint}</span>` : ""}<input id="${id}" ${attrs}></label>`;
const select = (id, label, opts) => `<label>${label}<select id="${id}">${opts.map((o) => `<option>${esc(o)}</option>`).join("")}</select></label>`;
const checks = (cls, opts) => `<div class="chips">${opts.map((o) => `<label class="chip"><input type="checkbox" class="${cls}" value="${esc(o)}"><span>${esc(o)}</span></label>`).join("")}</div>`;

function form() {
  const name = session.user?.name ?? "";
  return `
  <header class="page-head">
    <div><a class="link back" href="#cloud">← All reviews</a><h1>Request a cloud app review</h1>
      <p class="muted">Tell us about the application you want to use. You'll get an AI risk assessment right away; the security team makes the final decision. Fields marked * are required.</p></div>
  </header>
  <form id="cr-form" class="intake" novalidate>
    <section class="card form-section"><div class="section-num">1</div><div><h2>About you</h2>
      <div class="form-grid">${field("f-req", "Your name *", `maxlength="120" required value="${esc(name)}"`)}${field("f-dept", "Department *", 'maxlength="80" required placeholder="e.g. Customer Success"')}</div></div></section>

    <section class="card form-section"><div class="section-num">2</div><div><h2>The application</h2>
      <div class="form-grid">${field("f-name", "Application name *", 'maxlength="120" required')}${field("f-vendor", "Vendor *", 'maxlength="120" required')}
        ${field("f-url", "Website", 'type="url" maxlength="300" placeholder="https://"')}${select("f-cat", "Category", ["SaaS collaboration", "AI tool", "CRM / sales", "HR / finance", "Developer tool", "Analytics", "File sharing / storage", "Marketing", "Infrastructure (IaaS/PaaS)", "Other"])}
        ${field("f-users", "Expected users", 'type="number" min="1" max="100000"')}${field("f-golive", "Needed by", 'type="date"')}</div>
      <label>Business purpose *<textarea id="f-purpose" maxlength="2000" required placeholder="What problem does it solve? Who will use it and how?"></textarea></label></div></section>

    <section class="card form-section"><div class="section-num">3</div><div><h2>Data</h2>
      <p class="fine muted">Which data will be stored in or processed by the app? *</p>${checks("f-data", DATA_TYPES)}
      <div class="form-grid">${select("f-volume", "Data volume", ["Low (a few records)", "Medium", "High (bulk / ongoing)"])}${field("f-hosting", "Where is data hosted?", 'maxlength="200" placeholder="e.g. US (AWS), EU, unknown"')}
        ${select("f-ai", "Does the vendor train AI models on our data?", ["Unknown", "No", "Yes", "Opt-out available"])}${field("f-retention", "Data retention / deletion", 'maxlength="500" placeholder="e.g. deleted 30 days after termination"')}</div></div></section>

    <section class="card form-section"><div class="section-num">4</div><div><h2>Access & integrations</h2>
      <div class="form-grid">${select("f-sso", "Single sign-on", ["SAML via Entra ID", "OIDC via Entra ID", "Google sign-in", "None (email + password)", "Unknown"])}${select("f-mfa", "MFA", ["Enforced by IdP", "Enforced by app", "Optional", "Not supported", "Unknown"])}
        ${select("f-scim", "Automated provisioning (SCIM)", ["Unknown", "Yes", "No"])}${field("f-admin", "Who will have admin access?", 'maxlength="300"')}</div>
      <label>Integrations with other systems<textarea id="f-integrations" rows="2" maxlength="1500" placeholder="e.g. connects to Salesforce and Microsoft 365"></textarea></label>
      ${field("f-scopes", "Permissions / OAuth scopes requested", 'maxlength="800" placeholder="e.g. Mail.Read, Files.ReadWrite.All"', "(from the consent screen)")}</div></section>

    <section class="card form-section"><div class="section-num">5</div><div><h2>Vendor security</h2>
      <p class="fine muted">Certifications or reports the vendor has</p>${checks("f-cert", CERTS)}
      <div class="form-grid">${select("f-dpa", "Data processing agreement (DPA)", ["Unknown", "Signed", "Available, not signed", "Not yet"])}${field("f-sub", "Sub-processors", 'maxlength="600" placeholder="e.g. AWS, OpenAI"')}</div>
      ${field("f-breach", "Known breaches or incidents", 'maxlength="600"')}
      <label>Anything else we should know?<textarea id="f-notes" rows="2" maxlength="2000"></textarea></label></div></section>

    <div class="submit-bar card"><div><b>${icon("sparkles", 16)} AI risk assessment</b><p class="fine muted">Submitting runs an AI review against our control library and NIST, ISO 27001 and SOC 2 expectations.</p></div>
      <button class="btn ai lg" id="cr-submit" type="submit">${icon("send")} Submit & run AI review</button></div>
    <div id="cr-out"></div>
  </form>`;
}

const v = (id) => $(`#${id}`)?.value.trim() ?? "";
const picked = (cls) => $$(`.${cls}`).filter((x) => x.checked).map((x) => x.value);

function readForm() {
  return {
    requester: v("f-req"), department: v("f-dept"),
    app: { name: v("f-name"), vendor: v("f-vendor"), url: v("f-url"), category: v("f-cat"), purpose: v("f-purpose"), users: v("f-users"), goLive: v("f-golive") },
    data: { types: picked("f-data"), volume: v("f-volume"), hosting: v("f-hosting"), aiTraining: v("f-ai"), retention: v("f-retention") },
    identity: { sso: v("f-sso"), mfa: v("f-mfa"), scim: v("f-scim"), adminAccess: v("f-admin") },
    integrations: { description: v("f-integrations"), oauthScopes: v("f-scopes") },
    vendor: { certifications: picked("f-cert"), dpa: v("f-dpa"), subprocessors: v("f-sub"), breachHistory: v("f-breach"), notes: v("f-notes") },
  };
}

async function runReview(r) {
  const { mode, result } = await api("/api/ai/cloud-review", {
    app: r.app, data: r.data, identity: r.identity, integrations: r.integrations, vendor: r.vendor,
    controlLibrary: state.controls.map((c) => ({ id: c.id, title: c.title })),
  });
  result.related_controls = result.related_controls.filter((id) => state.controls.some((c) => c.id === id));
  r.review = { mode, at: Date.now(), result };
}

// ---------- report ----------
function report(r) {
  const res = r.review?.result;
  const decided = ["Approved", "Approved with conditions", "Rejected"].includes(r.status);
  const inVendors = state.vendors.some((x) => x.name === r.app.name);
  return `
  <header class="page-head">
    <div><a class="link back" href="#cloud">← All reviews</a><br><p class="eyebrow">${esc(r.id)} · ${esc(r.app.category)}</p><h1>${esc(r.app.name)}</h1>
      <p class="muted">${esc(r.app.vendor)}${r.app.url ? ` · ${esc(r.app.url)}` : ""} · requested by ${esc(r.requester)} (${esc(r.department)}) on ${fmtDate(r.submitted)}</p></div>
    <div class="head-actions">${pill(r.status, TONE[r.status])}</div>
  </header>
  ${res ? `
  <section class="grid report-top">
    <article class="card center risk-ring r-${res.overall_rating.toLowerCase()}">${ring(res.risk_score, { label: "Risk score", sub: "out of 100", unit: "" })}
      <div class="row">${pill(`${res.overall_rating} risk`, RT[res.overall_rating])}${modeBadge(r.review.mode)}</div><p class="fine muted">Reviewed ${ago(r.review.at)} · re-review ${esc(res.review_frequency.toLowerCase())}</p></article>
    <article class="card"><div class="card-head"><h2>${icon("sparkles")} AI recommendation: ${esc(res.decision)}</h2></div><p>${esc(res.summary)}</p>
      ${res.conditions.length ? `<h4>Conditions for approval</h4><ul class="checklist">${res.conditions.map((c, i) => `<li><span>${icon("check", 14)}</span>${esc(c)}<button class="btn sm ghost" type="button" data-cond="${i}">${icon("plus", 13)} Task</button></li>`).join("")}</ul>` : ""}</article>
  </section>
  <section class="grid two-one">
    <article class="card flush"><div class="card-head pad"><h2>Risk by domain</h2></div><div class="table-wrap"><table><thead><tr><th>Domain</th><th>Rating</th><th>Finding</th></tr></thead>
      <tbody>${res.domains.map((d) => `<tr><td><b>${esc(d.domain)}</b></td><td>${pill(d.rating, RT[d.rating])}</td><td>${esc(d.finding)}</td></tr>`).join("")}</tbody></table></div></article>
    <article class="card"><div class="card-head"><h2>Mapped to</h2></div>
      <h4>Our controls</h4><p>${res.related_controls.map((c) => `<a class="tag link-tag" href="#controls/${esc(c)}">${esc(c)}</a>`).join("") || `<span class="muted">None</span>`}</p>
      <h4>Framework references</h4><p>${res.framework_references.map((f) => `<span class="tag">${esc(f)}</span>`).join("")}</p>
      ${res.vendor_questions.length ? `<h4>Questions for the vendor</h4>${list(res.vendor_questions)}<button class="btn sm" id="copy-q" type="button">Copy questions</button>` : ""}</article>
  </section>` : `<section class="card empty-ai"><p>No AI review has been run for this request yet.</p></section>`}
  <section class="card">
    <div class="card-head"><h2>Reviewer decision</h2>${r.decidedBy ? `<span class="muted fine">by ${esc(user(r.decidedBy).name)}</span>` : ""}</div>
    <div class="row">
      <button class="btn primary" type="button" data-decide="Approved">Approve</button>
      <button class="btn" type="button" data-decide="Approved with conditions">Approve with conditions</button>
      <button class="btn" type="button" data-decide="Needs info">Request more info</button>
      <button class="btn" type="button" data-decide="Rejected">Reject</button>
      <span class="spacer"></span>
      <button class="btn ghost" id="rerun" type="button">${icon("refresh")} Re-run AI review</button>
      ${decided && r.status !== "Rejected" && !inVendors ? `<button class="btn ghost" id="to-vendor" type="button">${icon("building")} Add to vendor inventory</button>` : ""}
    </div>
    <div id="rerun-out"></div>
  </section>
  <details class="card request-details"><summary><b>Submitted request details</b></summary>
    <dl class="meta">
      <dt>Purpose</dt><dd>${esc(r.app.purpose)}</dd><dt>Users</dt><dd>${esc(r.app.users || "—")} · needed by ${fmtDate(r.app.goLive)}</dd>
      <dt>Data</dt><dd>${r.data.types.map(esc).join(", ") || "—"} · volume ${esc(r.data.volume || "—")} · hosted ${esc(r.data.hosting || "unknown")}</dd>
      <dt>AI training</dt><dd>${esc(r.data.aiTraining)}</dd><dt>Retention</dt><dd>${esc(r.data.retention || "—")}</dd>
      <dt>Identity</dt><dd>SSO: ${esc(r.identity.sso)} · MFA: ${esc(r.identity.mfa)} · SCIM: ${esc(r.identity.scim)}</dd>
      <dt>Admins</dt><dd>${esc(r.identity.adminAccess || "—")}</dd><dt>Integrations</dt><dd>${esc(r.integrations.description || "—")}</dd>
      <dt>OAuth scopes</dt><dd>${esc(r.integrations.oauthScopes || "—")}</dd><dt>Certifications</dt><dd>${r.vendor.certifications.map(esc).join(", ") || "—"}</dd>
      <dt>DPA</dt><dd>${esc(r.vendor.dpa)}</dd><dt>Sub-processors</dt><dd>${esc(r.vendor.subprocessors || "—")}</dd>
      <dt>Breaches</dt><dd>${esc(r.vendor.breachHistory || "—")}</dd><dt>Notes</dt><dd>${esc(r.vendor.notes || "—")}</dd>
    </dl></details>`;
}

export function bind(root, param) {
  if (param === "new") return bindForm(root);
  const r = state.cloud.find((x) => x.id === param);
  if (!r) return;
  root.addEventListener("click", async (e) => {
    const d = e.target.closest("[data-decide]");
    if (d) {
      r.status = d.dataset.decide; r.decidedBy = ME;
      log(`marked cloud review ${r.id} ${r.app.name} as ${r.status}`); save(); toast(`${r.app.name}: ${r.status}`);
      root.dispatchEvent(new CustomEvent("rerender"));
    }
    const c = e.target.closest("[data-cond]");
    if (c) {
      const t = addTask({ title: `${r.app.name}: ${r.review.result.conditions[+c.dataset.cond]}`, controls: ["TPR-01"], priority: "High", dueInDays: 14, source: "AI" });
      save(); c.disabled = true; c.innerHTML = `${icon("check", 13)} ${t ? t.id : "Exists"}`;
    }
    if (e.target.closest("#copy-q")) {
      try { await navigator.clipboard.writeText(r.review.result.vendor_questions.map((q, i) => `${i + 1}. ${q}`).join("\n")); toast("Questions copied"); }
      catch { toast("Copy not available in this browser", "bad"); }
    }
    if (e.target.closest("#to-vendor")) {
      const res = r.review?.result;
      state.vendors.push({ id: nextId("V-", state.vendors, 2), name: r.app.name, service: r.app.category, dataAccess: r.data.types.join(", ") || "Unspecified", tier: res?.overall_rating === "Critical" ? "Critical" : res?.overall_rating === "High" ? "High" : res?.overall_rating === "Medium" ? "Moderate" : "Low",
        nextReview: new Date(Date.now() + ({ Quarterly: 90, "Semi-annual": 182, Annual: 365, Biennial: 730 }[res?.review_frequency] ?? 365) * 86400000).toISOString().slice(0, 10),
        answers: [{ question: "Do you hold a current SOC 2 Type II or ISO 27001 certification?", answer: r.vendor.certifications.join(", ") }] });
      log(`added ${r.app.name} to the vendor inventory from ${r.id}`); save(); toast("Added to vendors");
      root.dispatchEvent(new CustomEvent("rerender"));
    }
  });
  $("#rerun", root)?.addEventListener("click", (e) => runAI(e.currentTarget, $("#rerun-out", root), async () => {
    await runReview(r); if (r.status === "Submitted") r.status = "In review";
    log(`re-ran the AI review for ${r.id} ${r.app.name}`); save(); root.dispatchEvent(new CustomEvent("rerender"));
  }, "Reviewing…"));
}

function bindForm(root) {
  $("#cr-form", root).addEventListener("submit", (e) => {
    e.preventDefault();
    const f = readForm();
    const missing = [!f.requester && "your name", !f.department && "department", !f.app.name && "application name", !f.app.vendor && "vendor", !f.app.purpose && "business purpose", !f.data.types.length && "data types"].filter(Boolean);
    if (missing.length) return toast(`Please add: ${missing.join(", ")}`, "bad");
    const r = { id: nextId("CR-", state.cloud), status: "Submitted", submitted: today(), decidedBy: "", ...f, vendor: { ...f.vendor, certifications: f.vendor.certifications.length ? f.vendor.certifications : ["None / unknown"] }, review: null };
    runAI($("#cr-submit", root), $("#cr-out", root), async () => {
      await runReview(r);
      state.cloud.push(r);
      log(`requested a cloud app review: ${r.id} ${r.app.name}`, ME);
      save(); toast(`Submitted ${r.id}`);
      location.hash = `#cloud/${r.id}`;
    }, "Reviewing…");
  });
}
