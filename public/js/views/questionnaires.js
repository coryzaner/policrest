// Security questionnaires: import a customer's spreadsheet, draft answers from the
// workspace (approved-answer library first, then AI), review, approve and export.
import { state, save, log, sync, org, nextId, evidenceFor, today, checkpoint } from "../store.js";
import { $, $$, esc, icon, pill, toast, openDrawer, emptyState, fmtDate, download, hydrate } from "../ui.js";
import { api, aiMode, aiName } from "../ai.js";
import { readSheet, writeXlsx, toCsv } from "../sheets.js";

const MAX_Q = 500, BATCH = 10;
const list = () => (state.questionnaires ??= []);
const canEdit = () => sync.mode !== "cloud" || sync.role !== "auditor";
let filter = "All", busy = null, pendingImport = null;

const SAMPLE = [
  ["Access control", "Do you require multi-factor authentication for all workforce accounts?"],
  ["Access control", "Are user access rights reviewed at least quarterly?"],
  ["Access control", "Is access removed within 24 hours of employee termination?"],
  ["Access control", "Are privileged accounts separate from day-to-day user accounts?"],
  ["Data protection", "Is customer data encrypted at rest?"],
  ["Data protection", "Is data encrypted in transit using TLS 1.2 or higher?"],
  ["Data protection", "Do you have a data classification policy?"],
  ["Data protection", "Are backups tested by performing restores?"],
  ["Operations", "Do you centrally collect and retain security logs?"],
  ["Operations", "Do you run vulnerability scans and patch critical findings within a defined time?"],
  ["Operations", "Is endpoint protection (EDR) deployed on all company devices?"],
  ["Operations", "Are production changes reviewed and approved before deployment?"],
  ["Governance", "Do you maintain an information security policy approved by management?"],
  ["Governance", "Do you perform a formal risk assessment at least annually?"],
  ["Governance", "Do employees complete security awareness training annually?"],
  ["Governance", "Are background checks performed on new hires?"],
  ["Third parties", "Do you assess the security of vendors that process customer data?"],
  ["Incident response", "Do you have a documented incident response plan that is tested?"],
  ["Compliance", "Do you hold a current SOC 2 Type II report?"],
  ["Compliance", "Have you had an independent penetration test in the last 12 months?"],
];

// ---------- answer library: approved answers are reused for near-identical questions ----------
const words = (s) => new Set(String(s).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2));
function similarity(a, b) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n / (A.size + B.size - n);
}
function libraryMatch(text, exceptId) {
  let best = null, score = 0;
  for (const qn of list()) for (const q of qn.questions) {
    if (!q.approved || q.id === exceptId || !q.answer) continue;
    const s = similarity(text, q.text);
    if (s > score) { score = s; best = { q, qn }; }
  }
  return score >= 0.72 ? best : null;
}

// ---------- views ----------
export function render(param) {
  const qn = list().find((x) => x.id === param);
  return qn ? detail(qn) : index();
}

function index() {
  const all = list();
  return `
  <header class="page-head">
    <div><p class="eyebrow">${icon("list", 13)} Sales enablement</p><h1>Security questionnaires</h1>
      <p class="muted">Upload a customer's questionnaire (Excel or CSV). Policrest drafts every answer from your controls, policies and past approved answers, you review, then export it back.</p></div>
    ${canEdit() ? `<div class="head-actions"><button class="btn" id="q-sample" type="button">${icon("sparkles")} Try a sample</button><button class="btn primary" id="q-new" type="button">${icon("upload")} Import questionnaire</button></div>` : ""}
  </header>
  ${all.length ? `<div class="card flush"><div class="table-wrap"><table><thead><tr><th>Questionnaire</th><th>Customer</th><th>Due</th><th>Progress</th><th>Status</th></tr></thead><tbody>
    ${all.map((qn) => { const s = stats(qn); return `<tr data-href="#questionnaires/${esc(qn.id)}" tabindex="0">
      <td><b>${esc(qn.name)}</b><br><small class="muted">${s.total} questions · created ${fmtDate(qn.created)}</small></td>
      <td>${esc(qn.customer || "—")}</td><td>${qn.due ? fmtDate(qn.due) : "—"}</td>
      <td><div class="q-progress"><span class="hbar-track"><span class="hbar-fill ${s.approvedPct === 100 ? "good" : "warn"}" data-w="${s.approvedPct}"></span></span><small>${s.approved}/${s.total} approved</small></div></td>
      <td>${pill(s.approvedPct === 100 ? "Ready to send" : s.answered ? "In review" : "Not started", s.approvedPct === 100 ? "good" : s.answered ? "info" : "neutral")}</td></tr>`; }).join("")}
  </tbody></table></div></div>`
    : `<div class="card">${emptyState("list", "No questionnaires yet. Import one from a customer, or try the 20-question sample.", canEdit() ? { label: "Try a sample", id: "q-sample-empty", icon: "sparkles" } : undefined)}</div>`}
  <section class="card q-how"><div class="q-steps">
    <div><b>1. Import</b><span>Excel or CSV. Pick the question column; every other column is kept for the export.</span></div>
    <div><b>2. Draft</b><span>Approved answers are reused first. ${esc(aiName())} drafts the rest from your controls and policies, citing sources.</span></div>
    <div><b>3. Review and export</b><span>Edit, approve, and download the file with Answer, Details and Sources columns added.</span></div>
  </div></section>`;
}

