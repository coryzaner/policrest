import { user } from "./store.js";

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
/** Only https:, mailto: and in-app (#) links may be rendered from data; anything else becomes "#". */
export function safeUrl(u) {
  const s = String(u ?? "").trim();
  if (s.startsWith("#")) return s;
  try { const p = new URL(s); return p.protocol === "https:" || p.protocol === "mailto:" ? p.href : "#"; } catch { return "#"; }
}
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Icons: 24px stroke paths (lucide-style), drawn inline so the CSP stays 'self'.
const PATHS = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  sparkles: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>',
  layers: '<path d="M12 2l10 5-10 5L2 7z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 15l2 2 4-4"/>',
  clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 14l2 2 4-4"/>',
  alert: '<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  check: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5V21h16"/>',
  building: '<rect x="4" y="2" width="16" height="20" rx="1"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01M12 6h.01M16 6h.01M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bolt: '<path d="M13 2L3 14h9l-1 8 10-12h-9z"/>',
  send: '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18z"/>',
  cloud: '<path d="M17.5 19a4.5 4.5 0 1 0-1.3-8.8A6 6 0 0 0 4.5 12.5 3.5 3.5 0 0 0 6 19z"/>',
};
export const icon = (name, size = 18) =>
  `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] ?? ""}</svg>`;

// Status always ships with a label (never color alone).
const TONE = {
  Implemented: "good", "Partially implemented": "warn", "Not implemented": "bad",
  Fresh: "good", Expiring: "warn", Expired: "bad",
  Pass: "good", Exception: "warn", Fail: "bad",
  Critical: "bad", High: "bad", Medium: "warn", Moderate: "warn", Low: "good",
  Open: "neutral", Submitted: "info", Accepted: "good", "Needs info": "warn",
  Approved: "good", Draft: "warn", "In review": "info",
  "To do": "neutral", "In progress": "info", Done: "good",
  Unreviewed: "warn", Ready: "good", "Nearly ready": "info", "Significant gaps": "warn", "Not ready": "bad",
  "Ready to submit": "good", "Needs review": "warn",
};
export const pill = (label, tone = TONE[label] ?? "neutral") => `<span class="pill ${tone}"><i></i>${esc(label)}</span>`;

const HUES = ["#2a78d6", "#1baf7a", "#eb6834", "#6250d6", "#e87ba4", "#008300", "#e34948"];
export function avatar(id, size = 24) {
  const u = user(id);
  const initials = u.name.split(" ").map((p) => p[0]).join("").slice(0, 2);
  const hue = HUES[(+String(id).replace(/\D/g, "") || 0) % HUES.length];
  return `<span class="avatar" data-hue="${hue}" data-size="${size}" title="${esc(u.name)}${u.role ? ` · ${esc(u.role)}` : ""}">${esc(initials)}</span>`;
}
export const who = (id) => `<span class="who">${avatar(id, 22)}<span>${esc(user(id).name)}</span></span>`;

