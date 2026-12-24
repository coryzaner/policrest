import { FRAMEWORKS } from "../data.js";
import { state, save, checkpoint, sync, session, org, user, people, readiness, controlsFor, controlHealth, evidenceStatus, riskScore, riskLevel, daysUntil, history, monthKey, automation, ME } from "../store.js";
import { esc, icon, pill, fmtDate, toast, download, csv, tags, emptyState } from "../ui.js";
import { ring, trend, bars } from "../charts.js";
import { suggestions, dismiss } from "../suggestions.js";
import { activeRules, evaluate } from "../baselines.js";
import { DEMO_AUTOMATION } from "../data.js";

let tab = null;
const defaultTab = () => (sync.role === "auditor" ? "auditor" : "work");
const firstName = () => (session.user?.name ?? user(ME).name ?? "there").split(/[\s,]+/)[0];
const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
const autoSource = () => (sync.mode === "cloud" ? automation : { ...DEMO_AUTOMATION, catalog: automation.catalog });

/** Suggestion cards; reused on the dashboard. */
export function suggestionCards(list, max = 6) {
  if (!list.length) return emptyState("check", "You're all caught up. Nothing needs your attention right now.", { label: "Review baseline violations", href: "#baseline", icon: "alert" });
  return `<div class="suggestions-grid">${list.slice(0, max).map((s) => `<article class="suggestion" data-sid="${esc(s.id)}">
      <span class="s-icon">${icon(s.icon, 17)}</span><b>${esc(s.title)}</b>
      <details><summary>Why</summary>${esc(s.why)}</details>
      <div class="s-actions">${s.apply ? `<button class="btn sm ai" type="button" data-accept="${esc(s.id)}">${esc(s.action)}</button>` : `<a class="btn sm ai" href="${esc(s.href)}">${esc(s.action)}</a>`}
        <a class="btn sm ghost" href="${esc(s.href)}">View</a><button class="btn sm ghost" type="button" data-dismiss="${esc(s.id)}">Dismiss</button></div></article>`).join("")}</div>
    ${list.length > max ? `<p class="fine muted">${list.length - max} more suggestion${list.length - max > 1 ? "s" : ""}.</p>` : ""}`;
}

/** Wires Accept / Dismiss on suggestion cards inside root. */
export function bindSuggestions(root, rerender) {
  root.addEventListener("click", (e) => {
    const a = e.target.closest("[data-accept]"), d = e.target.closest("[data-dismiss]");
    if (!a && !d) return;
    const id = (a ?? d).dataset.accept ?? (a ?? d).dataset.dismiss;
    const card = (a ?? d).closest(".suggestion");
    if (a) {
      if (sync.mode === "cloud" && sync.role === "auditor") return toast("Your role is read-only", "bad");
      const s = suggestions().find((x) => x.id === id);
      if (!s) return;
      s.apply(); dismiss(id); save(); // the change itself raises a confirmation with Undo
    } else { const undo = checkpoint(); dismiss(id); toast("Dismissed for 14 days", "good", { undo }); }
    card?.classList.add("gone");
    setTimeout(rerender, 200);
  });
}

export function render(param) {
  if (["work", "exec", "auditor"].includes(param)) tab = param;
  tab ??= defaultTab();
  return `
  <header class="home-head">
    <div><p class="eyebrow">${esc(org().name)} · ${new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
      <h1>${greeting()}, ${esc(firstName())}</h1></div>
    <nav class="seg-control no-print">${[["work", "My work"], ["exec", "Executive"], ["auditor", "Auditor portal"]].map(([k, l]) => `<button type="button" data-htab="${k}" class="${tab === k ? "active" : ""}">${l}</button>`).join("")}</nav>
  </header>
  ${tab === "work" ? myWork() : tab === "exec" ? executive() : auditor()}`;
}

