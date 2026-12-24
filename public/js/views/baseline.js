import { automation, loadAutomation, sync, state, save, log, addTask, people, ME, today } from "../store.js";
import { $, esc, icon, pill, toast, openDrawer, fmtDate, tags, skeleton, emptyState } from "../ui.js";
import { RULES, BASELINES, FAMILIES, activeRules, evaluate } from "../baselines.js";
import { DEMO_AUTOMATION } from "../data.js";

let tab = "rules", famFilter = "";
const picked = new Set(); // violation keys: ruleId|resource
const ST = { compliant: ["Compliant", "good"], violations: ["Violations", "bad"], "not-monitored": ["Not monitored", "neutral"], error: ["Check error", "warn"] };
const SEV = { Critical: 0, High: 1, Medium: 2, Low: 3 };

/** Live results in the shared workspace; clearly labelled sample results in the browser demo. */
const source = () => (sync.mode === "cloud" ? automation : { ...DEMO_AUTOMATION, catalog: automation.catalog });
const cfg = () => (state.baseline ??= { base: "nist-moderate", disabled: [], enabled: [] });
const policyFor = (family) => state.policies.find((p) => (p.mappings ?? []).some((m) => m.framework === "n53" && m.requirement_id.startsWith(`${family}-`)));

export function render() {
  if (!automation.loaded) return skeleton("table", 8);
  const auto = source(), rules = activeRules(cfg());
  const evals = rules.map((r) => ({ r, e: evaluate(r, auto, state.exceptions ?? []) }));
  const count = (s) => evals.filter((x) => x.e.status === s).length;
  const allViolations = evals.flatMap(({ r, e }) => e.violations.map((v) => ({ ...v, rule: r }))).sort((a, b) => (a.exception ? 1 : 0) - (b.exception ? 1 : 0) || SEV[a.rule.severity] - SEV[b.rule.severity]);
  const open = allViolations.filter((v) => !v.exception).length;
  const canEdit = sync.mode !== "cloud" || sync.role !== "auditor";
  const families = [...new Set(rules.map((r) => r.family))];
  return `
  <header class="page-head">
    <div><p class="eyebrow">Continuous compliance</p><h1>Baseline & violations</h1>
      <p class="muted">Every rule in your baseline is checked against connected systems. Violations show the resource, the NIST control and policy it breaks, and the team that owns the fix.</p></div>
    <div class="head-actions"><label class="inline-select">Baseline<select id="bl-base" ${canEdit ? "" : "disabled"}>${BASELINES.map((b) => `<option value="${b.id}" ${cfg().base === b.id ? "selected" : ""}>${esc(b.name)}</option>`).join("")}</select></label></div>
  </header>
  ${sync.mode !== "cloud" ? `<div class="callout">${icon("sparkles")}<p><b>Sample results.</b> In the demo these come from fictional Azure and Microsoft 365 data. In your shared workspace they come from your own connectors.</p></div>` : !auto.connections.length ? `<div class="callout">${icon("layers")}<p>No sources connected yet, so every rule is <b>not monitored</b>. <a class="link" href="#connectors">Connect Azure</a> to start finding violations.</p></div>` : ""}
  <section class="grid bl-stats">
    <div class="card kpi"><span class="kpi-icon bad">${icon("alert")}</span><div><strong>${open}</strong><span>Open violations</span></div></div>
    <div class="card kpi"><span class="kpi-icon good">${icon("check")}</span><div><strong>${count("compliant")}/${rules.length}</strong><span>Rules compliant</span></div></div>
    <div class="card kpi"><span class="kpi-icon warn">${icon("shield")}</span><div><strong>${count("violations")}</strong><span>Rules with violations</span></div></div>
    <div class="card kpi"><span class="kpi-icon info">${icon("layers")}</span><div><strong>${count("not-monitored")}</strong><span>Not monitored (connect a source)</span></div></div>
  </section>
  <nav class="seg-control fw-tabs"><button type="button" data-bltab="rules" class="${tab === "rules" ? "active" : ""}">Rules by NIST family</button><button type="button" data-bltab="violations" class="${tab === "violations" ? "active" : ""}">Violations <b>${open}</b></button></nav>
  ${tab === "rules" ? `
    <div class="toolbar"><select id="bl-fam" aria-label="Family"><option value="">All families</option>${families.map((f) => `<option value="${f}" ${famFilter === f ? "selected" : ""}>${f} · ${esc(FAMILIES[f])}</option>`).join("")}</select>
      ${cfg().base === "custom" ? `<span class="muted fine">Custom baseline: switch rules on or off below.</span>` : ""}</div>
    ${families.filter((f) => !famFilter || f === famFilter).map((f) => `<section class="card flush family"><div class="card-head pad"><h2>${f} · ${esc(FAMILIES[f])}</h2>
      ${(() => { const p = policyFor(f); return p ? `<a class="tag link-tag" href="#policies/${p.id}/map">${icon("book", 12)} ${esc(p.id)} ${esc(p.title)}</a>` : `<span class="tag warn">No policy mapped to ${f}</span>`; })()}</div>
      <div class="table-wrap"><table><tbody>${evals.filter(({ r }) => r.family === f).map(({ r, e }) => ruleRow(r, e)).join("")}</tbody></table></div></section>`).join("")}
    ${cfg().base === "custom" ? `<section class="card"><h2>Rules not in your baseline</h2><ul class="rows">${RULES.filter((r) => !rules.includes(r)).map((r) => `<li><span><b>${esc(r.id)}</b> ${esc(r.statement)} <span class="muted fine">${tags(r.nist)}</span></span><button class="btn sm" type="button" data-enable="${r.id}">${icon("plus", 13)} Add</button></li>`).join("") || `<li class="muted">All rules are enabled.</li>`}</ul></section>` : ""}`
  : violationsTable(allViolations, canEdit)}`;
}