const stats = (qn) => {
  const total = qn.questions.length, answered = qn.questions.filter((q) => q.answer).length, approved = qn.questions.filter((q) => q.approved).length;
  return { total, answered, approved, review: qn.questions.filter((q) => q.answer && !q.approved && (q.needs_review || q.confidence === "Low")).length, approvedPct: total ? Math.round((approved / total) * 100) : 0 };
};
const ANS_TONE = { Yes: "good", Partial: "warn", No: "bad", "N/A": "neutral" };

function detail(qn) {
  const s = stats(qn);
  const shown = qn.questions.filter((q) => filter === "All" || (filter === "Unanswered" && !q.answer) || (filter === "Needs review" && q.answer && !q.approved && (q.needs_review || q.confidence === "Low")) || (filter === "Approved" && q.approved));
  const dis = canEdit() ? "" : "disabled";
  return `
  <header class="page-head">
    <div><p class="eyebrow"><a class="link" href="#questionnaires">${icon("arrow", 13)} Questionnaires</a></p><h1>${esc(qn.name)}</h1>
      <p class="muted">${qn.customer ? `For ${esc(qn.customer)} · ` : ""}${s.total} questions${qn.due ? ` · due ${fmtDate(qn.due)}` : ""}${qn.file ? ` · from ${esc(qn.file)}` : ""}</p></div>
    <div class="head-actions">
      ${canEdit() ? `<button class="btn ai" id="q-draft" type="button" ${busy ? "disabled" : ""}>${busy ? `<span class="spinner"></span>Drafting ${busy.done}/${busy.total}…` : `${icon("sparkles")} Draft ${s.total - s.answered ? `${s.total - s.answered} answers` : "again"}`}</button>` : ""}
      <button class="btn" id="q-xlsx" type="button">${icon("download")} Excel</button><button class="btn ghost" id="q-csv" type="button">CSV</button></div>
  </header>
  <section class="grid q-stats">
    <div class="card kpi"><span class="kpi-icon info">${icon("list", 18)}</span><div><strong>${s.answered}/${s.total}</strong><span>drafted</span></div></div>
    <div class="card kpi"><span class="kpi-icon warn">${icon("alert", 18)}</span><div><strong>${s.review}</strong><span>need review</span></div></div>
    <div class="card kpi"><span class="kpi-icon good">${icon("check", 18)}</span><div><strong>${s.approvedPct}%</strong><span>approved</span></div></div>
  </section>
  <div class="toolbar"><div class="seg-control">${["All", "Needs review", "Unanswered", "Approved"].map((f) => `<button type="button" data-qf="${f}" class="${filter === f ? "active" : ""}">${f}</button>`).join("")}</div>
    ${canEdit() ? `<button class="btn sm" id="q-approve-high" type="button">${icon("check", 13)} Approve high-confidence</button>` : ""}
    ${canEdit() ? `<button class="btn sm ghost" id="q-delete" type="button">Delete</button>` : ""}</div>
  <div class="q-list">${shown.map((q) => `<article class="card q-item ${q.approved ? "approved" : ""}" data-qid="${esc(q.id)}">
    <div class="q-head"><span class="q-num">${esc(q.n)}</span><div class="q-text">${q.section ? `<small class="muted">${esc(q.section)}</small>` : ""}<p>${esc(q.text)}</p></div>
      <label class="toggle q-approve"><input type="checkbox" data-approve ${q.approved ? "checked" : ""} ${dis} ${q.answer ? "" : "disabled"}><span>Approved</span></label></div>
    <div class="q-answer">
      <select data-k="answer" ${dis}><option value="">—</option>${["Yes", "Partial", "No", "N/A"].map((a) => `<option ${q.answer === a ? "selected" : ""}>${a}</option>`).join("")}</select>
      <textarea data-k="detail" rows="2" maxlength="2000" placeholder="Answer details" ${dis}>${esc(q.detail ?? "")}</textarea></div>
    ${q.answer ? `<div class="q-meta">${pill(q.answer, ANS_TONE[q.answer])}${q.confidence ? pill(`${q.confidence} confidence`, q.confidence === "High" ? "good" : q.confidence === "Medium" ? "info" : "warn") : ""}
      ${q.origin === "library" ? `<span class="tag">${icon("refresh", 11)} reused approved answer</span>` : q.origin ? `<span class="ai-mini">${icon("sparkles", 11)} ${esc(q.origin)}</span>` : ""}
      ${q.needs_review && !q.approved ? `<span class="tag warn">needs review</span>` : ""}
      ${(q.sources ?? []).map((id) => `<a class="tag link-tag" href="${esc(srcHref(id))}">${esc(id)}</a>`).join("")}</div>` : ""}
  </article>`).join("") || `<div class="card">${emptyState("check", "Nothing in this view.")}</div>`}</div>`;
}
const srcHref = (id) => (/^POL-/.test(id) ? `#policies/${id}` : `#controls/${id}`);

