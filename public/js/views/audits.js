import { FRAMEWORKS } from "../data.js";
import { state, save, log, user, daysUntil, evidenceFor, evidenceStatus, people } from "../store.js";
import { $, esc, icon, pill, who, list, fmtDate, openDrawer, toast, emptyState } from "../ui.js";
import { api, runAI, modeBadge } from "../ai.js";
import { stack } from "../charts.js";

const REQ_STATUSES = ["Open", "Submitted", "Needs info", "Accepted"];

function noAudit() {
  return `<header class="page-head"><div><p class="eyebrow">Audits</p><h1>No audit set up yet</h1>
    <p class="muted">Track an external audit: its timeline, observation period and the auditor's request (PBC) list.</p></div></header>
  <section class="card empty-ai"><p>Start a SOC 2 Type II audit with a six-month observation period. You can rename it and adjust dates later.</p>
    <div class="form-grid"><label>Audit firm<input id="na-firm" maxlength="120" placeholder="e.g. Independent CPA firm"></label>
      <label>Observation period starts<input id="na-start" type="date"></label></div>
    <button class="btn primary" id="na-create" type="button">${icon("plus")} Create SOC 2 Type II audit</button></section>`;
}

export function render() {
  const a = state.audits[0];
  if (!a) return noAudit();
  const fw = FRAMEWORKS.find((f) => f.id === a.framework);
  const by = Object.fromEntries(REQ_STATUSES.map((s) => [s, a.requests.filter((r) => r.status === s).length]));
  const span = new Date(a.periodEnd) - new Date(a.periodStart);
  const elapsed = Math.min(100, Math.max(0, ((Date.now() - new Date(a.periodStart)) / span) * 100));
  return `
  <header class="page-head">
    <div><p class="eyebrow">${esc(fw.full)}</p><h1>${esc(a.name)} audit</h1>
      <p class="muted">${esc(a.auditor)} · observation period ${fmtDate(a.periodStart)} – ${fmtDate(a.periodEnd)}</p></div>
  </header>
  <section class="card">
    <ol class="stepper">${a.phases.map((p, i) => `<li class="${i < a.phase ? "done" : i === a.phase ? "current" : ""}"><span>${i < a.phase ? icon("check", 14) : i + 1}</span>${esc(p)}</li>`).join("")}</ol>
    <div class="period"><div class="period-bar"><span data-w="${elapsed}"></span></div>
      <div class="period-labels"><span>Period start</span><span>${Math.round(elapsed)}% of observation period elapsed</span><span>Fieldwork ${fmtDate(a.fieldworkStart)}</span></div></div>
  </section>
  <section class="grid two-one">
    <div class="card flush"><div class="card-head pad"><h2>Auditor requests (PBC list)</h2><button class="btn sm" id="add-req" type="button">${icon("plus", 14)} Add request</button></div>
      <div class="table-wrap"><table><thead><tr><th>Request</th><th>Controls</th><th>Assignee</th><th>Due</th><th>Status</th></tr></thead>
      <tbody>${a.requests.length ? "" : `<tr class="empty-row"><td colspan="5">${emptyState("clipboard", "No requests yet. Add the items on your auditor's request list.")}</td></tr>`}${a.requests.map((r) => { const n = daysUntil(r.due);
        return `<tr data-href="#audits/${r.id}" tabindex="0"><td><div class="cell-title"><b>${esc(r.id)}</b><span>${esc(r.title)}</span></div></td>
          <td>${r.controls.map((c) => `<span class="tag">${esc(c)}</span>`).join("")}</td><td>${who(r.assignee)}</td>
          <td>${fmtDate(r.due)}${r.status !== "Accepted" && n < 0 ? `<br><span class="tag bad">${-n}d overdue</span>` : ""}</td><td>${pill(r.status)}</td></tr>`; }).join("")}</tbody></table></div></div>
    <article class="card"><div class="card-head"><h2>Request progress</h2></div>
      ${stack([{ label: "Accepted", value: by.Accepted, tone: "good" }, { label: "Submitted", value: by.Submitted, tone: "info" }, { label: "Needs info", value: by["Needs info"], tone: "warn" }, { label: "Open", value: by.Open, tone: "neutral" }], { name: "Request status" })}
      <div class="callout">${icon("sparkles")}<p>Open a request and let AI draft the response from your control notes and evidence, and flag what an auditor would push back on.</p></div>
    </article>
  </section>`;
}

export function bind(root, param) {
  root.querySelector("#na-create")?.addEventListener("click", () => {
    const start = root.querySelector("#na-start").value || new Date().toISOString().slice(0, 10);
    const plus = (days) => new Date(new Date(start).getTime() + days * 86400000).toISOString().slice(0, 10);
    state.audits.push({ id: "A-01", name: "SOC 2 Type II", framework: "soc2", auditor: root.querySelector("#na-firm").value.trim() || "Audit firm (not set)",
      periodStart: start, periodEnd: plus(182), fieldworkStart: plus(197), reportDue: plus(242),
      phases: ["Scoping", "Readiness", "Observation period", "Fieldwork", "Report"], phase: 1, requests: [] });
    log("set up a SOC 2 Type II audit"); save(); toast("Audit created");
    root.dispatchEvent(new CustomEvent("rerender"));
  });
  root.querySelector("#add-req")?.addEventListener("click", () => openNewRequest(root));
  if (param) openRequest(param);
}