function ruleRow(r, e) {
  const [label, tone] = ST[e.status];
  const custom = cfg().base === "custom";
  return `<tr class="rule-row"><td class="rule-main"><b>${esc(r.statement)}</b>
      <div class="rule-meta"><span class="muted fine">${esc(r.id)}</span> ${tags(r.nist)} <span class="muted fine">CIS ${r.cis.map(esc).join(", ")}</span></div>
      <div class="rule-sources">${e.sources.map((s) => `<span class="src ${s.connected ? (s.result?.status ?? "pending") : "off"}" data-tip="${esc(s.connected ? (s.result?.summary ?? "Not run yet") : `${s.name} not connected`)}">${esc(s.name)}</span>`).join("")}</div>
      ${e.violations.length ? `<details class="findings"><summary>${e.open.length} open${e.violations.length > e.open.length ? `, ${e.violations.length - e.open.length} excepted` : ""}</summary><ul>${e.violations.map((v) => `<li><b>${esc(v.resource)}</b> ${esc(v.detail)} <span class="muted fine">· ${esc(v.source)}</span>${v.exception ? ` <span class="tag">exception until ${fmtDate(v.exception.expires)}</span>` : ""}</li>`).join("")}</ul></details>` : ""}</td>
    <td class="rule-status">${pill(label, tone)}<br><small class="muted">${esc(r.severity)}</small></td>
    ${custom ? `<td><button class="btn sm ghost" type="button" data-disable="${r.id}">Remove</button></td>` : ""}</tr>`;
}

