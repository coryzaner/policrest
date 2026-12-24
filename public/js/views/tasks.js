import { state, save, log, checkpoint, daysUntil, addTask, user, people, ME } from "../store.js";
import { $, esc, icon, pill, avatar, fmtDate, openDrawer, toast, emptyState } from "../ui.js";

const COLS = ["To do", "In progress", "Done"];
let mine = false;

export function render() {
  const tasks = state.tasks.filter((t) => !mine || t.assignee === ME);
  return `
  <header class="page-head">
    <div><p class="eyebrow">Remediation</p><h1>Tasks</h1><p class="muted">Remediation work from controls, risks, audits and AI recommendations.</p></div>
    <div class="head-actions"><label class="toggle"><input type="checkbox" id="mine" ${mine ? "checked" : ""}><span>Only mine</span></label>
      <button class="btn primary" id="new-task" type="button">${icon("plus")} New task</button></div>
  </header>
  <div class="board">${COLS.map((col) => { const items = tasks.filter((t) => t.status === col).sort((a, b) => a.due.localeCompare(b.due));
    return `<section class="column" data-col="${col}"><header><h2>${col}</h2><span class="count">${items.length}</span></header>
      ${items.map((t) => { const n = daysUntil(t.due);
        return `<article class="task" draggable="true" data-task="${t.id}">
          <div class="task-top">${pill(t.priority)}${t.source === "AI" ? `<span class="ai-mini">${icon("sparkles", 11)} AI</span>` : ""}<span class="muted fine">${esc(t.id)}</span></div>
          <p>${esc(t.title)}</p>
          <div class="task-meta"><span>${t.controls.map((c) => `<span class="tag">${esc(c)}</span>`).join("")}</span>
            <span class="due ${t.status !== "Done" && n < 0 ? "bad" : t.status !== "Done" && n <= 3 ? "warn" : ""}">${icon("clock", 12)} ${t.status === "Done" ? "Done" : n < 0 ? `${-n}d late` : fmtDate(t.due)}</span>${avatar(t.assignee, 22)}</div>
          <div class="task-move">${COLS.filter((c) => c !== col).map((c) => `<button type="button" class="btn sm ghost" data-move="${t.id}" data-to="${c}">→ ${c}</button>`).join("")}</div>
        </article>`; }).join("") || emptyCol(col, tasks)}</section>`; }).join("")}</div>`;
}

function emptyCol(col, tasks) {
  if (col === "To do") return emptyState("check", tasks.length ? "Nothing waiting. Nice work." : mine ? "No tasks assigned to you." : "No tasks yet.", { label: "Create a task", id: "new-task-empty" });
  if (col === "In progress") return emptyState("clock", "Nothing in progress. Drag a task here to start it.");
  return emptyState("check", "Completed tasks will show here.");
}

function move(id, to) {
  const t = state.tasks.find((x) => x.id === id);
  if (!t || t.status === to) return;
  const undo = checkpoint();
  t.status = to; log(`moved ${t.id} to ${to}`); save();
  toast(to === "Done" ? `${t.id} completed` : `${t.id} moved to ${to}`, "good", { undo });
}

export function bind(root, param) {
  if (param === "new") openNew(root, () => history.replaceState(null, "", "#tasks"));
  root.addEventListener("click", (e) => {
    const m = e.target.closest("[data-move]");
    if (m) { move(m.dataset.move, m.dataset.to); root.dispatchEvent(new CustomEvent("rerender")); }
    if (e.target.closest("#new-task, #new-task-empty")) openNew(root);
  });
  root.addEventListener("change", (e) => { if (e.target.id === "mine") { mine = e.target.checked; root.dispatchEvent(new CustomEvent("rerender")); } });
  root.addEventListener("dragstart", (e) => { const t = e.target.closest("[data-task]"); if (t) e.dataTransfer.setData("text/plain", t.dataset.task); });
  root.addEventListener("dragover", (e) => { if (e.target.closest("[data-col]")) e.preventDefault(); });
  root.addEventListener("drop", (e) => {
    const col = e.target.closest("[data-col]");
    if (!col) return;
    e.preventDefault(); move(e.dataTransfer.getData("text/plain"), col.dataset.col); root.dispatchEvent(new CustomEvent("rerender"));
  });
}

function openNew(root, onClose) {
  openDrawer(`<div class="drawer-head"><h2>New task</h2></div>
    <label>Title<input id="t-title" maxlength="200"></label>
    <div class="form-grid">
      <label>Assignee<select id="t-assignee">${people().map((u) => `<option value="${u.id}">${esc(u.name)}</option>`).join("")}</select></label>
      <label>Priority<select id="t-priority"><option>High</option><option selected>Medium</option><option>Low</option></select></label>
      <label>Due in (days)<input id="t-due" type="number" min="1" max="365" value="14"></label>
      <label>Control<select id="t-control"><option value="">None</option>${state.controls.map((c) => `<option>${c.id}</option>`).join("")}</select></label>
    </div>
    <button class="btn primary" id="t-save" type="button">${icon("check")} Create task</button>`, { onClose });
  setTimeout(() => $("#t-title")?.focus(), 60);
  $("#t-title").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#t-save").click(); });
  $("#t-save").addEventListener("click", () => {
    const title = $("#t-title").value.trim();
    if (!title) return toast("Title is required", "bad");
    const undo = checkpoint();
    const t = addTask({ title, controls: $("#t-control").value ? [$("#t-control").value] : [], assignee: $("#t-assignee").value, priority: $("#t-priority").value, dueInDays: +$("#t-due").value || 14 });
    save(); toast(t ? `Created ${t.id} for ${user(t.assignee).name}` : "That task already exists", t ? "good" : "bad", t ? { undo } : {});
    document.dispatchEvent(new CustomEvent("app:close-drawer"));
    root.dispatchEvent(new CustomEvent("rerender"));
  });
}