function openNewRequest(root) {
  const a = state.audits[0];
  openDrawer(`<div class="drawer-head"><p class="eyebrow">${esc(a.name)}</p><h2>Add auditor request</h2></div>
    <label>Request<input id="nr-title" maxlength="200" placeholder="e.g. Quarterly user access reviews"></label>
    <label>Details from the auditor<textarea id="nr-desc" maxlength="2000"></textarea></label>
    <div class="form-grid"><label>Due<input id="nr-due" type="date"></label>
      <label>Assignee<select id="nr-assignee">${people().map((u) => `<option value="${u.id}">${esc(u.name)}</option>`).join("")}</select></label></div>
    <label>Related controls<select id="nr-controls" multiple size="6">${state.controls.map((c) => `<option value="${c.id}">${esc(c.id)} · ${esc(c.title)}</option>`).join("")}</select></label>
    <button class="btn primary" id="nr-save" type="button">${icon("check")} Add request</button>`);
  $("#nr-save").addEventListener("click", () => {
    const title = $("#nr-title").value.trim();
    if (!title) return toast("Request title is required", "bad");
    const id = `PBC-${String(a.requests.length + 1).padStart(2, "0")}`;
    a.requests.push({ id, title, description: $("#nr-desc").value.trim(), controls: [...$("#nr-controls").selectedOptions].map((o) => o.value),
      status: "Open", due: $("#nr-due").value || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10), assignee: $("#nr-assignee").value, response: "" });
    log(`added auditor request ${id} ${title}`); save(); toast(`${id} added`);
    document.dispatchEvent(new CustomEvent("app:close-drawer"));
    root.dispatchEvent(new CustomEvent("rerender"));
  });
}

function openRequest(id) {
  const a = state.audits[0];
  const r = a.requests.find((x) => x.id === id);
  if (!r) return;
  const controls = r.controls.map((cid) => state.controls.find((c) => c.id === cid)).filter(Boolean);
  const evidence = controls.flatMap((c) => evidenceFor(c.id));
  openDrawer(`
    <div class="drawer-head"><p class="eyebrow">${esc(a.name)} · ${esc(r.id)}</p><h2>${esc(r.title)}</h2><div class="row">${pill(r.status)}<span class="muted fine">Due ${fmtDate(r.due)}</span></div></div>
    <div class="quote">${esc(r.description)}</div>
    <div class="form-grid">
      <label>Status<select id="r-status">${REQ_STATUSES.map((s) => `<option ${r.status === s ? "selected" : ""}>${s}</option>`).join("")}</select></label>
      <label>Assignee<select id="r-assignee">${people().map((u) => `<option value="${u.id}" ${r.assignee === u.id ? "selected" : ""}>${esc(u.name)}</option>`).join("")}</select></label>
    </div>
    <h4>Linked controls</h4><ul class="ev-list">${controls.map((c) => `<li><a href="#controls/${c.id}"><b>${esc(c.id)}</b> ${esc(c.title)}</a>${pill(c.status)}</li>`).join("")}</ul>
    <h4>Available evidence</h4><ul class="ev-list">${evidence.map((e) => `<li><span>${esc(e.name)}</span>${pill(evidenceStatus(e))}</li>`).join("") || `<li class="muted">None linked.</li>`}</ul>
    <div class="ai-cta"><div>${icon("sparkles")}<div><b>Draft response with AI</b><p class="muted fine">Written from your control notes and evidence, with gaps to close first.</p></div></div>
      <button class="btn ai" id="r-draft" type="button">Draft</button></div>
    <div id="r-ai"></div>
    <label>Response to auditor<textarea id="r-response" rows="6" maxlength="4000">${esc(r.response)}</textarea></label>
    <button class="btn primary" id="r-submit" type="button">${icon("send")} Save & submit</button>`, {
    onClose: () => { if (location.hash.startsWith("#audits/")) history.replaceState(null, "", "#audits"); document.dispatchEvent(new CustomEvent("app:refresh")); },
  });
  $("#r-status").addEventListener("change", (e) => { r.status = e.target.value; log(`moved ${r.id} to ${r.status}`); save(); });
  $("#r-assignee").addEventListener("change", (e) => { r.assignee = e.target.value; log(`assigned ${r.id} to ${user(r.assignee).name}`); save(); });
  $("#r-submit").addEventListener("click", () => {
    r.response = $("#r-response").value.trim();
    if (!r.response) return toast("Write or draft a response first", "bad");
    if (r.status === "Open" || r.status === "Needs info") r.status = "Submitted";
    log(`submitted ${r.id} ${r.title}`); save(); toast(`${r.id} submitted`); openRequest(r.id);
  });
  $("#r-draft").addEventListener("click", (e) => runAI(e.currentTarget, $("#r-ai"), async () => {
    const { mode, result } = await api("/api/ai/draft-audit-response", {
      request: { title: r.title, description: r.description }, framework: "SOC 2",
      controls: controls.map((c) => ({ id: c.id, title: c.title, status: c.status, implementation: c.implementation.slice(0, 1500) })),
      evidence: evidence.map((x) => ({ name: x.name, collected: x.collected, expires: x.expires })),
    });
    $("#r-response").value = result.response;
    $("#r-ai").innerHTML = `<div class="ai-result"><div class="ai-result-head">${pill(result.confidence)}${modeBadge(mode)}</div>
      <p class="fine">Draft inserted into the response box below. Review before submitting.</p>
      <h4>Attach</h4>${list(result.evidence_to_attach)}
      ${result.gaps_before_submitting.length ? `<h4>Close before submitting</h4>${list(result.gaps_before_submitting)}` : ""}</div>`;
  }, "Drafting…"));
}