// ---------- My work ----------
function myWork() {
  const mine = suggestions({ mine: true }), all = suggestions();
  const myTasks = state.tasks.filter((t) => t.status !== "Done" && t.assignee === ME).sort((a, b) => a.due.localeCompare(b.due));
  const myControls = state.controls.filter((c) => c.owner === ME).map((c) => ({ c, issues: controlHealth(c) })).filter((x) => x.issues.length);
  const myEvidence = state.evidence.filter((e) => e.owner === ME && evidenceStatus(e) !== "Fresh").sort((a, b) => a.expires.localeCompare(b.expires));
  const myRequests = (state.audits ?? []).flatMap((a) => a.requests.filter((r) => r.assignee === ME && r.status !== "Accepted"));
  const myTeam = (people().find((p) => p.id === ME)?.role ?? "").toLowerCase();
  const teamViolations = activeRules(state.baseline).flatMap((r) => evaluate(r, autoSource(), state.exceptions ?? []).open.map((v) => ({ ...v, rule: r })))
    .filter((v) => myTeam && v.team && myTeam.includes(v.team.toLowerCase().split(" ")[0]));
  const due = (d) => { const n = daysUntil(d); return `<span class="when ${n < 0 ? "bad" : n <= 7 ? "warn" : ""}">${n < 0 ? `${-n}d late` : n === 0 ? "today" : `in ${n}d`}</span>`; };
  const card = (title, count, href, body) => `<article class="card"><div class="card-head"><h2>${title} <span class="count-badge">${count}</span></h2>${href ? `<a class="link" href="${href}">All</a>` : ""}</div>${body}</article>`;
  const empty = (t, action) => emptyState("check", t, action);
  return `
  <section class="card"><div class="card-head"><h2>${icon("sparkles")} Suggested for you</h2><span class="muted fine">${mine.length ? "Based on your controls, evidence, tasks and connector results" : `Nothing assigned to you${all.length ? `, but ${all.length} for the team` : ""}`}</span></div>
    ${suggestionCards(mine.length ? mine : all)}</section>
  <section class="home-cols">
    ${card("My tasks", myTasks.length, "#tasks", myTasks.length ? `<ul class="work-list">${myTasks.slice(0, 7).map((t) => `<li>${due(t.due)}<div class="grow"><a href="#tasks">${esc(t.title)}</a><small>${pill(t.priority)} ${t.controls.map(esc).join(", ")}</small></div></li>`).join("")}</ul>` : empty("No overdue or open tasks.", { label: "Create one", href: "#tasks/new" }))}
    ${card("My controls needing attention", myControls.length, "#controls", myControls.length ? `<ul class="work-list">${myControls.slice(0, 7).map(({ c, issues }) => `<li><div class="grow"><a href="#controls/${c.id}">${esc(c.id)} ${esc(c.title)}</a><small>${issues.map(esc).join(" · ")}</small></div></li>`).join("")}</ul>` : empty("All your controls look healthy."))}
    ${card("My evidence expiring", myEvidence.length, "#evidence", myEvidence.length ? `<ul class="work-list">${myEvidence.slice(0, 7).map((e) => `<li>${due(e.expires)}<div class="grow"><a href="#evidence/${e.id}">${esc(e.name)}</a><small>Proves ${e.controls.map(esc).join(", ")}</small></div></li>`).join("")}</ul>` : empty("No evidence expiring in the next 30 days.", { label: "Upload evidence", href: "#evidence/new", icon: "upload" }))}
    ${card("Auditor requests for me", myRequests.length, "#audits", myRequests.length ? `<ul class="work-list">${myRequests.map((r) => `<li>${due(r.due)}<div class="grow"><a href="#audits/${r.id}">${esc(r.id)} ${esc(r.title)}</a><small>${pill(r.status)}</small></div></li>`).join("")}</ul>` : empty("No open requests."))}
    ${myTeam ? card(`Violations for ${esc(people().find((p) => p.id === ME)?.role ?? "my team")}`, teamViolations.length, "#baseline", teamViolations.length ? `<ul class="work-list">${teamViolations.slice(0, 7).map((v) => `<li>${pill(v.rule.severity)}<div class="grow"><a href="#baseline">${esc(v.resource)}</a><small>${esc(v.rule.statement)} · ${esc(v.source)}</small></div></li>`).join("")}</ul>` : empty("No open violations routed to your team.", { label: "View baseline", href: "#baseline", icon: "alert" })) : ""}
  </section>`;
}