// ---------- import ----------
function openImport(root) {
  pendingImport = null;
  openDrawer(`<div class="drawer-head"><h2>Import a questionnaire</h2><p class="muted">Excel (.xlsx) or CSV. Up to ${MAX_Q} questions. The file stays in this workspace; only question text is sent to the AI.</p></div>
    <div class="form-grid"><label>Name<input id="qi-name" maxlength="120" placeholder="e.g. Contoso vendor security assessment"></label>
      <label>Customer<input id="qi-customer" maxlength="120" placeholder="Contoso Retail"></label></div>
    <label>Due date<input id="qi-due" type="date"></label>
    <label class="q-drop">${icon("upload", 20)}<span>Choose an .xlsx or .csv file</span><input id="qi-file" type="file" accept=".xlsx,.csv,.tsv,.txt"></label>
    <div id="qi-map"></div>
    <details><summary>Or paste questions (one per line)</summary><textarea id="qi-paste" rows="6" maxlength="100000" placeholder="Do you encrypt data at rest?&#10;Do you require MFA?"></textarea></details>
    <button class="btn primary" id="qi-create" type="button">${icon("check")} Create</button>`, { modal: true });
  $("#qi-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return toast("Files up to 10 MB", "bad");
    try {
      const rows = (await readSheet(file)).filter((r) => r.some((c) => String(c).trim()));
      if (rows.length < 2) throw new Error("The sheet has no rows");
      const header = rows[0];
      const guess = Math.max(0, header.findIndex((h) => /question|requirement|control|description|item/i.test(h)));
      const longest = header.map((_, i) => rows.slice(1, 30).reduce((n, r) => n + String(r[i] ?? "").length, 0));
      const qCol = header[guess] && /question|requirement|description/i.test(header[guess]) ? guess : longest.indexOf(Math.max(...longest));
      const sCol = header.findIndex((h) => /section|category|domain|area/i.test(h));
      pendingImport = { file: file.name, rows };
      if (!$("#qi-name").value) $("#qi-name").value = file.name.replace(/\.[^.]+$/, "").slice(0, 120);
      $("#qi-map").innerHTML = `<div class="form-grid"><label>Question column<select id="qi-qcol">${header.map((h, i) => `<option value="${i}" ${i === qCol ? "selected" : ""}>${esc(h || `Column ${i + 1}`)}</option>`).join("")}</select></label>
        <label>Section column <span class="muted">(optional)</span><select id="qi-scol"><option value="-1">None</option>${header.map((h, i) => `<option value="${i}" ${i === sCol ? "selected" : ""}>${esc(h || `Column ${i + 1}`)}</option>`).join("")}</select></label></div>
        <p class="fine muted">${rows.length - 1} rows found. First question: "${esc(String(rows[1]?.[qCol] ?? "").slice(0, 140))}"</p>`;
    } catch (x) { toast(x.message, "bad"); }
  });
  $("#qi-create").addEventListener("click", () => {
    const name = $("#qi-name").value.trim() || "Security questionnaire";
    let questions = [], source = null;
    if (pendingImport) {
      const qc = +$("#qi-qcol").value, sc = +$("#qi-scol").value;
      pendingImport.rows.slice(1).forEach((r, i) => {
        const text = String(r[qc] ?? "").trim();
        if (text.length > 3 && questions.length < MAX_Q) questions.push({ text: text.slice(0, 1500), section: sc >= 0 ? String(r[sc] ?? "").slice(0, 200) : "", row: i + 1 });
      });
      source = { header: pendingImport.rows[0].map((c) => String(c).slice(0, 200)), rows: pendingImport.rows.slice(1, MAX_Q * 2).map((r) => r.map((c) => String(c ?? "").slice(0, 1500))) };
    } else {
      questions = $("#qi-paste").value.split("\n").map((t) => t.trim()).filter((t) => t.length > 3).slice(0, MAX_Q).map((t) => ({ text: t.slice(0, 1500), section: "" }));
    }
    if (!questions.length) return toast("Add a file or paste at least one question", "bad");
    const qn = create(name, $("#qi-customer").value.trim(), $("#qi-due").value, questions, pendingImport?.file ?? "", source);
    document.dispatchEvent(new CustomEvent("app:close-drawer"));
    location.hash = `#questionnaires/${qn.id}`;
  });
}