function violationsTable(vs, canEdit) {
  if (!vs.length) return `<section class="card">${emptyState("shield", sync.mode === "cloud" && !automation.connections.length ? "No sources connected yet, so nothing can be checked." : "No open violations. Every monitored rule passes.", sync.mode === "cloud" && !automation.connections.length ? { label: "Connect a source", href: "#connectors", icon: "layers" } : undefined)}</section>`;
  const key = (v) => `${v.rule.id}|${v.resource}`;
  const openOnes = vs.filter((v) => !v.exception);
  return `${picked.size && canEdit ? `<div class="bulk-bar"><b>${picked.size} selected</b>
      <button class="btn sm" id="bv-tasks" type="button">${icon("plus", 13)} Create tasks</button>
      <button class="btn sm" id="bv-ex" type="button">Exception for all</button>
      <button class="btn sm ghost" id="bv-clear" type="button">Clear</button></div>` : ""}
    <div class="card flush"><div class="table-wrap"><table><thead><tr>${canEdit ? `<th class="sel-col"><input type="checkbox" id="vsel-all" aria-label="Select all open" ${openOnes.length && openOnes.every((v) => picked.has(key(v))) ? "checked" : ""}></th>` : ""}<th>Resource</th><th>Rule broken</th><th>NIST</th><th>Source</th><th>Owner team</th><th>Status</th><th></th></tr></thead><tbody>
    ${vs.map((v, i) => `<tr>${canEdit ? `<td class="sel-col">${v.exception ? "" : `<input type="checkbox" data-vsel="${esc(key(v))}" aria-label="Select" ${picked.has(key(v)) ? "checked" : ""}>`}</td>` : ""}<td><b>${esc(v.resource)}</b><br><small class="muted">${esc(v.detail)}</small></td>
      <td>${esc(v.rule.statement)}<br><small class="muted">${esc(v.rule.id)} · ${esc(v.rule.severity)}</small></td>
      <td>${tags(v.rule.nist)}</td><td class="fine">${esc(v.source)}</td><td class="fine">${esc(v.team)}</td>
      <td>${v.exception ? `${pill("Exception", "info")}<br><small class="muted">until ${fmtDate(v.exception.expires)} · ${esc(v.exception.by)}</small>` : pill("Open", "bad")}</td>
      <td class="right">${canEdit && !v.exception ? `<button class="btn sm" type="button" data-vtask="${i}">${icon("plus", 13)} Task</button> <button class="btn sm ghost" type="button" data-vex="${i}">Exception</button>` : ""}</td></tr>`).join("")}
  </tbody></table></div></div>`;
}

