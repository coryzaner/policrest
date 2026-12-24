// Customer security assessments: create, send the consent link, scan, and deliver a
// branded report (print to PDF). Demo mode shows a fictional sample assessment.
import { sync, automation, loadAutomation, today, state, save } from "../store.js";
import { $, esc, icon, pill, toast, openDrawer, emptyState, fmtDate, download, csv, hydrate } from "../ui.js";
import { api, aiName } from "../ai.js";
import { ring } from "../charts.js";
import { DEMO_AUTOMATION } from "../data.js";

const cloud = () => sync.mode === "cloud";
const AREAS = [["microsoft365", "Identity & Microsoft 365"], ["email", "Email security"], ["intune", "Devices & threat protection"], ["azure", "Azure cloud"]];
const WEIGHT = { Critical: 10, High: 6, Medium: 3, Low: 1 };
const SEV_TONE = { Critical: "bad", High: "bad", Medium: "warn", Low: "neutral" };
const ST = { pass: ["Pass", "good"], fail: ["Fail", "bad"], na: ["Not assessed", "neutral"], error: ["Error", "warn"] };
let list = null, current = null, busy = "";

function score(results) {
  const checks = Object.values(results ?? {}).flatMap((r) => r.checks ?? []);
  const scored = checks.filter((c) => c.status === "pass" || c.status === "fail");
  const total = scored.reduce((n, c) => n + (WEIGHT[c.severity] ?? 1), 0), got = scored.filter((c) => c.status === "pass").reduce((n, c) => n + (WEIGHT[c.severity] ?? 1), 0);
  const pct = total ? Math.round((got / total) * 100) : null;
  return { score: pct, grade: pct === null ? null : pct >= 90 ? "A" : pct >= 80 ? "B" : pct >= 70 ? "C" : pct >= 60 ? "D" : "F", passed: scored.filter((c) => c.status === "pass").length, failed: scored.filter((c) => c.status === "fail").length };
}

// ---------- demo sample ----------
function demoAssessment() {
  const results = {};
  for (const [id] of AREAS) {
    const def = automation.catalog.find((c) => c.id === id);
    if (!def) continue;
    results[id] = { ran_at: new Date().toISOString(), checks: def.checks.map((c) => {
      const r = DEMO_AUTOMATION.results.find((x) => x.connector === id && x.check_id === c.id);
      const swap = (t) => String(t ?? "").replace(/northwind/gi, "contoso");
      return { ...c, status: r?.status ?? "na", summary: swap(r?.summary ?? "Not assessed in the sample."), findings: (r?.findings ?? []).map((f) => ({ resource: swap(f.resource), detail: swap(f.detail) })) };
    }) };
  }
  const sc = score(results);
  // A fictional earlier scan so the sample shows "what changed": three issues were fixed since.
  const prevResults = JSON.parse(JSON.stringify(results)), flip = { "microsoft365:mfa-registered": "fail", "microsoft365:legacy-auth-blocked": "fail", "intune:disk-encryption": "fail", "azure:keyvault-network": "pass" };
  for (const [key, status] of Object.entries(flip)) { const [conn, id] = key.split(":"); const ck = prevResults[conn]?.checks.find((c) => c.id === id); if (ck) ck.status = status; }
  const prevSc = score(prevResults), ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
  return { id: "AS-SAMPLE", rescan_days: 90, has_tenant: 1, last_error: null,
    previous: { ran_at: ago(91), score: prevSc.score, grade: prevSc.grade, results: prevResults },
    history: [{ ran_at: ago(182), trigger: "manual", score: Math.max(0, prevSc.score - 14), grade: score({}).grade }, { ran_at: ago(91), trigger: "schedule", score: prevSc.score, grade: prevSc.grade }, { ran_at: ago(0), trigger: "schedule", score: sc.score, grade: sc.grade }], customer: "Contoso Retail (sample)", contact_email: "it@contoso.example", status: "consented", tenant_name: "Contoso Retail Ltd (sample)", tenant_domains: ["contoso.example", "contosoretail.example"],
    consented_by: "Ada Admin <ada@contoso.example>", consented_at: new Date(Date.now() - 86400000).toISOString(), results, score: sc.score, grade: sc.grade, scanned_at: new Date().toISOString(),
    created_at: new Date(Date.now() - 3 * 86400000).toISOString(), created_by: "admin@example.com", notes: "", summary: state.demoAssessmentSummary ?? null, demo: true };
}

