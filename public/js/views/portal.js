// Employee portal ("My security"): accept policies and complete security training.
// Demo: records stay in this browser. Shared workspace: records go to /api/portal and are
// evidence for HR-01 (training) and GOV-01 (policy acknowledgement).
import { state, save, log, sync, people, user, ME, today, nextId } from "../store.js";
import { $, esc, icon, toast, openDrawer, emptyState, fmtDate, download, csv, tabs, bindTabs, md } from "../ui.js";

const cloud = () => sync.mode === "cloud" || sync.mode === "employee";
const isStaffAdmin = () => !cloud() || ["admin", "editor", "auditor"].includes(sync.role);
let data = null, loading = false, team = null, tab = 0;
const YEAR = 365 * 86400000;

// Demo: fictional completion for the sample people, plus this browser's own records.
const DEMO_POLICY_VERSION = (p) => p.lastReview || "v1";
function demoRecords() {
  state.portalRecords ??= [];
  return state.portalRecords;
}

async function load() {
  if (loading) return;
  loading = true;
  try {
    if (cloud()) {
      const res = await fetch("/api/portal");
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Couldn't load your security tasks");
      data = d;
    } else {
      const res = await fetch("/api/portal/modules");
      const { modules } = await res.json();
      data = {
        me: { name: user(ME).name }, modules,
        policies: state.policies.filter((p) => p.status === "Approved").map((p) => ({ id: p.id, title: p.title, summary: p.summary ?? "", version: DEMO_POLICY_VERSION(p), url: p.doc?.webUrl ?? "", text: p.summary ?? "" })),
        records: demoRecords().filter((r) => r.who === ME),
      };
    }
  } catch (x) { data = { error: x.message }; }
  loading = false;
  document.dispatchEvent(new CustomEvent("app:refresh"));
}

const done = (kind, id, version) => (data?.records ?? []).find((r) => r.kind === kind && r.item_id === id && (kind === "training" ? Date.now() - Date.parse(r.completed_at) < YEAR : r.item_version === version));
/** Outstanding items for the signed-in person (sidebar badge). */
export const pendingCount = () => (!data || data.error ? 0 : data.policies.filter((p) => !done("policy", p.id, p.version)).length + data.modules.filter((m) => !done("training", m.id, m.version)).length);

export function render() {
  if (!data) { load(); return `<header class="page-head"><div><p class="eyebrow">${icon("check", 13)} Your part</p><h1>My security</h1></div></header><div class="card">${emptyState("clock", "Loading your security tasks…")}</div>`; }
  if (data.error) return `<header class="page-head"><div><h1>My security</h1></div></header><div class="card">${emptyState("alert", data.error)}</div>`;
  const total = data.policies.length + data.modules.length, left = pendingCount(), pct = total ? Math.round(((total - left) / total) * 100) : 100;
  return `
  <header class="page-head">
    <div><p class="eyebrow">${icon("check", 13)} Your part in keeping ${esc(sync.workspace?.name ?? "the company")} secure</p><h1>My security</h1>
      <p class="muted">${left ? `${left} item${left === 1 ? "" : "s"} to complete. Policies need your acceptance; training takes a few minutes each and is repeated yearly.` : "You're all done. Thank you!"}</p></div>
    <div class="portal-ring"><span class="hbar-track"><span class="hbar-fill ${pct === 100 ? "good" : "warn"}" data-w="${pct}"></span></span><b>${pct}%</b></div>
  </header>
  ${isStaffAdmin() ? tabs("pt", ["My tasks", "Team completion"], tab) : ""}
  <div data-panel="pt-0" ${tab === 0 || !isStaffAdmin() ? "" : "hidden"}>
  <section class="card"><div class="card-head"><h2>${icon("book")} Policies to accept</h2><span class="muted fine">${data.policies.length} approved</span></div>
    ${data.policies.length ? `<ul class="portal-list">${data.policies.map((p) => { const r = done("policy", p.id, p.version); return `<li>
      <span class="portal-state ${r ? "ok" : ""}">${icon(r ? "check" : "book", 16)}</span>
      <div class="grow"><b>${esc(p.title)}</b><small>${r ? `Accepted ${fmtDate(r.completed_at.slice(0, 10))}` : esc(p.summary.slice(0, 160) || "Read and accept")}</small></div>
      <button class="btn sm ${r ? "ghost" : "primary"}" type="button" data-policy="${esc(p.id)}">${r ? "View" : "Read and accept"}</button></li>`; }).join("")}</ul>` : emptyState("book", "No approved policies yet.")}
  </section>
  <section class="card"><div class="card-head"><h2>${icon("sparkles")} Security training</h2><span class="muted fine">Pass mark 80% · renew yearly</span></div>
    <div class="portal-modules">${data.modules.map((m) => { const r = done("training", m.id, m.version); return `<article class="portal-module ${r ? "ok" : ""}">
      <div class="row"><span class="portal-state ${r ? "ok" : ""}">${icon(r ? "check" : "clock", 15)}</span><small class="muted">${m.minutes} min</small></div>
      <b>${esc(m.title)}</b><p>${esc(m.summary)}</p>
      ${r ? `<small class="good-text">Passed ${fmtDate(r.completed_at.slice(0, 10))}${r.score != null ? ` · ${r.score}%` : ""}</small>` : ""}
      <button class="btn sm ${r ? "ghost" : "primary"}" type="button" data-module="${esc(m.id)}">${r ? "Retake" : "Start"}</button></article>`; }).join("")}</div>
  </section></div>
  ${isStaffAdmin() ? `<div data-panel="pt-1" ${tab === 1 ? "" : "hidden"}>${teamView()}</div>` : ""}`;
}

