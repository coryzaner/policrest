import { state, save, log, nextId, daysUntil, addTask } from "../store.js";
import { $, esc, icon, pill, list, fmtDate, openDrawer, toast } from "../ui.js";
import { api, runAI, modeBadge } from "../ai.js";

const QUESTIONS = ["Do you hold a current SOC 2 Type II or ISO 27001 certification?", "Is customer data encrypted at rest and in transit?", "Do you enforce MFA for all employees accessing production?", "What is your breach notification timeframe?", "Do you use sub-processors, and how are they assessed?", "How long do you retain our data and how is it deleted?"];
const TIERS = ["Critical", "High", "Moderate", "Low", "Unreviewed"];

export function render() {
  return `
  <header class="page-head">
    <div><p class="eyebrow">Third-party risk</p><h1>Vendors</h1><p class="muted">Inventory, questionnaires and AI-assisted reviews.</p></div>
    <div class="head-actions"><a class="btn primary" href="#vendors/new">${icon("plus")} Add vendor</a></div>
  </header>
  <section class="tier-strip">${TIERS.map((t) => `<div class="card tier"><span>${pill(t)}</span><strong>${state.vendors.filter((v) => v.tier === t).length}</strong></div>`).join("")}</section>
  <div class="card flush"><div class="table-wrap"><table>
    <thead><tr><th>Vendor</th><th>Data access</th><th>Tier</th><th>Questionnaire</th><th>Next review</th></tr></thead>
    <tbody>${state.vendors.map((v) => { const n = daysUntil(v.nextReview), answered = v.answers.filter((a) => a.answer).length;
      return `<tr data-href="#vendors/${v.id}" tabindex="0"><td><div class="cell-title"><b>${esc(v.name)}</b><span class="muted">${esc(v.service)}</span></div></td>
        <td>${esc(v.dataAccess)}</td><td>${pill(v.tier)}${v.ai ? ` <span class="ai-mini">${icon("sparkles", 11)}</span>` : ""}</td><td>${answered}/${v.answers.length} answered</td>
        <td>${fmtDate(v.nextReview)}${n < 0 ? `<br><span class="tag bad">${-n}d overdue</span>` : ""}</td></tr>`; }).join("")}</tbody>
  </table></div></div>`;
}

export function bind(root, param) { if (param) openVendor(param === "new" ? null : param); }

function openVendor(id) {
  const existing = state.vendors.find((x) => x.id === id);
  const v = existing ?? { id: nextId("V-", state.vendors, 2), name: "", service: "", dataAccess: "", tier: "Unreviewed", nextReview: new Date().toISOString().slice(0, 10), answers: QUESTIONS.map((q) => ({ question: q, answer: "" })) };
  openDrawer(`<div class="drawer-head"><p class="eyebrow">${esc(v.id)}</p><h2>${existing ? esc(v.name) : "Add vendor"}</h2>${existing ? `<div class="row">${pill(v.tier)}</div>` : ""}</div>
    <div class="form-grid"><label>Vendor<input id="v-name" value="${esc(v.name)}" maxlength="120"></label><label>Service<input id="v-svc" value="${esc(v.service)}" maxlength="300"></label></div>
    <label>Data access<input id="v-data" value="${esc(v.dataAccess)}" maxlength="300" placeholder="e.g. Customer PII, production read access"></label>
    <h4>Security questionnaire</h4>
    ${v.answers.map((a, i) => `<label>${esc(a.question)}<textarea id="v-a${i}" rows="2" maxlength="2000">${esc(a.answer)}</textarea></label>`).join("")}
    <div class="ai-cta"><div>${icon("sparkles")}<div><b>Review with AI</b><p class="muted fine">Tiers the vendor and flags vague or risky answers.</p></div></div><button class="btn ai" id="v-review" type="button">Review</button></div>
    <div id="v-ai">${v.ai ? review(v) : ""}</div>
    <button class="btn primary" id="v-save" type="button">${icon("check")} Save vendor</button>`, {
    onClose: () => { if (location.hash.startsWith("#vendors/")) history.replaceState(null, "", "#vendors"); document.dispatchEvent(new CustomEvent("app:refresh")); },
  });
  const read = () => { v.name = $("#v-name").value.trim(); v.service = $("#v-svc").value.trim(); v.dataAccess = $("#v-data").value.trim(); v.answers.forEach((a, i) => { a.answer = $(`#v-a${i}`).value.trim(); }); };
  const persist = () => { if (!state.vendors.includes(v) && !existing) state.vendors.push(v); save(); };
  $("#v-review").addEventListener("click", (e) => {
    read();
    if (!v.name) return toast("Vendor name is required", "bad");
    runAI(e.currentTarget, $("#v-ai"), async () => {
      const { mode, result } = await api("/api/ai/review-vendor", { name: v.name, service: v.service || "Unspecified", dataAccess: v.dataAccess || "Unspecified", answers: v.answers.map((a) => ({ question: a.question, answer: a.answer || "(no answer)" })) });
      v.ai = result; v.aiMode = mode; v.tier = result.risk_tier; log(`ran an AI review of ${v.name}: ${result.risk_tier}`); persist();
      $("#v-ai").innerHTML = review(v);
    });
  });
  $("#v-ai").addEventListener("click", (e) => {
    if (e.target.closest("#v-followup")) {
      addTask({ title: `Send follow-up questions to ${v.name}`, controls: ["TPR-01"], priority: ["Critical", "High"].includes(v.tier) ? "High" : "Medium", dueInDays: 7, source: "AI" });
      save(); toast("Follow-up task created"); e.target.closest("button").disabled = true;
    }
  });
  $("#v-save").addEventListener("click", () => { read(); if (!v.name) return toast("Vendor name is required", "bad"); persist(); log(`saved vendor ${v.name}`); toast("Vendor saved"); document.dispatchEvent(new CustomEvent("app:close-drawer")); });
}

const review = (v) => {
  const r = v.ai;
  return `<div class="ai-result"><div class="ai-result-head">${pill(r.risk_tier)}${modeBadge(v.aiMode)}</div><p>${esc(r.summary)}</p>
    <h4>Findings</h4>${r.findings.length ? `<ul class="recs">${r.findings.map((f) => `<li>${pill(f.severity)}<span>${esc(f.finding)}</span></li>`).join("")}</ul>` : `<p class="muted">None.</p>`}
    <h4>Follow-up questions</h4>${list(r.follow_up_questions)}<h4>Contract clauses to require</h4>${list(r.contract_clauses)}
    <button class="btn" id="v-followup" type="button">${icon("plus")} Create follow-up task</button></div>`;
};