async function loadList() {
  if (!cloud()) { if (!automation.loaded) await loadAutomation(); list = [demoAssessment()]; return; }
  const r = await fetch("/api/workspace/assessments"); const d = await r.json().catch(() => ({}));
  list = r.ok ? d.assessments : []; if (!r.ok) toast(d.error || "Couldn't load assessments", "bad");
}
async function loadOne(id) {
  if (!cloud()) { if (!automation.loaded) await loadAutomation(); current = demoAssessment(); return; }
  const r = await fetch(`/api/workspace/assessments/${id}`); const d = await r.json().catch(() => ({}));
  current = r.ok ? d.assessment : { error: d.error || "Not found" };
}
const refresh = () => document.dispatchEvent(new CustomEvent("app:refresh"));

// ---------- views ----------
export function render(param) {
  if (param) {
    if (!current || current.id !== param) { current = null; loadOne(param).then(refresh); return loading(); }
    return current.error ? `<div class="card">${emptyState("alert", current.error)}</div>` : report(current);
  }
  if (!list) { loadList().then(refresh); return loading(); }
  return index();
}
const loading = () => `<header class="page-head"><div><h1>Security assessments</h1></div></header><div class="card">${emptyState("clock", "Loading…")}</div>`;
const STATUS = { awaiting_consent: ["Waiting for customer", "warn"], consented: ["Ready to scan", "info"], complete: ["Delivered", "good"] };
const isDue = (a) => Boolean(a.rescan_days && a.scanned_at && Date.parse(a.scanned_at) < Date.now() - a.rescan_days * 86400000);
const scannable = (a) => Boolean(a.has_tenant) && !a.last_error;
const phase = (a) => (a.last_error ? "access" : a.status === "awaiting_consent" ? "waiting" : !a.scanned_at ? "ready" : isDue(a) ? "due" : a.status === "complete" ? "delivered" : "scanned");
const PHASES = [["waiting", "Waiting for customer", "warn"], ["ready", "Ready to scan", "info"], ["scanned", "Scanned, not delivered", "info"], ["due", "Re-scan due", "warn"], ["access", "Access problem", "bad"], ["delivered", "Delivered", "good"]];
let filter = "", runAllState = null;