// ---------- team completion (evidence) ----------
function teamRows() {
  if (cloud()) {
    if (!team) return null;
    return team.members.filter((m) => Number(m.active) !== 0).map((m) => {
      const recs = team.records.filter((r) => r.oid === m.oid);
      return { name: m.name, email: m.email, role: m.role,
        policies: team.policies.map((p) => recs.find((r) => r.kind === "policy" && r.item_id === p.id && r.item_version === p.version)),
        modules: team.modules.map((x) => recs.find((r) => r.kind === "training" && r.item_id === x.id && Date.now() - Date.parse(r.completed_at) < YEAR)) };
    });
  }
  // Demo: deterministic fictional completion for sample people; Sam uses this browser's records.
  const pols = data.policies, mods = data.modules;
  return people().map((p, i) => {
    const mine = p.id === ME, recs = mine ? demoRecords().filter((r) => r.who === ME) : [];
    const fake = (j) => !mine && (i * 7 + j * 3) % 5 !== 0 ? { completed_at: new Date(Date.now() - ((i + j) % 9 + 1) * 86400000 * 9).toISOString(), score: 80 + ((i + j) % 3) * 10 } : null;
    return { name: p.name, email: `${p.name.split(" ")[0].toLowerCase()}@northwind.example`, role: p.role ?? "",
      policies: pols.map((x, j) => (mine ? recs.find((r) => r.kind === "policy" && r.item_id === x.id && r.item_version === x.version) : fake(j))),
      modules: mods.map((x, j) => (mine ? recs.find((r) => r.kind === "training" && r.item_id === x.id) : fake(j + 4))) };
  });
}

function teamView() {
  if (cloud() && !team) { loadTeam(); return `<div class="card">${emptyState("clock", "Loading team completion…")}</div>`; }
  const rows = teamRows(), pols = cloud() ? team.policies : data.policies, mods = cloud() ? team.modules : data.modules;
  const cells = rows.flatMap((r) => [...r.policies, ...r.modules]);
  const pct = cells.length ? Math.round((cells.filter(Boolean).length / cells.length) * 100) : 0;
  const tick = (x) => `<td>${x ? `<span class="portal-tick ok" data-tip="${esc(fmtDate(x.completed_at.slice(0, 10)))}${x.score != null ? ` · ${x.score}%` : ""}">${icon("check", 13)}</span>` : `<span class="portal-tick" aria-label="not done"></span>`}</td>`;
  return `<section class="card flush"><div class="card-head pad"><h2>Team completion <span class="count-badge">${pct}%</span></h2>
      <div class="row"><button class="btn sm" id="pt-csv" type="button">${icon("download", 13)} CSV</button>${!cloud() || sync.role !== "auditor" ? `<button class="btn sm primary" id="pt-evidence" type="button">${icon("file", 13)} Save as evidence</button>` : ""}</div></div>
    <div class="table-wrap"><table class="portal-matrix"><thead><tr><th>Person</th>${pols.map((p) => `<th title="${esc(p.title)}">${esc(p.title.replace(/ Policy$/, ""))}</th>`).join("")}${mods.map((m) => `<th class="tr-col" title="${esc(m.title)}">${esc(m.title)}</th>`).join("")}</tr></thead><tbody>
      ${rows.map((r) => `<tr><td><b>${esc(r.name)}</b><br><small class="muted">${esc(r.role || r.email)}</small></td>${r.policies.map(tick).join("")}${r.modules.map(tick).join("")}</tr>`).join("")}
    </tbody></table></div>
    <p class="fine muted pad-x">Policy columns show acceptance of the current version; training columns show a pass within the last 12 months.${cloud() ? "" : " Sample people show fictional data."}</p></section>`;
}
async function loadTeam() {
  try { const r = await fetch("/api/workspace/portal"); if (r.ok) team = await r.json(); } catch { /* offline */ }
  team ??= { members: [], records: [], policies: [], modules: [] };
  document.dispatchEvent(new CustomEvent("app:refresh"));
}

