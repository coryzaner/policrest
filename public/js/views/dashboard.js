import { FRAMEWORKS } from "../data.js";
import { state, session, sync, save, people, org, history, monthKey, readiness, controlsFor, evidenceStatus, riskScore, daysUntil, controlHealth } from "../store.js";
import { esc, icon, pill, who, ago, fmtDate } from "../ui.js";
import { ring, trend, stack, heatmap } from "../charts.js";

const monthLabel = (key) => new Date(`${key}-01T00:00:00`).toLocaleDateString(undefined, { month: "short" });

export function dashboard() {
  const score = readiness();
  const audit = state.audits[0];
  const openReq = audit ? audit.requests.filter((r) => r.status !== "Accepted") : [];
  const expiring = state.evidence.filter((e) => evidenceStatus(e) !== "Fresh");
  const overdue = state.tasks.filter((t) => t.status !== "Done" && daysUntil(t.due) < 0);
  const highRisks = state.risks.filter((r) => r.status === "Open" && riskScore(r) >= 10);
  const counts = { Implemented: 0, "Partially implemented": 0, "Not implemented": 0 };
  state.controls.forEach((c) => counts[c.status]++);
  const past = history().filter((h) => h.month !== monthKey(0)).slice(-6);
  const points = [...past.map((h) => ({ label: monthLabel(h.month), value: h.score })), { label: monthLabel(monthKey(0)), value: score }];
  const delta = past.length ? score - past.at(-1).score : 0;
  const attention = state.controls.map((c) => ({ c, issues: controlHealth(c) })).filter((x) => x.issues.length).sort((a, b) => b.issues.length - a.issues.length).slice(0, 5);
  const upcoming = [
    ...openReq.map((r) => ({ due: r.due, kind: "Audit request", text: `${r.id} ${r.title}`, href: `#audits/${r.id}` })),
    ...state.tasks.filter((t) => t.status !== "Done").map((t) => ({ due: t.due, kind: "Task", text: t.title, href: "#tasks" })),
    ...state.evidence.filter((e) => evidenceStatus(e) === "Expiring").map((e) => ({ due: e.expires, kind: "Evidence expires", text: e.name, href: "#evidence" })),
  ].sort((a, b) => a.due.localeCompare(b.due)).slice(0, 6);
  const a = state.assessment;

  return `
  <header class="page-head">
    <div><p class="eyebrow">${esc(org().name)} · Security program</p><h1>Good to see you, ${esc((session.user?.name ?? "Sam").split(/[\s,]+/)[0])}</h1>
      <p class="muted">${audit ? `${esc(audit.name)} fieldwork starts in <strong>${daysUntil(audit.fieldworkStart)} days</strong>. ${openReq.length} auditor requests are still open.` : `${state.controls.filter((c) => c.status === "Implemented").length} of ${state.controls.length} controls implemented.`}</p></div>
    <div class="head-actions"><a class="btn ai" href="#assessment">${icon("sparkles")} Run AI gap assessment</a></div>
  </header>

  ${gettingStarted()}
  <section class="grid hero">
    <article class="card hero-score">
      <div class="card-head"><h2>Program readiness</h2>${points.length > 1 ? pill(delta >= 0 ? `+${delta} pts this month` : `${delta} pts this month`, delta >= 0 ? "good" : "bad") : pill("Tracking starts this month", "info")}</div>
      <div class="hero-body">${ring(score, { label: "Program readiness", sub: "ready" })}
        <div class="hero-trend">${points.length > 1 ? trend(points) : `<div class="trend-empty"><p>${icon("bolt", 18)}<br><b>Your readiness trend starts here.</b><br>A point is recorded each month, so progress shows up over time.</p></div>`}</div></div>
      <p class="fine">Readiness weights each control by implementation status and discounts controls without current evidence.</p>
    </article>
    <div class="kpi-col">
      ${kpi("alert", highRisks.length, "Open high risks", "#risks", "bad")}
      ${kpi("file", expiring.length, "Evidence expired or expiring", "#evidence", "warn")}
      ${kpi("clock", overdue.length, "Overdue tasks", "#tasks", overdue.length ? "bad" : "good")}
      ${audit ? kpi("clipboard", `${audit.requests.length - openReq.length}/${audit.requests.length}`, "Audit requests accepted", "#audits", "info") : kpi("check", state.tasks.filter((t) => t.status !== "Done").length, "Open tasks", "#tasks", "info")}
    </div>
  </section>

  <section class="grid fw-grid">
    ${FRAMEWORKS.map((f) => {
      const cs = controlsFor(f.id), pct = readiness(cs);
      const ready = cs.filter((c) => !controlHealth(c).length).length;
      return `<a class="card fw-card" href="#frameworks/${f.id}">
        ${ring(pct, { size: 64, stroke: 7, label: f.name })}
        <div><h3>${esc(f.name)}</h3><p class="muted">${ready} of ${cs.length} controls audit-ready</p></div>${icon("arrow", 16)}</a>`;
    }).join("")}
  </section>

  <section class="grid two-one">
    <article class="card">
      <div class="card-head"><h2>${icon("sparkles")} AI insights</h2>${a ? `<span class="muted fine">Assessed ${ago(a.at)}</span>` : ""}</div>
      ${a ? `<p class="insight-headline">${esc(a.result.headline)}</p>
        <ul class="insight-list">${a.result.top_issues.slice(0, 3).map((i) => `<li>${pill(i.severity)}<span>${esc(i.title)}</span></li>`).join("")}</ul>
        <a class="link" href="#assessment">Open full assessment and 90-day roadmap ${icon("arrow", 14)}</a>`
      : `<div class="empty-ai"><p>Let AI review all ${state.controls.length} controls, ${state.evidence.length} evidence items and ${state.risks.length} risks the way an auditor would.</p>
        <ul class="ai-feats">${["Scores readiness for each framework", "Flags what an auditor would cite first", "Builds a 30/60/90-day roadmap you can turn into tasks", "Shows how it reached its conclusions"].map((f) => `<li>${icon("check", 15)}${f}</li>`).join("")}</ul>
        <a class="btn ai" href="#assessment">${icon("sparkles")} Run assessment</a></div>`}
    </article>
    <article class="card">
      <div class="card-head"><h2>Control status</h2><a class="link" href="#controls">All controls</a></div>
      ${stack([
        { label: "Implemented", value: counts.Implemented, tone: "good" },
        { label: "Partial", value: counts["Partially implemented"], tone: "warn" },
        { label: "Not implemented", value: counts["Not implemented"], tone: "bad" },
      ], { name: "Control status" })}
      <h3 class="sub">Needs attention</h3>
      <ul class="rows">${attention.map(({ c, issues }) => `<li><a href="#controls/${c.id}"><b>${esc(c.id)}</b> ${esc(c.title)}</a><span class="row-tags">${issues.slice(0, 2).map((i) => `<span class="tag warn">${esc(i)}</span>`).join("")}</span></li>`).join("")}</ul>
    </article>
  </section>

  <section class="grid three">
    <article class="card"><div class="card-head"><h2>Risk heatmap</h2><a class="link" href="#risks">Register</a></div>${heatmap(state.risks.filter((r) => r.status !== "Closed"))}</article>
    <article class="card"><div class="card-head"><h2>Coming up</h2></div>
      <ul class="timeline">${upcoming.map((u) => { const n = daysUntil(u.due);
        return `<li><a href="${u.href}"><span class="when ${n < 0 ? "bad" : n <= 7 ? "warn" : ""}">${n < 0 ? `${-n}d overdue` : n === 0 ? "Today" : `in ${n}d`}</span><span><small>${esc(u.kind)} · ${fmtDate(u.due)}</small>${esc(u.text)}</span></a></li>`; }).join("")}</ul></article>
    <article class="card"><div class="card-head"><h2>Activity</h2></div>
      <ul class="feed">${state.activity.slice(0, 6).map((x) => `<li>${who(x.who)}<p>${esc(x.text)}</p><time>${ago(x.at)}</time></li>`).join("")}</ul></article>
  </section>`;
}

