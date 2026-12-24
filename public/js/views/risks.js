import { state, save, log, nextId, riskScore, riskLevel, addTask, people, ME } from "../store.js";
import { $, esc, icon, pill, who, list, openDrawer, toast, emptyState } from "../ui.js";
import { api, runAI, modeBadge } from "../ai.js";
import { heatmap } from "../charts.js";

let cell = "";

export function render() {
  const open = state.risks.filter((r) => r.status !== "Closed");
  const rows = state.risks.filter((r) => !cell || `${r.likelihood},${r.impact}` === cell).sort((a, b) => riskScore(b) - riskScore(a));
  const inherent = open.reduce((s, r) => s + riskScore(r), 0), residual = open.reduce((s, r) => s + (r.residual ?? riskScore(r)), 0);
  return `
  <header class="page-head">
    <div><p class="eyebrow">Risk management</p><h1>Risk register</h1><p class="muted">Inherent risk = likelihood × impact. Residual reflects linked controls once they operate.</p></div>
    <div class="head-actions"><a class="btn primary" href="#risks/new">${icon("plus")} New risk</a></div>
  </header>
  <section class="grid two-one">
    <article class="card"><div class="card-head"><h2>Heatmap</h2>${cell ? `<button class="btn sm ghost" id="clear-cell" type="button">${icon("x", 14)} Clear filter</button>` : `<span class="muted fine">Click a cell to filter</span>`}</div>${heatmap(open, { selected: cell })}</article>
    <article class="card"><div class="card-head"><h2>Exposure</h2></div>
      <div class="big-stats"><div><strong>${inherent}</strong><span>Total inherent</span></div><div><strong>${residual}</strong><span>Total residual</span></div>
        <div><strong>${inherent ? Math.round((1 - residual / inherent) * 100) : 0}%</strong><span>Reduction from controls</span></div></div>
      <ul class="rows">${["Mitigate", "Transfer", "Avoid", "Accept"].map((t) => `<li><span>${t}</span><b>${state.risks.filter((r) => r.treatment === t).length}</b></li>`).join("")}</ul></article>
  </section>
  <div class="card flush"><div class="table-wrap"><table>
    <thead><tr><th>Risk</th><th>Owner</th><th>Inherent</th><th>Residual</th><th>Treatment</th><th>Status</th></tr></thead>
    <tbody>${rows.map((r) => `<tr data-href="#risks/${r.id}" tabindex="0">
      <td><div class="cell-title"><b>${esc(r.id)}</b><span>${esc(r.title)}</span></div><small class="muted">${r.controls.map(esc).join(" · ")}</small></td>
      <td>${who(r.owner)}</td><td>${pill(`${riskScore(r)} ${riskLevel(riskScore(r))}`, tone(riskScore(r)))}</td>
      <td>${pill(`${r.residual ?? riskScore(r)} ${riskLevel(r.residual ?? riskScore(r))}`, tone(r.residual ?? riskScore(r)))}</td>
      <td>${esc(r.treatment)}</td><td>${esc(r.status)}</td></tr>`).join("") || `<tr class="empty-row"><td colspan="6">${emptyState("check", "No risks in this cell.", { label: "Log a new risk", href: "#risks/new" })}</td></tr>`}</tbody>
  </table></div></div>`;
}
const tone = (n) => ({ Critical: "bad", High: "bad", Medium: "warn", Low: "good" })[riskLevel(n)];

export function bind(root, param) {
  root.addEventListener("click", (e) => {
    const c = e.target.closest("[data-cell]");
    if (c) { cell = cell === c.dataset.cell ? "" : c.dataset.cell; root.dispatchEvent(new CustomEvent("rerender")); }
    if (e.target.closest("#clear-cell")) { cell = ""; root.dispatchEvent(new CustomEvent("rerender")); }
  });
  if (param?.startsWith("cell:")) { cell = param.slice(5); root.dispatchEvent(new CustomEvent("rerender")); }
  else if (param) openRisk(param === "new" ? null : param);
}