function teamCsv() {
  const pols = cloud() ? team.policies : data.policies, mods = cloud() ? team.modules : data.modules;
  const fmt = (x) => (x ? `${x.completed_at.slice(0, 10)}${x.score != null ? ` (${x.score}%)` : ""}` : "");
  return csv([["Name", "Email", "Role", ...pols.map((p) => `Accepted: ${p.title} (${p.version})`), ...mods.map((m) => `Training: ${m.title}`)],
    ...teamRows().map((r) => [r.name, r.email, r.role, ...r.policies.map(fmt), ...r.modules.map(fmt)])]);
}

// ---------- policy and training flows ----------
function openPolicy(p) {
  const r = done("policy", p.id, p.version);
  openDrawer(`<div class="drawer-head"><p class="eyebrow">${icon("book", 13)} Policy · version ${esc(p.version)}</p><h2>${esc(p.title)}</h2></div>
    ${p.summary ? `<p class="muted">${esc(p.summary)}</p>` : ""}
    <div class="portal-doc">${p.text && p.text !== p.summary ? md(p.text) : `<p class="muted">The full text is maintained by your security team${p.url ? "" : "; ask them for a copy"}.</p>`}</div>
    ${p.url ? `<p><a class="btn sm" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${icon("arrow", 13)} Open the full policy</a></p>` : ""}
    ${r ? `<p class="good-text">${icon("check", 15)} You accepted this version on ${fmtDate(r.completed_at.slice(0, 10))}.</p>`
      : `<label class="portal-ack"><input type="checkbox" id="pa-ack"><span>I have read the ${esc(p.title)} and agree to follow it.</span></label>
         <button class="btn primary" id="pa-accept" type="button" disabled>${icon("check")} Accept</button>`}`, { modal: true });
  $("#pa-ack")?.addEventListener("change", (e) => { $("#pa-accept").disabled = !e.target.checked; });
  $("#pa-accept")?.addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    try { await complete({ kind: "policy", id: p.id, version: p.version, title: p.title }); toast(`Accepted: ${p.title}`); document.dispatchEvent(new CustomEvent("app:close-drawer")); }
    catch (x) { toast(x.message, "bad"); e.currentTarget.disabled = false; }
  });
}

function openModule(m) {
  let step = 0;
  const answers = new Array(m.quiz.length).fill(-1);
  const draw = () => {
    const lesson = step < m.lessons.length, q = step - m.lessons.length;
    $("#drawer-body").innerHTML = `<div class="drawer-head"><p class="eyebrow">${icon("sparkles", 13)} ${esc(m.title)} · ${lesson ? `lesson ${step + 1} of ${m.lessons.length}` : "quiz"}</p>
        <div class="portal-steps">${[...m.lessons, { heading: "Quiz" }].map((_, i) => `<i class="${i < step || (!lesson && i === m.lessons.length) ? "on" : i === step ? "on" : ""}"></i>`).join("")}</div></div>
      ${lesson ? `<h2>${esc(m.lessons[step].heading)}</h2><p class="portal-lesson">${esc(m.lessons[step].body)}</p>
        <div class="tc-form-actions">${step ? `<button class="btn" data-back type="button">Back</button>` : ""}<button class="btn primary" data-next type="button">${step === m.lessons.length - 1 ? "Take the quiz" : "Next"} ${icon("arrow", 14)}</button></div>`
      : `<form id="pm-quiz">${m.quiz.map((qq, i) => `<fieldset class="portal-q"><legend>${i + 1}. ${esc(qq.q)}</legend>${qq.options.map((o, j) => `<label><input type="radio" name="q${i}" value="${j}" ${answers[i] === j ? "checked" : ""} required><span>${esc(o)}</span></label>`).join("")}</fieldset>`).join("")}
        <p class="error" id="pm-err" hidden></p><div class="tc-form-actions"><button class="btn" data-back type="button">Back</button><button class="btn primary" type="submit">${icon("check")} Submit</button></div></form>`}`;
    $("[data-next]")?.addEventListener("click", () => { step++; draw(); });
    $("[data-back]")?.addEventListener("click", () => { step--; draw(); });
    $("#pm-quiz")?.addEventListener("change", (e) => { const n = e.target.name; if (n) answers[+n.slice(1)] = +e.target.value; });
    $("#pm-quiz")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (answers.includes(-1)) return;
      const btn = e.submitter; btn.disabled = true;
      try {
        const res = await complete({ kind: "training", id: m.id, version: m.version, title: m.title, answers });
        if (!res.passed) { $("#pm-err").hidden = false; $("#pm-err").textContent = `You scored ${res.score}%. You need 80% to pass. Review the lessons and try again.`; btn.disabled = false; return; }
        $("#drawer-body").innerHTML = `<div class="tc-done">${icon("check", 30)}<h2>Passed with ${res.score}%</h2><p class="muted">Recorded as your ${esc(m.title)} training for the next 12 months.</p><button class="btn primary" type="button" data-close-done>Done</button></div>`;
        $("[data-close-done]").addEventListener("click", () => document.dispatchEvent(new CustomEvent("app:close-drawer")));
      } catch (x) { $("#pm-err").hidden = false; $("#pm-err").textContent = x.message; btn.disabled = false; }
    });
  };
  openDrawer("", { modal: true });
  draw();
}