function create(name, customer, due, questions, file, source) {
  const qn = { id: nextId("QN-", list()), name, customer, due, file, created: today(), source,
    questions: questions.map((q, i) => ({ id: `q${i + 1}`, n: i + 1, text: q.text, section: q.section, row: q.row ?? null, answer: "", detail: "", confidence: "", sources: [], needs_review: false, approved: false, origin: "" })) };
  // Reuse approved answers from earlier questionnaires.
  let reused = 0;
  for (const q of qn.questions) {
    const m = libraryMatch(q.text);
    if (m) { Object.assign(q, { answer: m.q.answer, detail: m.q.detail, confidence: m.q.confidence || "High", sources: m.q.sources ?? [], origin: "library", needs_review: false }); reused++; }
  }
  list().unshift(qn);
  log(`imported questionnaire ${qn.id} ${name} (${qn.questions.length} questions${reused ? `, ${reused} answered from the library` : ""})`);
  save();
  return qn;
}

// ---------- AI drafting ----------
const context = () => ({
  organization: org().name,
  controls: state.controls.slice(0, 60).map((c) => ({ id: c.id, title: c.title, status: c.status, implementation: (c.implementation ?? "").slice(0, 400), evidence: evidenceFor(c.id).slice(0, 6).map((e) => e.name.slice(0, 160)) })),
  policies: state.policies.slice(0, 40).map((p) => ({ id: p.id, title: p.title, status: p.status, summary: (p.summary ?? "").slice(0, 400) })),
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function draft(qn, rerender) {
  const todo = qn.questions.filter((q) => !q.answer);
  const targets = todo.length ? todo : qn.questions.filter((q) => !q.approved);
  if (!targets.length) return toast("Everything is approved already");
  busy = { done: 0, total: targets.length }; rerender();
  const ctx = context();
  let mode = "";
  try {
    for (let i = 0; i < targets.length; i += BATCH) {
      const batch = targets.slice(i, i + BATCH);
      let res;
      for (let attempt = 0; ; attempt++) {
        try { res = await api("/api/ai/answer-questionnaire", { ...ctx, questions: batch.map((q) => ({ id: q.id, text: q.text, section: q.section ?? "" })) }); break; }
        catch (x) {
          if (/rate limit/i.test(x.message) && attempt < 3) { toast("Pausing a minute for the AI rate limit…", "bad"); await sleep(61_000); continue; }
          throw x;
        }
      }
      mode = res.mode;
      for (const a of res.result.answers) {
        const q = batch.find((x) => x.id === a.id);
        if (!q) continue;
        const valid = new Set([...state.controls.map((c) => c.id), ...state.policies.map((p) => p.id)]);
        Object.assign(q, { answer: a.answer, detail: a.detail.slice(0, 2000), confidence: a.confidence, sources: a.sources.filter((s) => valid.has(s)).slice(0, 6), needs_review: a.needs_review || res.mode === "offline", approved: false, origin: res.mode === "offline" ? "rule-based" : aiName(res.mode) });
      }
      busy.done = Math.min(targets.length, i + batch.length);
      save(); rerender();
    }
    log(`drafted ${targets.length} answers on ${qn.id} ${qn.name}`); save();
    toast(mode === "offline" ? "Drafted with rule-based matching. Review each answer." : `Drafted ${targets.length} answers. Review the flagged ones, then approve.`);
  } catch (x) { toast(x.message, "bad"); }
  busy = null; rerender();
}

// ---------- export ----------
function exportRows(qn) {
  const extra = ["Answer", "Details", "Sources", "Status"];
  const cells = (q) => [q.answer, q.detail, (q.sources ?? []).join(", "), q.approved ? "Approved" : q.answer ? "Draft" : ""];
  if (qn.source?.header) {
    const byRow = new Map(qn.questions.filter((q) => q.row).map((q) => [q.row, q]));
    return [[...qn.source.header, ...extra], ...qn.source.rows.map((r, i) => { const q = byRow.get(i + 1); return [...r, ...(q ? cells(q) : ["", "", "", ""])]; })];
  }
  return [["#", "Section", "Question", ...extra], ...qn.questions.map((q) => [q.n, q.section, q.text, ...cells(q)])];
}
const fileBase = (qn) => `${qn.name}`.replace(/[^\w.-]+/g, "-").slice(0, 60) || "questionnaire";

export function bind(root, param) {
  const rerender = () => root.dispatchEvent(new CustomEvent("rerender"));
  const qn = list().find((x) => x.id === param);
  hydrate(root);
  root.addEventListener("click", async (e) => {
    const c = (s) => e.target.closest(s);
    if (c("#q-new")) openImport(root);
    if (c("#q-sample, #q-sample-empty")) {
      const q = create("Vendor security assessment (sample)", "Contoso Retail (sample)", new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10), SAMPLE.map(([section, text]) => ({ section, text })), "", null);
      location.hash = `#questionnaires/${q.id}`;
    }
    if (!qn) return;
    if (c("[data-qf]")) { filter = c("[data-qf]").dataset.qf; rerender(); }
    if (c("#q-draft")) draft(qn, rerender);
    if (c("#q-xlsx")) { const b = writeXlsx(exportRows(qn)); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `${fileBase(qn)}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); toast("Excel file downloaded"); }
    if (c("#q-csv")) { download(`${fileBase(qn)}.csv`, toCsv(exportRows(qn))); toast("CSV downloaded"); }
    if (c("#q-approve-high")) {
      const n = qn.questions.filter((q) => q.answer && !q.approved && q.confidence === "High" && !q.needs_review);
      if (!n.length) return toast("No unapproved high-confidence answers", "bad");
      n.forEach((q) => { q.approved = true; }); log(`approved ${n.length} high-confidence answers on ${qn.id}`); save(); rerender();
    }
    if (c("#q-delete")) {
      if (!confirm(`Delete "${qn.name}"? You can undo right after.`)) return;
      const undo = checkpoint();
      state.questionnaires = list().filter((x) => x !== qn); save();
      location.hash = "#questionnaires"; toast("Questionnaire deleted", "good", { undo });
    }
  });
  if (!qn) return;
  root.addEventListener("change", (e) => {
    const card = e.target.closest("[data-qid]");
    if (!card || !canEdit()) return;
    const q = qn.questions.find((x) => x.id === card.dataset.qid);
    if (e.target.matches("[data-approve]")) { q.approved = e.target.checked; if (q.approved) q.needs_review = false; save(); rerender(); return; }
    const k = e.target.dataset.k;
    if (!k) return;
    q[k] = e.target.value; q.approved = false; if (!q.origin) q.origin = "edited";
    if (k === "answer" && !q.confidence) q.confidence = "High"; // a person answered it
    save(); if (k === "answer") rerender();
  });
}