// ---------- Executive ----------
function executive() {
  const score = readiness();
  const past = history().filter((h) => h.month !== monthKey(0)).slice(-6);
  const points = [...past.map((h) => ({ label: new Date(`${h.month}-01T00:00:00`).toLocaleDateString(undefined, { month: "short" }), value: h.score })), { label: new Date().toLocaleDateString(undefined, { month: "short" }), value: score }];
  const risks = [...state.risks].filter((r) => r.status !== "Closed").sort((a, b) => riskScore(b) - riskScore(a)).slice(0, 5);
  const violations = activeRules(state.baseline).flatMap((r) => evaluate(r, autoSource(), state.exceptions ?? []).open.map((v) => ({ ...v, rule: r })));
  const bySev = ["Critical", "High", "Medium", "Low"].map((s) => ({ label: s, value: violations.filter((v) => v.rule.severity === s).length }));
  const audit = (state.audits ?? [])[0];
  const overdue = state.tasks.filter((t) => t.status !== "Done" && daysUntil(t.due) < 0).length;
  const delta = past.length ? score - past.at(-1).score : null;
  return `
  <div class="report-only"><h2>${esc(org().name)}: Security & compliance board report</h2><p class="muted">Prepared ${fmtDate(new Date().toISOString().slice(0, 10))} from Policrest.</p></div>
  <div class="row no-print"><button class="btn primary" id="print-report" type="button">${icon("download")} Download board report (PDF)</button><span class="muted fine">Opens your browser's print dialog. Choose "Save as PDF".</span></div>
  <section class="exec-grid" data-gap>
    <article class="card"><div class="card-head"><h2>Program readiness</h2>${delta === null ? "" : pill(`${delta >= 0 ? "+" : ""}${delta} pts this month`, delta >= 0 ? "good" : "bad")}</div>
      <div class="hero-body">${ring(score, { label: "Program readiness", sub: "ready" })}<div class="hero-trend">${points.length > 1 ? trend(points) : `<p class="muted">Trend starts this month.</p>`}</div></div></article>
    <article class="card"><div class="card-head"><h2>Framework readiness</h2></div>${bars(FRAMEWORKS.map((f) => ({ label: f.name, value: readiness(controlsFor(f.id)) })))}</article>
  </section>
  <section class="exec-grid">
    <article class="card"><div class="card-head"><h2>Top risks</h2></div>
      ${risks.length ? `<ul class="work-list">${risks.map((r) => `<li>${pill(`${riskScore(r)} ${riskLevel(riskScore(r))}`, { Critical: "bad", High: "bad", Medium: "warn", Low: "good" }[riskLevel(riskScore(r))])}<div class="grow"><b>${esc(r.title)}</b><small>Owner ${esc(user(r.owner).name)} · ${esc(r.treatment)} · residual ${r.residual ?? riskScore(r)}</small></div></li>`).join("")}</ul>` : `<p class="muted">No open risks recorded.</p>`}</article>
    <article class="card"><div class="card-head"><h2>Open baseline violations</h2><span class="muted fine">${violations.length} total</span></div>
      ${bars(bySev, { suffix: "", max: Math.max(1, ...bySev.map((x) => x.value)) })}
      <dl class="meta"><dt>Audit</dt><dd>${audit ? `${esc(audit.name)}: ${esc(audit.phases[audit.phase])}, fieldwork ${fmtDate(audit.fieldworkStart)}` : "None scheduled"}</dd>
        <dt>Overdue tasks</dt><dd>${overdue}</dd><dt>Vendors high/critical</dt><dd>${state.vendors.filter((v) => ["High", "Critical"].includes(v.tier)).length} of ${state.vendors.length}</dd>
        <dt>Policies overdue</dt><dd>${state.policies.filter((p) => p.next && daysUntil(p.next) < 0).length} of ${state.policies.length}</dd></dl></article>
  </section>`;
}