export function bind(root) {
  if (!automation.loaded) { loadAutomation().then(() => root.dispatchEvent(new CustomEvent("rerender"))); return; }
  const rerender = () => root.dispatchEvent(new CustomEvent("rerender"));
  const current = () => {
    const auto = source();
    return activeRules(cfg()).flatMap((r) => evaluate(r, auto, state.exceptions ?? []).violations.map((v) => ({ ...v, rule: r })))
      .sort((a, b) => (a.exception ? 1 : 0) - (b.exception ? 1 : 0) || SEV[a.rule.severity] - SEV[b.rule.severity]);
  };
  root.addEventListener("change", (e) => {
    const vb = e.target.closest("[data-vsel]");
    if (vb) { vb.checked ? picked.add(vb.dataset.vsel) : picked.delete(vb.dataset.vsel); return rerender(); }
    if (e.target.id === "vsel-all") { current().filter((v) => !v.exception).forEach((v) => (e.target.checked ? picked.add(`${v.rule.id}|${v.resource}`) : picked.delete(`${v.rule.id}|${v.resource}`))); return rerender(); }
    if (e.target.id === "bl-base") { cfg().base = e.target.value; log(`set the compliance baseline to ${BASELINES.find((b) => b.id === e.target.value).name}`); save(); rerender(); }
    if (e.target.id === "bl-fam") { famFilter = e.target.value; rerender(); }
  });
  root.addEventListener("click", (e) => {
    const t = e.target.closest("[data-bltab]");
    if (t) { tab = t.dataset.bltab; rerender(); }
    const dis = e.target.closest("[data-disable]"), en = e.target.closest("[data-enable]");
    if (dis) { cfg().disabled = [...new Set([...(cfg().disabled ?? []), dis.dataset.disable])]; cfg().enabled = (cfg().enabled ?? []).filter((x) => x !== dis.dataset.disable); log(`removed rule ${dis.dataset.disable} from the custom baseline`); save(); rerender(); }
    if (en) { cfg().enabled = [...new Set([...(cfg().enabled ?? []), en.dataset.enable])]; cfg().disabled = (cfg().disabled ?? []).filter((x) => x !== en.dataset.enable); log(`added rule ${en.dataset.enable} to the custom baseline`); save(); rerender(); }
    const vt = e.target.closest("[data-vtask]");
    if (vt) {
      const v = current()[+vt.dataset.vtask];
      const owner = people().find((p) => (p.role ?? "").toLowerCase().includes((v.team.split(" ")[0] ?? "").toLowerCase()))?.id ?? ME;
      const task = addTask({ title: `Fix ${v.rule.id} on ${v.resource}: ${v.remediation || v.rule.statement}`.slice(0, 200), assignee: owner, priority: SEV[v.rule.severity] <= 1 ? "High" : "Medium", dueInDays: v.rule.severity === "Critical" ? 7 : 30, source: "AI" });
      save(); vt.disabled = true; vt.innerHTML = `${icon("check", 13)} ${task ? task.id : "Exists"}`;
    }
    if (e.target.closest("#bv-clear")) { picked.clear(); rerender(); }
    if (e.target.closest("#bv-tasks")) {
      let n = 0;
      for (const v of current().filter((x) => picked.has(`${x.rule.id}|${x.resource}`))) {
        const owner = people().find((p) => (p.role ?? "").toLowerCase().includes((v.team.split(" ")[0] ?? "").toLowerCase()))?.id ?? ME;
        if (addTask({ title: `Fix ${v.rule.id} on ${v.resource}: ${v.remediation || v.rule.statement}`.slice(0, 200), assignee: owner, priority: SEV[v.rule.severity] <= 1 ? "High" : "Medium", dueInDays: v.rule.severity === "Critical" ? 7 : 30, source: "AI" })) n++;
      }
      save(); toast(n ? `Created ${n} tasks` : "Tasks already exist"); picked.clear(); rerender();
    }
    if (e.target.closest("#bv-ex")) openBulkException(current().filter((x) => picked.has(`${x.rule.id}|${x.resource}`)), () => { picked.clear(); rerender(); });
    const vx = e.target.closest("[data-vex]");
    if (vx) openException(current()[+vx.dataset.vex], rerender);
  });
}

function openBulkException(vs, done) {
  if (!vs.length) return;
  openException({ ...vs[0], bulk: vs }, done);
}

function openException(v, done) {
  const max = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
  openDrawer(`<div class="drawer-head"><p class="eyebrow">${esc(v.rule.id)} · ${esc(v.rule.nist.join(", "))}</p><h2>Request a risk exception</h2>
      <p class="muted">For <b>${v.bulk ? `${v.bulk.length} violations` : esc(v.resource)}</b>${v.bulk ? "" : `: ${esc(v.detail)}`}. Exceptions are time-limited, recorded in the audit log and show as excepted, not compliant.</p></div>
    <label>Business justification<textarea id="ex-why" maxlength="1000" placeholder="Why this can't be fixed now, and what compensating control is in place"></textarea></label>
    <label>Expires (max 1 year)<input id="ex-until" type="date" max="${max}" value="${new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)}"></label>
    <button class="btn primary" id="ex-save" type="button">${icon("check")} Record exception</button>`, { modal: true });
  $("#ex-save").addEventListener("click", () => {
    const why = $("#ex-why").value.trim(), until = $("#ex-until").value;
    if (why.length < 10) return toast("Add a justification", "bad");
    if (!until || until > max || until < today()) return toast("Pick an expiry within the next year", "bad");
    const items = v.bulk ?? [v];
    const by = people().find((p) => p.id === ME)?.name ?? ME;
    state.exceptions = [...(state.exceptions ?? []), ...items.map((x) => ({ ruleId: x.rule.id, resource: x.resource, reason: why, expires: until, by, at: today() }))];
    log(items.length > 1 ? `recorded risk exceptions for ${items.length} violations until ${until}` : `recorded a risk exception for ${v.rule.id} on ${v.resource} until ${until}`); save();
    toast("Exception recorded"); document.dispatchEvent(new CustomEvent("app:close-drawer")); done();
  });
}
