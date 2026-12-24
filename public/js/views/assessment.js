import { FRAMEWORKS } from "../data.js";
import { state, save, log, snapshot, nextId } from "../store.js";
import { $, $$, esc, icon, pill, tags, list, toast, ago, hydrate } from "../ui.js";
import { api, runAI, modeBadge, aiMode, aiName } from "../ai.js";
import { bars } from "../charts.js";

export function render() {
  const a = state.assessment;
  return `
  <header class="page-head">
    <div><p class="eyebrow">${icon("sparkles", 14)} AI agent</p><h1>Gap assessment</h1>
      <p class="muted">${esc(aiName())} reviews every control, evidence item, test result, risk, policy and vendor like a lead auditor, then writes an executive summary and a 90-day plan you can turn into tasks.</p></div>
  </header>
  <section class="card run-card">
    <div class="run-config">
      <div><h3>Frameworks in scope</h3><div class="chips">${FRAMEWORKS.map((f, i) =>
        `<label class="chip"><input type="checkbox" class="fw-pick" value="${esc(f.name)}" ${i < 2 ? "checked" : ""}><span>${esc(f.name)}</span></label>`).join("")}</div></div>
      <div class="run-meta"><span>${icon("shield", 15)} ${state.controls.length} controls</span><span>${icon("file", 15)} ${state.evidence.length} evidence</span><span>${icon("alert", 15)} ${state.risks.length} risks</span><span>${icon("building", 15)} ${state.vendors.length} vendors</span></div>
    </div>
    <button class="btn ai lg" id="run-assessment" type="button">${icon("sparkles")} ${a ? "Re-run assessment" : "Run assessment"}</button>
  </section>
  <div id="assessment-out">${a ? results(a) : ""}</div>`;
}

function results(a) {
  const r = a.result;
  return `
  <section class="card assess-head">
    <div class="card-head"><div class="row">${pill(r.audit_readiness)} ${modeBadge(a.mode)}</div><span class="muted fine">${esc(a.frameworks.join(", "))} · ${ago(a.at)}</span></div>
    <h2 class="assess-headline">${esc(r.headline)}</h2>
    <p>${esc(r.executive_summary)}</p>
    ${a.reasoning?.length ? `<details class="reasoning"><summary>${icon("sparkles", 14)} How the AI reached this</summary>${a.reasoning.map((t) => `<p>${esc(t)}</p>`).join("")}</details>` : ""}
  </section>
  <section class="grid two-one">
    <article class="card"><div class="card-head"><h2>Issues an auditor would flag first</h2></div>
      <ol class="issues">${r.top_issues.map((i) => `<li><div class="issue-head">${pill(i.severity)}<strong>${esc(i.title)}</strong></div>
        <p class="muted">${esc(i.why_it_matters)}</p><div>${i.control_ids.map((id) => `<a class="tag link-tag" href="#controls/${esc(id)}">${esc(id)}</a>`).join("")}</div></li>`).join("")}</ol></article>
    <article class="card"><div class="card-head"><h2>Readiness by framework</h2></div>
      ${bars(r.frameworks.map((f) => ({ label: f.framework, value: f.readiness_percent })))}
      ${r.frameworks.map((f) => `<p class="fine"><b>${esc(f.framework)}:</b> ${esc(f.commentary)}</p>`).join("")}
      <h3 class="sub">${icon("bolt", 15)} Quick wins</h3>${list(r.quick_wins)}</article>
  </section>
  <section class="card">
    <div class="card-head"><h2>90-day roadmap</h2><button class="btn" id="roadmap-tasks" type="button">${icon("plus")} Create tasks from roadmap</button></div>
    <div class="roadmap">${r.roadmap.map((p) => `<div class="phase"><h3>${esc(p.phase)}</h3>
      ${p.items.length ? p.items.map((it) => `<div class="road-item">${pill(it.priority)}<strong>${esc(it.title)}</strong><span class="muted fine">${esc(it.owner_role)}</span><div>${tags(it.control_ids)}</div></div>`).join("") : `<p class="muted">Nothing scheduled.</p>`}</div>`).join("")}</div>
  </section>`;
}

export function bind(root) {
  $("#run-assessment", root).addEventListener("click", (e) => {
    const frameworks = $$(".fw-pick", root).filter((x) => x.checked).map((x) => x.value);
    if (!frameworks.length) return toast("Pick at least one framework", "bad");
    runAI(e.currentTarget, $("#assessment-out", root), async () => {
      const { mode, result } = await api("/api/ai/gap-assessment", { frameworks, workspace: JSON.stringify(snapshot()) });
      state.assessment = { at: Date.now(), mode, frameworks, result: result.result, reasoning: result.reasoning };
      log(`ran an AI gap assessment for ${frameworks.join(", ")}`);
      save();
      $("#assessment-out", root).innerHTML = results(state.assessment);
      hydrate(root);
      bindResults(root);
    }, aiMode !== "offline" ? "Assessing… (up to a minute)" : "Assessing…");
  });
  bindResults(root);
}

function bindResults(root) {
  $("#roadmap-tasks", root)?.addEventListener("click", (e) => {
    const r = state.assessment.result;
    const offsets = { "First 30 days": 30, "Days 31-60": 60, "Days 61-90": 90 };
    let n = 0;
    for (const p of r.roadmap) for (const it of p.items) {
      if (state.tasks.some((t) => t.title === it.title)) continue;
      const due = new Date(Date.now() + offsets[p.phase] * 86400000).toISOString().slice(0, 10);
      const owner = state.controls.find((c) => c.id === it.control_ids[0])?.owner ?? "u4";
      state.tasks.push({ id: nextId("T-", state.tasks), title: it.title, controls: it.control_ids, assignee: owner, due, priority: it.priority, status: "To do", source: "AI" });
      n++;
    }
    log(`created ${n} tasks from the AI roadmap`);
    save();
    toast(n ? `Created ${n} tasks` : "Tasks already exist for every roadmap item");
    e.currentTarget.disabled = true;
    e.currentTarget.textContent = "Tasks created";
  });
}