function openRisk(id) {
  const existing = state.risks.find((x) => x.id === id);
  const r = existing ? structuredClone(existing) : { id: nextId("R-", state.risks), title: "", description: "", owner: ME, likelihood: 3, impact: 3, residual: 9, treatment: "Mitigate", status: "Open", controls: [], assets: "" };
  const scale = (n, v) => `<select id="r-${n}">${[1, 2, 3, 4, 5].map((x) => `<option ${v === x ? "selected" : ""}>${x}</option>`).join("")}</select>`;
  openDrawer(`
    <div class="drawer-head"><p class="eyebrow">${esc(r.id)}</p><h2>${existing ? esc(r.title) : "New risk"}</h2></div>
    <label>Title<input id="r-title" value="${esc(r.title)}" maxlength="200" placeholder="e.g. Phishing leads to Microsoft 365 account takeover"></label>
    <label>Scenario<textarea id="r-desc" maxlength="4000" placeholder="Threat, vulnerability and business consequence">${esc(r.description)}</textarea></label>
    <label>Affected assets<input id="r-assets" value="${esc(r.assets || "")}" maxlength="500" placeholder="e.g. Customer database, M365 tenant"></label>
    <div class="ai-cta"><div>${icon("sparkles")}<div><b>Score with AI</b><p class="muted fine">Likelihood, impact, treatment, mitigations and linked controls.</p></div></div><button class="btn ai" id="r-analyze" type="button">Analyze</button></div>
    <div id="r-ai"></div>
    <div class="form-grid three-col">
      <label>Likelihood${scale("likelihood", r.likelihood)}</label><label>Impact${scale("impact", r.impact)}</label><label>Residual (1–25)<input id="r-residual" type="number" min="1" max="25" value="${r.residual ?? 9}"></label>
      <label>Treatment<select id="r-treatment">${["Mitigate", "Transfer", "Avoid", "Accept"].map((t) => `<option ${r.treatment === t ? "selected" : ""}>${t}</option>`).join("")}</select></label>
      <label>Status<select id="r-status">${["Open", "Accepted", "Closed"].map((t) => `<option ${r.status === t ? "selected" : ""}>${t}</option>`).join("")}</select></label>
      <label>Owner<select id="r-owner">${people().map((u) => `<option value="${u.id}" ${r.owner === u.id ? "selected" : ""}>${esc(u.name)}</option>`).join("")}</select></label>
    </div>
    <h4>Linked controls</h4><p id="r-controls">${r.controls.map((c) => `<span class="tag">${esc(c)}</span>`).join("") || `<span class="muted">None</span>`}</p>
    <button class="btn primary" id="r-save" type="button">${icon("check")} Save risk</button>`, {
    onClose: () => { if (location.hash.startsWith("#risks/")) history.replaceState(null, "", "#risks"); document.dispatchEvent(new CustomEvent("app:refresh")); },
  });
  const read = () => Object.assign(r, { title: $("#r-title").value.trim(), description: $("#r-desc").value.trim(), assets: $("#r-assets").value.trim(), owner: $("#r-owner").value,
    likelihood: +$("#r-likelihood").value, impact: +$("#r-impact").value, residual: Math.min(25, Math.max(1, +$("#r-residual").value || 1)), treatment: $("#r-treatment").value, status: $("#r-status").value });
  let mitigations = [];
  $("#r-analyze").addEventListener("click", (e) => {
    read();
    if (!r.title || !r.description) return toast("Add a title and scenario first", "bad");
    runAI(e.currentTarget, $("#r-ai"), async () => {
      const { mode, result: a } = await api("/api/ai/analyze-risk", { title: r.title, description: r.description, assets: r.assets, existingControls: r.controls, controlLibrary: state.controls.map((c) => ({ id: c.id, title: c.title })) });
      $("#r-likelihood").value = a.likelihood; $("#r-impact").value = a.impact; $("#r-treatment").value = a.treatment;
      $("#r-residual").value = Math.max(1, Math.round(a.likelihood * a.impact * 0.6));
      r.controls = [...new Set([...r.controls, ...a.related_control_ids.filter((cid) => state.controls.some((c) => c.id === cid))])];
      $("#r-controls").innerHTML = r.controls.map((c) => `<span class="tag">${esc(c)}</span>`).join("") || `<span class="muted">None</span>`;
      mitigations = a.mitigations;
      $("#r-ai").innerHTML = `<div class="ai-result"><div class="ai-result-head"><b>${esc(a.category)} risk · ${a.likelihood} × ${a.impact} = ${a.likelihood * a.impact}</b>${modeBadge(mode)}</div>
        <p>${esc(a.rationale)}</p><h4>Mitigations</h4>${list(a.mitigations)}<h4>Key risk indicators</h4>${list(a.key_risk_indicators)}
        <label class="check"><input type="checkbox" id="r-tasks" checked> Create tasks for these mitigations when saving</label>
        <p class="fine muted">Scores, treatment and linked controls were filled in below.</p></div>`;
    });
  });
  $("#r-save").addEventListener("click", () => {
    read();
    if (!r.title) return toast("Title is required", "bad");
    const i = state.risks.findIndex((x) => x.id === r.id);
    if (i >= 0) state.risks[i] = r; else state.risks.push(r);
    log(`${i >= 0 ? "updated" : "added"} risk ${r.id} ${r.title}`);
    if ($("#r-tasks")?.checked) mitigations.forEach((m) => addTask({ title: m, controls: r.controls.slice(0, 2), assignee: r.owner, priority: riskScore(r) >= 12 ? "High" : "Medium", source: "AI" }));
    save(); toast("Risk saved");
    document.dispatchEvent(new CustomEvent("app:close-drawer"));
  });
}