export function fmtDate(s) {
  if (!s) return "—";
  const dt = new Date(`${s}T00:00:00`);
  const sameYear = dt.getFullYear() === new Date().getFullYear();
  return dt.toLocaleDateString(undefined, sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
}
export function ago(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}
export const list = (items) => (items?.length ? `<ul class="bullets">${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : `<p class="muted">None.</p>`);
export const tags = (arr) => arr.map((x) => `<span class="tag">${esc(x)}</span>`).join("");

/** Applies widths, colors and sizes that CSP forbids as inline style attributes. */
export function hydrate(root = document, { animate = false } = {}) {
  const width = (el) => `${Math.max(0, Math.min(100, +el.dataset.w))}%`;
  const grow = animate && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  $$("[data-w]", root).forEach((el) => {
    if (grow && el.matches(".hbar-fill, .seg, .meter-fill")) { el.style.width = "0%"; requestAnimationFrame(() => requestAnimationFrame(() => { el.style.width = width(el); })); }
    else el.style.width = width(el);
  });
  $$("[data-h]", root).forEach((el) => { el.style.height = `${Math.max(0, Math.min(100, +el.dataset.h))}%`; });
  if (grow) $$(".ring-value", root).forEach((el) => {
    const to = el.getAttribute("stroke-dashoffset");
    el.style.strokeDashoffset = el.getAttribute("stroke-dasharray");
    requestAnimationFrame(() => requestAnimationFrame(() => { el.style.strokeDashoffset = to; }));
  });
  if (grow) $$(".trend", root).forEach((el) => el.classList.add("draw"));
  // Phone layout turns table rows into cards; each cell shows its column name.
  $$("table", root).forEach((t) => {
    const heads = $$("thead th", t).map((th) => th.textContent.trim());
    if (!heads.length) return;
    $$("tbody tr", t).forEach((tr) => [...tr.children].forEach((td, i) => { if (heads[i] && !td.dataset.label) td.dataset.label = heads[i]; }));
  });
  $$(".sk[data-w]", root).forEach((el) => { el.style.height = `${el.dataset.h ?? 12}px`; });
  $$("[data-hue]", root).forEach((el) => { el.style.background = el.dataset.hue; });
  $$(".avatar[data-size]", root).forEach((el) => { const s = `${el.dataset.size}px`; el.style.width = s; el.style.height = s; el.style.fontSize = `${Math.round(el.dataset.size * 0.42)}px`; });
}

// ---------- drawer, modal, toast ----------
let onDrawerClose = null, hideTimer = 0;
/** Opens the detail panel. On wide screens it docks beside the page (list + detail); pass modal for focused flows. */
export function openDrawer(html, { wide = false, onClose, modal = false } = {}) {
  const dr = $("#drawer");
  clearTimeout(hideTimer);
  const docked = !modal && window.innerWidth >= 1280;
  $("#drawer-body").innerHTML = html;
  dr.classList.toggle("wide", wide);
  dr.classList.toggle("docked", docked);
  document.body.classList.toggle("has-dock", docked);
  document.body.classList.toggle("dock-wide", docked && wide);
  dr.hidden = false;
  requestAnimationFrame(() => dr.classList.add("open"));
  hydrate($("#drawer-body"));
  onDrawerClose = onClose ?? null;
  markActiveRow();
}
/** navigating=true when the URL already changed: skip the drawer's own URL/refresh callback. */
export function closeDrawer(navigating = false) {
  const dr = $("#drawer");
  if (dr.hidden) return;
  clearTimeout(hideTimer);
  dr.classList.remove("open");
  if (!navigating) document.body.classList.remove("has-dock", "dock-wide");
  hideTimer = setTimeout(() => { dr.hidden = true; dr.classList.remove("open"); document.body.classList.remove("has-dock", "dock-wide"); }, 180);
  const cb = onDrawerClose;
  onDrawerClose = null;
  if (!navigating) cb?.();
  if (!navigating) setTimeout(markActiveRow, 0);
}
/** Highlights the table row whose link matches the current URL (master-detail). */
export function markActiveRow() {
  const h = location.hash;
  $$("tr[data-href]").forEach((tr) => tr.classList.toggle("active", !$("#drawer").hidden && tr.dataset.href === h));
}

/** Bottom-right confirmation. Pass undo to offer a one-click revert for 6 seconds. */
export let lastToastAt = 0;
export function toast(msg, tone = "good", { undo, actionLabel = "Undo" } = {}) {
  lastToastAt = Date.now();
  const el = document.createElement("div");
  el.className = `toast ${tone}`;
  el.setAttribute("role", tone === "bad" ? "alert" : "status");
  el.innerHTML = `${icon(tone === "bad" ? "alert" : "check", 16)}<span>${esc(msg)}</span>${undo ? `<button type="button" class="toast-action">${esc(actionLabel)}</button>` : ""}<button type="button" class="toast-x" aria-label="Dismiss">${icon("x", 14)}</button>`;
  const host = $("#toasts");
  host.append(el);
  while (host.children.length > 4) host.firstElementChild.remove();
  const life = undo ? 6000 : 3200;
  const gone = () => { el.classList.add("out"); setTimeout(() => el.remove(), 250); };
  let timer = setTimeout(gone, life);
  el.addEventListener("pointerenter", () => clearTimeout(timer));
  el.addEventListener("pointerleave", () => { timer = setTimeout(gone, 2000); });
  el.querySelector(".toast-x").addEventListener("click", gone);
  el.querySelector(".toast-action")?.addEventListener("click", () => { undo(); gone(); });
  return el;
}

/** Designed empty state: icon, one line, optional primary action ({label, href} or {label, id}). */
export function emptyState(iconName, text, action) {
  const btn = !action ? "" : action.href
    ? `<a class="btn sm primary" href="${esc(action.href)}">${icon(action.icon ?? "plus", 14)} ${esc(action.label)}</a>`
    : `<button class="btn sm primary" type="button" id="${esc(action.id)}">${icon(action.icon ?? "plus", 14)} ${esc(action.label)}</button>`;
  return `<div class="empty-state"><span class="empty-icon">${icon(iconName, 22)}</span><p>${esc(text)}</p>${btn}</div>`;
}

/** Placeholder shapes shown while data loads; kind matches the layout that will replace it. */
export function skeleton(kind = "table", rows = 6) {
  const line = (w, h = 12) => `<span class="sk" data-w="${w}" data-h="${h}"></span>`;
  if (kind === "cards") return `<div class="sk-grid">${Array.from({ length: rows }, () => `<div class="card sk-card">${line(40, 18)}${line(90)}${line(70)}${line(55)}</div>`).join("")}</div>`;
  if (kind === "dashboard") return `<div class="sk-page">${line(18, 12)}${line(34, 28)}${line(52)}
    <div class="sk-grid kpis">${Array.from({ length: 4 }, () => `<div class="card sk-card">${line(45)}${line(30, 30)}${line(60)}</div>`).join("")}</div>
    <div class="sk-grid two">${Array.from({ length: 2 }, () => `<div class="card sk-card tall">${line(35, 16)}<span class="sk block"></span></div>`).join("")}</div></div>`;
  return `<div class="card flush sk-table">${Array.from({ length: rows }, (_, i) => `<div class="sk-row${i ? "" : " head"}">${line(28)}${line(16)}${line(14)}${line(12)}</div>`).join("")}</div>`;
}

/** Tab strip; returns html. Wire with bindTabs(). */
export const tabs = (id, names, active = 0) =>
  `<div class="tabs" role="tablist" data-tabs="${id}">${names.map((n, i) => `<button role="tab" type="button" class="${i === active ? "active" : ""}" data-tab="${i}">${esc(n)}</button>`).join("")}</div>`;
export function bindTabs(root, id) {
  const strip = $(`[data-tabs="${id}"]`, root);
  const panels = $$(`[data-panel^="${id}-"]`, root);
  strip?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (!b) return;
    $$("[data-tab]", strip).forEach((x) => x.classList.toggle("active", x === b));
    panels.forEach((p) => { p.hidden = p.dataset.panel !== `${id}-${b.dataset.tab}`; });
  });
}

export function download(filename, text, type = "text/csv") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export const csv = (rows) => rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");

// Minimal, escape-first Markdown for AI chat answers.
export function md(src) {
  let out = "", inList = false;
  for (const raw of esc(src).split("\n")) {
    const line = raw.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/`([^`]+)`/g, "<code>$1</code>").replace(/(^|\s)_(.+?)_(?=\s|$)/g, "$1<em>$2</em>");
    const item = line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)/);
    if (item) { if (!inList) { out += "<ul>"; inList = true; } out += `<li>${item[1]}</li>`; continue; }
    if (inList) { out += "</ul>"; inList = false; }
    const head = line.match(/^#{1,4}\s+(.*)/);
    out += head ? `<p><strong>${head[1]}</strong></p>` : line.trim() ? `<p>${line}</p>` : "";
  }
  return inList ? `${out}</ul>` : out;
}
