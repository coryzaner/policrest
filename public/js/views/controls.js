import { FRAMEWORKS } from "../data.js";
import { state, save, log, user, today, STATUSES, evidenceFor, evidenceStatus, controlHealth, addTask, people, checksFor, ME } from "../store.js";
import { $, $$, esc, icon, pill, who, tags, list, fmtDate, openDrawer, closeDrawer, tabs, bindTabs, toast, hydrate, emptyState } from "../ui.js";
import { api, runAI, modeBadge } from "../ai.js";

const filter = { q: "", fw: "", status: "", domain: "" };
const selected = new Set();

export function render() {
  const domains = [...new Set(state.controls.map((c) => c.domain))];
  const rows = state.controls.filter((c) =>
    (!filter.q || `${c.id} ${c.title} ${c.domain} ${user(c.owner).name}`.toLowerCase().includes(filter.q.toLowerCase())) &&
    (!filter.fw || c.map[filter.fw]?.length) && (!filter.status || c.status === filter.status) && (!filter.domain || c.domain === filter.domain));
  return `
  <header class="page-head">
    <div><p class="eyebrow">Unified control library</p><h1>Controls</h1>
      <p class="muted">${state.controls.length} controls mapped to ${FRAMEWORKS.length} frameworks. Test once, satisfy every framework.</p></div>
  </header>
  <div class="toolbar">
    <label class="search">${icon("search", 16)}<input id="f-q" type="search" placeholder="Search controls, owners…" value="${esc(filter.q)}"></label>
    <select id="f-fw" aria-label="Framework"><option value="">All frameworks</option>${FRAMEWORKS.map((f) => `<option value="${f.id}" ${filter.fw === f.id ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select>
    <select id="f-domain" aria-label="Domain"><option value="">All domains</option>${domains.map((d) => `<option ${filter.domain === d ? "selected" : ""}>${esc(d)}</option>`).join("")}</select>
    <select id="f-status" aria-label="Status"><option value="">All statuses</option>${STATUSES.map((s) => `<option ${filter.status === s ? "selected" : ""}>${s}</option>`).join("")}</select>
    <span class="muted fine">${rows.length} shown</span><span class="kbd-hint">Use <kbd>j</kbd>/<kbd>k</kbd> to move through rows</span>
  </div>
  ${selected.size ? `<div class="bulk-bar"><b>${selected.size} selected</b>
    <select id="bk-status" aria-label="Set status"><option value="">Set status…</option>${STATUSES.map((s) => `<option>${s}</option>`).join("")}</select>
    <select id="bk-owner" aria-label="Assign owner"><option value="">Assign owner…</option>${people().map((u) => `<option value="${esc(u.id)}">${esc(u.name)}</option>`).join("")}</select>
    <button class="btn sm" id="bk-tasks" type="button">${icon("plus", 13)} Create tasks</button>
    <button class="btn sm ghost" id="bk-clear" type="button">Clear</button></div>` : ""}
  <div class="card flush"><div class="table-wrap"><table>
    <thead><tr><th class="sel-col"><input type="checkbox" id="sel-all" aria-label="Select all" ${rows.length && rows.every((c) => selected.has(c.id)) ? "checked" : ""}></th><th>Control</th><th>Owner</th><th>Status</th><th>Evidence</th><th>Last test</th><th class="map-col">Mappings</th></tr></thead>
    <tbody>${rows.map((c) => {
      const ev = evidenceFor(c.id), stale = ev.filter((e) => evidenceStatus(e) !== "Fresh").length, last = c.tests[0];
      return `<tr data-href="#controls/${c.id}" tabindex="0"><td class="sel-col"><input type="checkbox" data-sel="${c.id}" aria-label="Select ${c.id}" ${selected.has(c.id) ? "checked" : ""}></td>
        <td><div class="cell-title"><b>${esc(c.id)}</b><span>${esc(c.title)}</span></div><small class="muted">${esc(c.domain)} · ${esc(c.frequency)}</small></td>
        <td>${who(c.owner)}</td>
        <td>${pill(c.status)}${monitored(c.id)}${c.ai ? ` <span class="ai-mini" data-tip="AI maturity ${c.ai.maturity}/5">${icon("sparkles", 12)}${c.ai.maturity}/5</span>` : ""}</td>
        <td>${ev.length ? `${ev.length} item${ev.length > 1 ? "s" : ""}${stale ? ` <span class="tag warn">${stale} stale</span>` : ""}` : `<span class="tag bad">None</span>`}</td>
        <td>${last ? `${pill(last.result)}<br><small class="muted">${fmtDate(last.date)}</small>` : `<span class="muted">Never</span>`}</td>
        <td class="map-cell">${(filter.fw ? c.map[filter.fw] : FRAMEWORKS.flatMap((f) => c.map[f.id].slice(0, 1))).map((m) => `<span class="tag">${esc(m)}</span>`).join("")}</td></tr>`;
    }).join("") || `<tr class="empty-row"><td colspan="7">${emptyState("search", "No controls match these filters.")}</td></tr>`}</tbody>
  </table></div></div>`;
}

export function bind(root, param) {
  const ids = { "f-q": "q", "f-fw": "fw", "f-status": "status", "f-domain": "domain" };
  root.addEventListener("input", (e) => {
    if (!(e.target.id in ids)) return;
    filter[ids[e.target.id]] = e.target.value;
    const pos = e.target.selectionStart;
    root.dispatchEvent(new CustomEvent("rerender"));
    const el = $(`#${e.target.id}`);
    el?.focus();
    if (pos != null && el?.setSelectionRange) el.setSelectionRange(pos, pos);
  });
  const rerender = () => root.dispatchEvent(new CustomEvent("rerender"));
  root.addEventListener("change", (e) => {
    const box = e.target.closest("[data-sel]");
    if (box) { box.checked ? selected.add(box.dataset.sel) : selected.delete(box.dataset.sel); return rerender(); }
    if (e.target.id === "sel-all") {
      const visible = [...root.querySelectorAll("[data-sel]")].map((x) => x.dataset.sel);
      visible.forEach((id) => (e.target.checked ? selected.add(id) : selected.delete(id)));
      return rerender();
    }
    const pick = () => state.controls.filter((c) => selected.has(c.id));
    if (e.target.id === "bk-status" && e.target.value) {
      pick().forEach((c) => { c.status = e.target.value; });
      log(`set ${selected.size} controls to ${e.target.value}`); save(); toast(`Updated ${selected.size} controls`); rerender();
    }
    if (e.target.id === "bk-owner" && e.target.value) {
      pick().forEach((c) => { c.owner = e.target.value; });
      log(`assigned ${selected.size} controls to ${user(e.target.value).name}`); save(); toast(`Assigned ${selected.size} controls`); rerender();
    }
  });
  root.addEventListener("click", (e) => {
    if (e.target.closest("#bk-clear")) { selected.clear(); rerender(); }
    if (e.target.closest("#bk-tasks")) {
      let n = 0;
      for (const c of state.controls.filter((x) => selected.has(x.id))) {
        const issues = controlHealth(c);
        if (addTask({ title: `Close gaps on ${c.id} ${c.title}${issues.length ? ` (${issues.join(", ")})` : ""}`.slice(0, 200), controls: [c.id], assignee: c.owner, priority: c.status === "Not implemented" ? "High" : "Medium" })) n++;
      }
      save(); toast(n ? `Created ${n} tasks` : "Tasks already exist"); selected.clear(); rerender();
    }
  });
  if (param) openControl(param);
}