async function complete({ kind, id, version, title, answers }) {
  if (cloud()) {
    const res = await fetch("/api/portal/complete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, id, version, answers }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || "Couldn't save");
    if (d.passed !== false) { data = null; team = null; load(); }
    return d;
  }
  let score = null;
  if (kind === "training") {
    const res = await fetch("/api/portal/grade", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, version, answers }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || "Couldn't grade the quiz");
    if (!d.passed) return d;
    score = d.score;
  }
  const recs = demoRecords().filter((r) => !(r.who === ME && r.kind === kind && r.item_id === id));
  recs.push({ who: ME, kind, item_id: id, item_version: version, title, score, completed_at: new Date().toISOString() });
  state.portalRecords = recs;
  log(kind === "policy" ? `accepted the ${title}` : `passed ${title} training (${score}%)`); save();
  data.records = recs.filter((r) => r.who === ME);
  setTimeout(() => document.dispatchEvent(new CustomEvent("app:refresh")), 0);
  return { passed: true, score };
}

export function bind(root) {
  if (!data) return;
  bindTabs(root, "pt");
  $("[data-tabs='pt']", root)?.addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) { tab = +b.dataset.tab; if (tab === 1 && cloud() && !team) loadTeam(); } });
  root.addEventListener("click", (e) => {
    const p = e.target.closest("[data-policy]"), m = e.target.closest("[data-module]");
    if (p) openPolicy(data.policies.find((x) => x.id === p.dataset.policy));
    if (m) openModule(data.modules.find((x) => x.id === m.dataset.module));
    if (e.target.closest("#pt-csv")) { download(`security-training-and-policy-acceptance-${today()}.csv`, teamCsv()); toast("Exported"); }
    if (e.target.closest("#pt-evidence")) {
      const ev = state.evidence;
      const add = (name, controls, summary) => ev.unshift({ id: nextId("E-", ev), name, type: "Training record", source: "Policrest employee portal", automated: true, owner: ME, collected: today(), expires: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10), controls, summary });
      const rows = teamRows(), mods = cloud() ? team.modules : data.modules, pols = cloud() ? team.policies : data.policies;
      const tPct = Math.round((rows.flatMap((r) => r.modules).filter(Boolean).length / Math.max(1, rows.length * mods.length)) * 100);
      const pPct = Math.round((rows.flatMap((r) => r.policies).filter(Boolean).length / Math.max(1, rows.length * pols.length)) * 100);
      add(`Security awareness training completion (${today()})`, ["HR-01"], `${rows.length} people, ${tPct}% of required modules passed in the last 12 months.`);
      add(`Policy acceptance records (${today()})`, ["GOV-01"], `${rows.length} people, ${pPct}% of current policy versions accepted.`);
      log("saved training and policy acceptance records as evidence"); save();
      toast("Saved 2 evidence items (HR-01, GOV-01)");
    }
  });
}

/** Reset cached data (e.g. after sign-in changes the workspace). */
export const reset = () => { data = null; team = null; };