// ---------- Auditor portal ----------
function auditor() {
  const a = (state.audits ?? [])[0];
  const evidence = [...state.evidence].sort((x, y) => x.id.localeCompare(y.id));
  return `
  <section class="card"><div class="card-head"><h2>${icon("clipboard")} ${a ? `${esc(a.name)} · ${esc(a.auditor)}` : "Audit"}</h2>
    <button class="btn sm no-print" id="export-index" type="button">${icon("download", 14)} Export evidence index (CSV)</button></div>
    ${a ? `<dl class="meta"><dt>Observation period</dt><dd>${fmtDate(a.periodStart)} – ${fmtDate(a.periodEnd)}</dd><dt>Phase</dt><dd>${esc(a.phases[a.phase])}</dd><dt>Fieldwork</dt><dd>${fmtDate(a.fieldworkStart)}</dd></dl>` : `<p class="muted">No audit set up.</p>`}
    <p class="fine muted">Read-only view for auditors: requests and responses, evidence with collection dates, and control test history.</p></section>
  ${a ? `<div class="card flush" data-gap><div class="card-head pad"><h2>Requests</h2></div><div class="table-wrap"><table><thead><tr><th>Request</th><th>Status</th><th>Response</th><th>Controls</th></tr></thead><tbody>
    ${a.requests.map((r) => `<tr><td><b>${esc(r.id)}</b> ${esc(r.title)}<br><small class="muted">Due ${fmtDate(r.due)}</small></td><td>${pill(r.status)}</td><td class="fine">${esc(r.response || "—")}</td><td>${tags(r.controls)}</td></tr>`).join("")}
  </tbody></table></div></div>` : ""}
  <div class="card flush" data-gap><div class="card-head pad"><h2>Evidence index</h2><span class="muted fine">${evidence.length} items</span></div><div class="table-wrap"><table><thead><tr><th>ID</th><th>Evidence</th><th>Controls</th><th>Collected</th><th>Valid until</th><th>Status</th></tr></thead><tbody>
    ${evidence.map((e) => `<tr><td><b>${esc(e.id)}</b></td><td>${esc(e.name)}<br><small class="muted">${esc(e.type)} · ${esc(e.source)}${e.automated ? " · automated" : ""}</small></td><td>${tags(e.controls)}</td><td>${fmtDate(e.collected)}</td><td>${fmtDate(e.expires)}</td><td>${pill(evidenceStatus(e))}</td></tr>`).join("") || `<tr class="empty-row"><td colspan="6">${emptyState("file", "No evidence yet.", { label: "Upload evidence", href: "#evidence/new", icon: "upload" })}</td></tr>`}
  </tbody></table></div></div>
  <div class="card flush" data-gap><div class="card-head pad"><h2>Control testing</h2></div><div class="table-wrap"><table><thead><tr><th>Control</th><th>Status</th><th>Tests</th><th>Latest</th></tr></thead><tbody>
    ${state.controls.map((c) => `<tr><td><b>${esc(c.id)}</b> ${esc(c.title)}</td><td>${pill(c.status)}</td><td>${c.tests.length}</td><td>${c.tests[0] ? `${pill(c.tests[0].result)} <small class="muted">${fmtDate(c.tests[0].date)}</small>` : `<span class="muted">Never</span>`}</td></tr>`).join("")}
  </tbody></table></div></div>`;
}

export function bind(root) {
  const rerender = () => root.dispatchEvent(new CustomEvent("rerender"));
  root.addEventListener("click", (e) => {
    const t = e.target.closest("[data-htab]");
    if (t) { tab = t.dataset.htab; rerender(); }
    if (e.target.closest("#print-report")) window.print();
    if (e.target.closest("#export-index")) {
      const rows = state.evidence.map((x) => [x.id, x.name, x.type, x.source, x.automated ? "Yes" : "No", x.controls.join("; "), x.collected, x.expires, evidenceStatus(x)]);
      download(`${org().name.replace(/\s+/g, "-")}-evidence-index.csv`, csv([["ID", "Evidence", "Type", "Source", "Automated", "Controls", "Collected", "Valid until", "Status"], ...rows]));
      toast("Evidence index exported");
    }
  });
  bindSuggestions(root, rerender);
}