const monitored = (id) => {
  const rs = checksFor(id);
  if (!rs.length) return "";
  const fail = rs.filter((r) => r.status === "fail").length;
  return ` <span class="ai-mini ${fail ? "bad-bg" : "sp"}" data-tip="${rs.length} automated check(s): ${fail} failing">${icon("refresh", 11)} ${fail ? `${fail} failing` : "monitored"}</span>`;
};
function automatedBlock(id) {
  const rs = checksFor(id);
  if (!rs.length) return "";
  return `<section class="meta-box"><div class="meta-head"><b>${icon("refresh", 15)} Automated checks</b><a class="link" href="#connectors/${esc(rs[0].connector.id)}">Connectors</a></div>
    <ul class="ev-list">${rs.map((r) => `<li><div><b>${esc(r.def.title)}</b><small class="muted">${esc(r.connector.name)} · ${esc(r.summary)}</small></div>${pill(r.status === "pass" ? "Passing" : r.status === "fail" ? "Failing" : r.status === "na" ? "N/A" : "Error", r.status === "pass" ? "good" : r.status === "fail" ? "bad" : "neutral")}</li>`).join("")}</ul></section>`;
}

export function openControl(id) {
  const c = state.controls.find((x) => x.id === id);
  if (!c) return;
  const ev = evidenceFor(c.id);
  openDrawer(`
    <div class="drawer-head"><p class="eyebrow">${esc(c.domain)} · ${esc(c.id)}</p><h2>${esc(c.title)}</h2>
      <div class="row">${pill(c.status)}${controlHealth(c).filter((i) => i !== c.status).map((i) => `<span class="tag warn">${esc(i)}</span>`).join("")}</div></div>
    ${tabs("ctl", ["Overview", `Evidence (${ev.length})`, `Testing (${c.tests.length})`, "Frameworks"])}
    <div data-panel="ctl-0">
      <p>${esc(c.description)}</p>
      <div class="form-grid">
        <label>Status<select id="c-status">${STATUSES.map((s) => `<option ${c.status === s ? "selected" : ""}>${s}</option>`).join("")}</select></label>
        <label>Owner<select id="c-owner">${people().map((u) => `<option value="${u.id}" ${c.owner === u.id ? "selected" : ""}>${esc(u.name)} · ${esc(u.role)}</option>`).join("")}</select></label>
      </div>
      <label>Implementation notes<textarea id="c-impl" maxlength="4000" placeholder="How does this control operate? Who runs it, how often, in which system?">${esc(c.implementation)}</textarea></label>
      ${automatedBlock(c.id)}
      <div class="ai-cta"><div>${icon("sparkles")}<div><b>AI control assessment</b><p class="muted fine">Grades maturity from your notes, evidence and tests, and recommends fixes.</p></div></div>
        <button class="btn ai" id="c-assess" type="button">Assess</button></div>
      <div id="c-ai">${c.ai ? assessment(c) : ""}</div>
    </div>
    <div data-panel="ctl-1" hidden>
      ${ev.length ? `<ul class="ev-list">${ev.map((e) => `<li><div><b>${esc(e.name)}</b><small class="muted">${esc(e.type)} · ${esc(e.source)}${e.automated ? " · automated" : ""} · collected ${fmtDate(e.collected)}</small></div>${pill(evidenceStatus(e))}</li>`).join("")}</ul>` : emptyState("file", "No evidence linked yet. Link an existing item below or upload new evidence.")}
      <label>Link existing evidence<select id="c-link"><option value="">Choose evidence…</option>${state.evidence.filter((e) => !e.controls.includes(c.id)).map((e) => `<option value="${e.id}">${esc(e.id)} · ${esc(e.name)}</option>`).join("")}</select></label>
      <a class="link" href="#evidence/new">${icon("upload", 14)} Upload new evidence with AI mapping</a>
    </div>
    <div data-panel="ctl-2" hidden>
      <div class="form-grid">
        <label>Result<select id="t-result"><option>Pass</option><option>Exception</option><option>Fail</option></select></label>
        <label>Note<input id="t-note" maxlength="200" placeholder="Sample size, findings…"></label>
      </div>
      <button class="btn" id="t-add" type="button">${icon("plus")} Record test</button>
      <ul class="test-list">${c.tests.map((t) => `<li>${pill(t.result)}<span>${fmtDate(t.date)} · ${esc(user(t.tester).name)}</span><small class="muted">${esc(t.note)}</small></li>`).join("") || emptyState("clock", "Never tested. Record a test result to show the control works.")}</ul>
    </div>
    <div data-panel="ctl-3" hidden>
      <dl class="meta">${FRAMEWORKS.map((f) => `<dt>${esc(f.name)}</dt><dd>${c.map[f.id]?.length ? tags(c.map[f.id]) : `<span class="muted">Not mapped</span>`}</dd>`).join("")}</dl>
    </div>`, { onClose: () => { if (location.hash.startsWith("#controls/")) history.replaceState(null, "", "#controls"); document.dispatchEvent(new CustomEvent("app:refresh")); } });

  const body = $("#drawer-body");
  bindTabs(body, "ctl");
  $("#c-status").addEventListener("change", (e) => { c.status = e.target.value; log(`set ${c.id} to ${c.status}`); save(); toast("Status updated"); });
  $("#c-owner").addEventListener("change", (e) => { c.owner = e.target.value; log(`assigned ${c.id} to ${user(c.owner).name}`); save(); });
  $("#c-impl").addEventListener("change", (e) => { c.implementation = e.target.value; log(`updated implementation notes on ${c.id}`); save(); });
  $("#c-link").addEventListener("change", (e) => {
    const evd = state.evidence.find((x) => x.id === e.target.value);
    if (!evd) return;
    evd.controls.push(c.id); log(`linked ${evd.id} to ${c.id}`); save(); openControl(c.id); $('[data-tab="1"]').click();
  });
  $("#t-add").addEventListener("click", () => {
    c.tests.unshift({ date: today(), result: $("#t-result").value, tester: ME, note: $("#t-note").value.trim() });
    log(`recorded a ${c.tests[0].result.toLowerCase()} test on ${c.id}`); save(); toast("Test recorded"); openControl(c.id); $('[data-tab="2"]').click();
  });
  $("#c-assess").addEventListener("click", (e) => runAI(e.currentTarget, $("#c-ai"), async () => {
    const { mode, result } = await api("/api/ai/assess-control", {
      id: c.id, title: c.title, description: c.description, status: c.status, implementation: c.implementation,
      evidence: evidenceFor(c.id).map((x) => `${x.name} (${evidenceStatus(x)}, collected ${x.collected})`).concat(c.tests.slice(0, 3).map((t) => `Test ${t.date}: ${t.result} ${t.note}`)),
      mappings: FRAMEWORKS.flatMap((f) => c.map[f.id].map((m) => `${f.name} ${m}`)),
    });
    c.ai = result; c.aiMode = mode; log(`ran an AI assessment on ${c.id}`); save();
    $("#c-ai").innerHTML = assessment(c); hydrate($("#c-ai"));
  }));
  $("#c-ai").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.id === "c-apply") { c.status = c.ai.suggested_status; log(`applied AI status to ${c.id}`); save(); openControl(c.id); toast("Status updated from AI"); }
    if (b.dataset.rec != null) {
      const r = c.ai.recommendations[+b.dataset.rec];
      const t = addTask({ title: r.action, controls: [c.id], assignee: c.owner, priority: r.priority, dueInDays: { S: 7, M: 21, L: 45 }[r.effort], source: "AI" });
      save(); b.disabled = true; b.innerHTML = `${icon("check", 14)} Task ${t ? t.id : "exists"}`;
    }
  });
}

const assessment = (c) => {
  const a = c.ai;
  return `<div class="ai-result"><div class="ai-result-head"><b>AI assessment</b>${modeBadge(c.aiMode)}</div>
    <div class="maturity"><span>Maturity</span>${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= a.maturity ? "on" : ""}"></i>`).join("")}<b>${a.maturity}/5</b>${pill(a.suggested_status)}</div>
    <p>${esc(a.summary)}</p>
    <h4>Gaps</h4>${list(a.gaps)}
    <h4>Recommendations</h4>
    <ul class="recs">${a.recommendations.map((r, i) => `<li>${pill(r.priority)}<span>${esc(r.action)} <small class="muted">effort ${esc(r.effort)}</small></span><button class="btn sm" type="button" data-rec="${i}">${icon("plus", 14)} Task</button></li>`).join("")}</ul>
    <h4>Evidence to collect</h4>${list(a.evidence_to_collect)}
    ${a.suggested_status !== c.status ? `<button class="btn" id="c-apply" type="button">Apply suggested status: ${esc(a.suggested_status)}</button>` : ""}</div>`;
};

export { closeDrawer };