/** Setup checklist for a new shared workspace; hidden once complete or dismissed. */
function gettingStarted() {
  if (sync.mode !== "cloud" || state.onboardingHidden) return "";
  const touched = state.controls.filter((c) => c.status !== "Not implemented" || c.implementation).length;
  const steps = [
    { done: Boolean(org().context), title: "Describe your organization", text: "One line on size, systems and goals. The AI uses it.", href: "#settings" },
    { done: people().length > 1, title: "Add control owners", text: "List the people who own controls and tasks.", href: "#settings" },
    { done: touched >= 5, title: `Update 5 controls (${Math.min(touched, 5)}/5)`, text: "Set status and implementation notes.", href: "#controls" },
    { done: state.evidence.length > 0, title: "Upload evidence", text: "AI maps each file to the controls it proves.", href: "#evidence/new" },
    { done: state.policies.length > 0, title: "Import a policy", text: "Map an existing policy to NIST, ISO, SOC 2 and CIS.", href: "#policies/import" },
    { done: Boolean(state.assessment), title: "Run the AI gap assessment", text: "Get a 30/60/90-day roadmap.", href: "#assessment" },
  ];
  const n = steps.filter((x) => x.done).length;
  if (n === steps.length) return "";
  return `<section class="card onboard"><div class="card-head"><h2>${icon("check")} Get your workspace ready</h2>
      <div class="row"><span class="muted fine">${n} of ${steps.length} done</span><span class="hbar-track onboard-bar"><span class="hbar-fill" data-w="${(n / steps.length) * 100}"></span></span>
      ${sync.role !== "auditor" ? `<button class="btn sm ghost" id="hide-onboard" type="button">Hide</button>` : ""}</div></div>
    <ol class="onboard-steps">${steps.map((x, i) => `<li class="${x.done ? "done" : ""}"><a href="${x.href}"><span class="num">${x.done ? icon("check", 13) : i + 1}</span><span><b>${esc(x.title)}</b><small>${esc(x.text)}</small></span></a></li>`).join("")}</ol></section>`;
}

export function bindDashboard(root) {
  root.querySelector("#hide-onboard")?.addEventListener("click", () => { state.onboardingHidden = true; save(); root.dispatchEvent(new CustomEvent("rerender")); });
}

const kpi = (ic, value, label, href, tone) =>
  `<a class="card kpi" href="${href}"><span class="kpi-icon ${tone}">${icon(ic)}</span><div><strong>${esc(value)}</strong><span>${esc(label)}</span></div></a>`;