function index() {
  return `<header class="page-head">
    <div><p class="eyebrow">${icon("shield", 13)} Customer assessments</p><h1>Security assessments</h1>
      <p class="muted">Microsoft 365, Entra, Intune, Defender and Azure assessments for customers. The customer's admin grants read-only access with one link; you scan, review and deliver a branded report.</p></div>
    ${cloud() ? `<div class="head-actions">
      ${list.some(scannable) ? `<button class="btn" id="as-runall" type="button" ${runAllState ? "disabled" : ""}>${runAllState ? `<span class="spinner"></span>${esc(runAllState)}` : `${icon("refresh", 14)} Re-scan all (${list.filter(scannable).length})`}</button>` : ""}
      <button class="btn primary" id="as-new" type="button">${icon("plus")} New assessment</button></div>` : ""}
  </header>
  ${list.length ? `<div class="as-board" role="group" aria-label="Filter by status">${PHASES.map(([k, label, tone]) => { const n = list.filter((a) => phase(a) === k).length; return `<button type="button" class="as-chip ${tone} ${filter === k ? "on" : ""}" data-phase="${k}" aria-pressed="${filter === k}" ${n ? "" : "disabled"}><b>${n}</b>${label}</button>`; }).join("")}</div>` : ""}
  ${list.some((a) => a.last_error) ? `<div class="callout bad">${icon("alert")}<p><b>${list.filter((a) => a.last_error).length} customer${list.filter((a) => a.last_error).length === 1 ? "" : "s"} removed or changed access.</b> Open the assessment and send a new link; earlier results are kept.</p></div>` : ""}
  ${!cloud() ? `<div class="callout">${icon("sparkles")}<p><b>Sample.</b> Contoso Retail is fictional, built from demo data. Sign in with Microsoft to run real assessments for your customers.</p></div>` : ""}
  ${list.length ? `<div class="card flush"><div class="table-wrap"><table><thead><tr><th>Customer</th><th>Status</th><th>Tenant</th><th>Grade</th><th>Last scan</th><th>Re-scan</th></tr></thead><tbody>
    ${list.filter((a) => !filter || phase(a) === filter).map((a) => `<tr data-href="#assessments/${esc(a.id)}" tabindex="0"><td><b>${esc(a.customer)}</b><br><small class="muted">${esc(a.contact_email || "")}</small></td>
      <td>${a.last_error ? pill("Access problem", "bad") : isDue(a) ? pill("Re-scan due", "warn") : pill(...(STATUS[a.status] ?? [a.status, "neutral"]))}</td><td>${esc(a.tenant_name || "—")}</td>
      <td>${a.grade ? `<span class="as-grade g-${esc(a.grade)}">${esc(a.grade)}</span> <small class="muted">${a.score}/100</small>` : "—"}</td><td>${a.scanned_at ? fmtDate(String(a.scanned_at).slice(0, 10)) : "—"}</td><td>${a.rescan_days ? `every ${a.rescan_days} days` : `<span class="muted">off</span>`}</td></tr>`).join("")}
  </tbody></table></div></div>` : `<div class="card">${emptyState("shield", "No assessments yet. Create one and send the link to your customer's IT admin.", { label: "New assessment", id: "as-new-empty" })}</div>`}`;
}

function report(a) {
  const sc = score(a.results), s = a.summary;
  const checks = AREAS.flatMap(([id]) => a.results?.[id]?.checks ?? []);
  const failed = checks.filter((c) => c.status === "fail").sort((x, y) => (WEIGHT[y.severity] ?? 0) - (WEIGHT[x.severity] ?? 0));
  const steps = [["Link sent", true], ["Access granted", a.status !== "awaiting_consent"], ["Scanned", Boolean(a.scanned_at)], ["Delivered", a.status === "complete"]];
  return `
  <div class="no-print">
    <p class="eyebrow"><a class="link" href="#assessments">${icon("arrow", 13)} Assessments</a></p>
    <div class="as-steps">${steps.map(([l, ok], i) => `<span class="${ok ? "ok" : ""}"><i>${ok ? icon("check", 12) : i + 1}</i>${l}</span>`).join("")}</div>
    <div class="toolbar as-toolbar">
      ${a.status === "awaiting_consent" || a.last_error ? `<button class="btn primary" id="as-link" type="button">${icon("send", 14)} ${a.last_error ? "Get new customer link" : "Get customer link"}</button>` : ""}
      ${a.status !== "awaiting_consent" && !a.last_error ? `<button class="btn ${a.scanned_at ? "" : "primary"}" id="as-scan" type="button" ${busy ? "disabled" : ""}>${busy ? `<span class="spinner"></span>${esc(busy)}` : `${icon("refresh", 14)} ${a.scanned_at ? "Re-scan" : "Run assessment"}`}</button>` : ""}
      ${a.scanned_at ? `<button class="btn ai" id="as-ai" type="button">${icon("sparkles", 14)} ${s ? "Rewrite" : "Write"} summary</button>
        <button class="btn" id="as-edit" type="button">Edit summary</button>
        <button class="btn primary" id="as-pdf" type="button">${icon("download", 14)} Download PDF</button>
        <button class="btn ghost" id="as-csv" type="button">CSV</button>` : ""}
      ${cloud() && a.scanned_at && a.status !== "complete" ? `<button class="btn ghost" id="as-final" type="button">Mark delivered</button>` : ""}
      ${a.has_tenant ? `<label class="as-sched">Re-scan <select id="as-sched" ${a.demo ? "disabled" : ""}>${[[0, "off"], [30, "monthly"], [90, "quarterly"], [180, "every 6 months"]].map(([v, l]) => `<option value="${v}" ${Number(a.rescan_days || 0) === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>` : ""}
      ${cloud() ? `<button class="btn ghost" id="as-del" type="button">Delete</button>` : ""}
    </div>
    ${a.last_error ? `<div class="callout bad">${icon("alert")}<p><b>We can no longer sign in to ${esc(a.tenant_name || a.customer)}.</b> The customer may have removed the app or revoked consent (${esc(a.last_error.slice(0, 160))}). Results from ${a.scanned_at ? fmtDate(String(a.scanned_at).slice(0, 10)) : "the last scan"} are kept. Send them a new link to restore access; scheduled re-scans resume once they approve.</p></div>` : ""}
    ${a.rescan_days && a.scanned_at && !a.last_error ? `<p class="fine muted">${icon("clock", 12)} Next automatic re-scan around ${fmtDate(new Date(Date.parse(a.scanned_at) + a.rescan_days * 86400000).toISOString().slice(0, 10))}.</p>` : ""}
    ${a.status === "awaiting_consent" ? `<div class="callout">${icon("clock")}<p>Waiting for <b>${esc(a.customer)}</b>'s administrator to open the link and grant read-only access. Link expires ${a.linkExpires ? fmtDate(a.linkExpires.slice(0, 10)) : "in 30 days"}.</p></div>` : ""}
    ${a.tenant_name && !a.scanned_at ? `<div class="callout">${icon("check")}<p>Access granted by ${esc(a.consented_by || "the customer's admin")} for <b>${esc(a.tenant_name)}</b> (${esc((a.tenant_domains ?? []).slice(0, 3).join(", "))}). Confirm this is the right organization, then run the assessment.</p></div>` : ""}
  </div>
  ${a.scanned_at ? `<article class="as-report">
    <header class="as-cover">
      <div class="as-brand"><img src="/favicon.svg" alt="" width="34" height="34"><div><b>Policrest</b><small>Microsoft 365 &amp; Azure security assessment</small></div></div>
      <h1>${esc(a.customer)}</h1>
      <p class="muted">Tenant: ${esc(a.tenant_name || "")}${a.tenant_domains?.length ? ` · ${esc(a.tenant_domains.slice(0, 3).join(", "))}` : ""} · Assessed ${fmtDate(String(a.scanned_at).slice(0, 10))}${a.demo ? " · sample data" : ""}</p>
    </header>
    <section class="as-score">
      ${ring(sc.score ?? 0, { size: 150, stroke: 14, label: "Security score", sub: `grade ${sc.grade ?? "—"}`, unit: "", tone: (sc.score ?? 0) >= 80 ? "good" : (sc.score ?? 0) >= 60 ? "warn" : "bad" })}
      <div class="as-counts"><div><b class="bad-text">${failed.filter((c) => c.severity === "Critical").length}</b><span>critical</span></div><div><b class="bad-text">${failed.filter((c) => c.severity === "High").length}</b><span>high</span></div>
        <div><b class="warn-text">${failed.filter((c) => c.severity === "Medium" || c.severity === "Low").length}</b><span>medium / low</span></div><div><b class="good-text">${sc.passed}</b><span>passed</span></div></div>
    </section>
    ${changes(a)}
    <section class="as-sec"><h2>Executive summary</h2>${s ? `<p class="as-headline">${esc(s.headline)}</p>${s.summary.split(/\n\n+/).map((p) => `<p>${esc(p)}</p>`).join("")}
      ${s.priorities?.length ? `<h3>Top priorities</h3><ol class="as-prio">${s.priorities.map((p) => `<li><b>${esc(p.title)}</b> <span class="tag">effort: ${esc(p.effort)}</span><br><span class="muted">${esc(p.why)}</span></li>`).join("")}</ol>` : ""}
      ${s.strengths?.length ? `<h3>Already in good shape</h3><ul class="bullets">${s.strengths.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}`
      : `<p class="muted no-print">Click "Write summary" to draft it with ${esc(aiName())}, then edit before sending.</p>`}</section>
    ${AREAS.map(([id, label]) => { const r = a.results?.[id]; if (!r) return ""; return `<section class="as-sec"><h2>${esc(label)}</h2>${r.error ? `<p class="muted">${esc(r.error)}</p>` : ""}
      ${r.checks.filter((c) => !(r.error && c.status === "na")).map((c) => `<div class="as-check ${c.status}"><div class="as-check-head">${pill(...ST[c.status] ?? [c.status, "neutral"])}${c.status === "fail" ? pill(c.severity, SEV_TONE[c.severity]) : ""}<b>${esc(c.title)}</b></div>
        <p class="muted">${esc(c.summary)}</p>
        ${c.status === "fail" && c.findings?.length ? `<ul class="as-findings">${c.findings.slice(0, 10).map((f) => `<li><b>${esc(f.resource)}</b> ${esc(f.detail)}</li>`).join("")}${c.findings.length > 10 ? `<li class="muted">and ${c.findings.length - 10} more (see CSV)</li>` : ""}</ul>` : ""}
        ${c.status === "fail" ? `<p class="as-fix"><b>How to fix:</b> ${esc(c.remediation)}</p>` : ""}
        <p class="as-refs">${(c.references ?? []).map(esc).join(" · ")}</p></div>`).join("")}</section>`; }).join("")}
    <section class="as-sec as-appendix"><h2>Scope and method</h2>
      <p>Automated, read-only review of Microsoft Entra ID, Microsoft 365, Intune, Microsoft Defender and Azure configuration using Microsoft Graph and Azure Resource Graph with permissions granted by ${esc(a.consented_by || "the customer's administrator")}. Checks map to CIS Benchmarks, NIST SP 800-53, ISO 27001 and SOC 2. "Not assessed" means the feature isn't licensed or wasn't shared. No changes were made and no email, files or chats were accessed.</p>
      <p><b>Next steps:</b> Implement these fixes and re-assess to confirm. This report reflects configuration at the time of the scan and is not a certification or penetration test.</p></section>
  </article>` : ""}`;
}

// ---------- actions ----------
async function call(path, init = {}) {
  const r = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(init.headers ?? {}) } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Request failed (${r.status})`);
  return d;
}
function showLink(a, link) {
  const subject = `Your Microsoft 365 & Azure security assessment: one quick step`;
  const body = `Hi,\n\nTo start your security assessment, please ask a Global Administrator to open this secure link and approve read-only access (about 2 minutes):\n\n${link}\n\nWe can't change anything in your environment, and we never access email, files or chats. You can remove access at any time.\n\nThanks,\nPolicrest`;
  openDrawer(`<div class="drawer-head"><h2>Send this link to ${esc(a.customer)}</h2><p class="muted">It works for 30 days and only for one organization. Creating a new link revokes this one.</p></div>
    <label>Customer link<input readonly value="${esc(link)}" id="as-linkval"></label>
    <div class="row"><button class="btn sm" id="as-copy" type="button">Copy link</button><a class="btn sm primary" href="mailto:${esc(encodeURIComponent(a.contact_email || ""))}?subject=${esc(encodeURIComponent(subject))}&body=${esc(encodeURIComponent(body))}">${icon("send", 13)} Email it</a></div>
    <h4>Email text</h4><pre class="code">${esc(body)}</pre>`, { modal: true });
  $("#as-copy").addEventListener("click", () => navigator.clipboard?.writeText(link).then(() => toast("Link copied"), () => toast("Copy the link manually", "bad")));
}

function openNew() {
  openDrawer(`<div class="drawer-head"><h2>New security assessment</h2><p class="muted">You'll get a private link for the customer's IT administrator.</p></div>
    <label>Customer<input id="an-customer" maxlength="160" placeholder="Contoso Ltd"></label>
    <label>Customer contact email <span class="muted">(optional)</span><input id="an-email" maxlength="200" type="email" placeholder="it@contoso.com"></label>
    <label>Internal notes <span class="muted">(optional)</span><textarea id="an-notes" rows="2" maxlength="2000" placeholder="Order #, price, scope…"></textarea></label>
    <button class="btn primary" id="an-create" type="button">${icon("check")} Create and get link</button>`, { modal: true });
  $("#an-create").addEventListener("click", async (e) => {
    const customer = $("#an-customer").value.trim();
    if (customer.length < 2) return toast("Enter the customer's name", "bad");
    e.currentTarget.disabled = true;
    try {
      const d = await call("/api/workspace/assessments", { method: "POST", body: JSON.stringify({ customer, contactEmail: $("#an-email").value.trim(), notes: $("#an-notes").value }) });
      list = null; current = null;
      location.hash = `#assessments/${d.id}`;
      setTimeout(() => showLink({ customer, contact_email: $("#an-email")?.value ?? "" }, d.link), 300);
    } catch (x) { toast(x.message, "bad"); e.currentTarget.disabled = false; }
  });
}

async function scan(a) {
  try {
    for (const [id, label] of AREAS) {
      busy = `Scanning ${label}…`; refresh();
      const r = await call(`/api/workspace/assessments/${a.id}/run?connector=${id}`, { method: "POST" });
      if (r.accessError) throw new Error(`Access to ${a.tenant_name || a.customer} was refused. Send them a new link.`);
      if (r.error) toast(`${label}: ${r.error}`, "bad");
    }
    await call(`/api/workspace/assessments/${a.id}/snapshot`, { method: "POST" });
    await loadOne(a.id); list = null;
    toast(`Scan complete: grade ${current.grade ?? "—"}`);
  } catch (x) { toast(x.message, "bad"); await loadOne(a.id); }
  busy = ""; refresh();
}

async function runAll() {
  const targets = list.filter(scannable);
  if (!targets.length || !confirm(`Re-scan ${targets.length} customer${targets.length === 1 ? "" : "s"} now? Each takes about a minute.`)) return;
  let done = 0, refused = 0;
  for (const a of targets) {
    runAllState = `${a.customer} (${done + 1}/${targets.length})…`; refresh();
    try {
      let lost = false;
      for (const [id] of AREAS) { const r = await call(`/api/workspace/assessments/${a.id}/run?connector=${id}`, { method: "POST" }); if (r.accessError) { lost = true; break; } }
      if (lost) refused++; else await call(`/api/workspace/assessments/${a.id}/snapshot`, { method: "POST" });
    } catch (x) { toast(`${a.customer}: ${x.message}`, "bad"); }
    done++;
  }
  runAllState = null; await loadList();
  toast(`Re-scanned ${done - refused} of ${targets.length}${refused ? `; ${refused} lost access` : ""}`, refused ? "bad" : undefined);
  refresh();
}

/** Compares this scan with the previous completed one. */
function changes(a) {
  const prev = a.previous;
  if (!prev?.results) return "";
  const before = new Map(Object.entries(prev.results).flatMap(([conn, r]) => (r.checks ?? []).map((c) => [`${conn}:${c.id}`, c.status])));
  const fixed = [], regressed = [], newly = [];
  for (const [conn, label] of AREAS) for (const c of a.results?.[conn]?.checks ?? []) {
    const was = before.get(`${conn}:${c.id}`);
    if (was === "fail" && c.status === "pass") fixed.push([label, c]);
    else if (was === "pass" && c.status === "fail") regressed.push([label, c]);
    else if (was === undefined && c.status === "fail") newly.push([label, c]);
  }
  const now = score(a.results).score ?? 0, delta = prev.score === null ? null : now - prev.score;
  const li = ([label, c]) => `<li><b>${esc(c.title)}</b> <span class="muted">${esc(label)}${c.status === "fail" ? ` · ${esc(c.severity)}` : ""}</span></li>`;
  const hist = (a.history ?? []).filter((h) => h.score !== null);
  return `<section class="as-sec as-changes"><h2>What changed since ${fmtDate(String(prev.ran_at).slice(0, 10))}</h2>
    <div class="as-delta"><div><b class="${delta > 0 ? "good-text" : delta < 0 ? "bad-text" : ""}">${delta === null ? "—" : `${delta > 0 ? "+" : ""}${delta}`}</b><span>score (${prev.score ?? "—"} → ${now})</span></div>
      <div><b class="good-text">${fixed.length}</b><span>fixed</span></div><div><b class="${regressed.length ? "bad-text" : ""}">${regressed.length}</b><span>new issues</span></div>
      ${hist.length > 1 ? `<div class="as-spark" aria-label="Score history">${hist.map((h) => `<i data-h="${Math.max(6, h.score)}" title="${esc(fmtDate(String(h.ran_at).slice(0, 10)))}: ${h.score}"></i>`).join("")}<span>history</span></div>` : ""}</div>
    ${fixed.length ? `<h3>Fixed</h3><ul class="as-chg good">${fixed.map(li).join("")}</ul>` : ""}
    ${regressed.length ? `<h3>New issues</h3><ul class="as-chg bad">${regressed.map(li).join("")}</ul>` : ""}
    ${newly.length ? `<h3>Newly checked</h3><p class="muted">${newly.length} check${newly.length === 1 ? "" : "s"} added since the last assessment found issues: ${newly.slice(0, 6).map(([, c]) => esc(c.title)).join("; ")}${newly.length > 6 ? "…" : ""}.</p>` : ""}
    ${!fixed.length && !regressed.length && !newly.length ? `<p class="muted">No changes in results since the previous assessment.</p>` : ""}
  </section>`;
}

async function writeSummary(a) {
  const checks = AREAS.flatMap(([id, area]) => (a.results?.[id]?.checks ?? []).map((c) => ({ area, title: c.title, severity: c.severity, status: c.status, summary: c.summary.slice(0, 400) })));
  const sc = score(a.results);
  busy = "Writing summary…"; refresh();
  try {
    const res = await api("/api/ai/assessment-summary", { customer: a.customer, score: sc.score, grade: sc.grade, checks: checks.slice(0, 40) });
    await saveSummary(a, res.result);
    toast(res.mode === "offline" ? "Drafted with rules. Edit before sending." : "Summary drafted. Review and edit before sending.");
  } catch (x) { toast(x.message, "bad"); }
  busy = ""; refresh();
}
async function saveSummary(a, summary) {
  a.summary = summary;
  if (a.demo) { state.demoAssessmentSummary = summary; save(); return; }
  await call(`/api/workspace/assessments/${a.id}`, { method: "PATCH", body: JSON.stringify({ summary: JSON.stringify(summary) }) });
}
function editSummary(a) {
  const s = a.summary ?? { headline: "", summary: "", priorities: [], strengths: [] };
  openDrawer(`<div class="drawer-head"><h2>Edit executive summary</h2></div>
    <label>Headline<input id="es-h" maxlength="300" value="${esc(s.headline)}"></label>
    <label>Summary<textarea id="es-s" rows="8" maxlength="4000">${esc(s.summary)}</textarea></label>
    <label>Top priorities <span class="muted">(one per line: title | why)</span><textarea id="es-p" rows="6">${esc((s.priorities ?? []).map((p) => `${p.title} | ${p.why}`).join("\n"))}</textarea></label>
    <label>Strengths <span class="muted">(one per line)</span><textarea id="es-st" rows="4">${esc((s.strengths ?? []).join("\n"))}</textarea></label>
    <button class="btn primary" id="es-save" type="button">${icon("check")} Save</button>`, { modal: true });
  $("#es-save").addEventListener("click", async () => {
    const lines = (v) => v.split("\n").map((x) => x.trim()).filter(Boolean);
    const next = { headline: $("#es-h").value.trim(), summary: $("#es-s").value.trim(),
      priorities: lines($("#es-p").value).slice(0, 8).map((l) => { const [t, ...w] = l.split("|"); const old = (s.priorities ?? []).find((p) => p.title === t.trim()); return { title: t.trim(), why: w.join("|").trim(), effort: old?.effort ?? "Medium" }; }),
      strengths: lines($("#es-st").value).slice(0, 8) };
    try { await saveSummary(a, next); toast("Summary saved"); document.dispatchEvent(new CustomEvent("app:close-drawer")); refresh(); } catch (x) { toast(x.message, "bad"); }
  });
}

export function bind(root, param) {
  hydrate(root);
  root.querySelector("#as-sched")?.addEventListener("change", async (e) => {
    const a = current, v = Number(e.target.value);
    try { await call(`/api/workspace/assessments/${a.id}`, { method: "PATCH", body: JSON.stringify({ rescanDays: v }) }); a.rescan_days = v || null; list = null; toast(v ? `Re-scans every ${v} days` : "Automatic re-scans off"); refresh(); }
    catch (x) { toast(x.message, "bad"); e.target.value = String(a.rescan_days || 0); }
  });
  root.addEventListener("click", async (e) => {
    const c = (s) => e.target.closest(s);
    if (c("#as-new, #as-new-empty")) openNew();
    const chip = c(".as-chip[data-phase]");
    if (chip) { filter = filter === chip.dataset.phase ? "" : chip.dataset.phase; refresh(); return; }
    if (c("#as-runall")) return runAll();
    const a = current;
    if (!param || !a) return;
    if (c("#as-link")) { try { const d = await call(`/api/workspace/assessments/${a.id}/link`, { method: "POST" }); showLink(a, d.link); } catch (x) { toast(x.message, "bad"); } }
    if (c("#as-scan")) { if (a.demo) return toast("The sample can't be re-scanned. Sign in to assess a real customer.", "bad"); scan(a); }
    if (c("#as-ai")) writeSummary(a);
    if (c("#as-edit")) editSummary(a);
    if (c("#as-pdf")) { document.title = `${a.customer} - Security assessment`; window.print(); }
    if (c("#as-csv")) {
      const rows = AREAS.flatMap(([id, area]) => (a.results?.[id]?.checks ?? []).flatMap((ck) => (ck.status === "fail" && ck.findings?.length ? ck.findings : [{ resource: "", detail: "" }]).map((f) => [area, ck.title, ck.status, ck.severity, ck.summary, f.resource, f.detail, ck.status === "fail" ? ck.remediation : "", (ck.references ?? []).join("; ")])));
      download(`${a.customer.replace(/[^\w.-]+/g, "-")}-assessment-${today()}.csv`, csv([["Area", "Check", "Result", "Severity", "Summary", "Resource", "Finding", "How to fix", "References"], ...rows]));
    }
    if (c("#as-final")) { if (!confirm("Mark as delivered? The customer link closes; the report stays here.")) return; try { await call(`/api/workspace/assessments/${a.id}/finalize`, { method: "POST" }); await loadOne(a.id); list = null; toast("Marked delivered"); refresh(); } catch (x) { toast(x.message, "bad"); } }
    if (c("#as-del")) {
      if (!confirm(`Delete the ${a.customer} assessment and all its results? This can't be undone.`)) return;
      try { await call(`/api/workspace/assessments/${a.id}`, { method: "DELETE" }); list = null; current = null; location.hash = "#assessments"; toast("Assessment deleted"); } catch (x) { toast(x.message, "bad"); }
    }
  });
}
