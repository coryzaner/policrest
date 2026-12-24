import { state, reset, evidenceStatus, daysUntil, session, sync, enterCloud, cleanTemplate, recordReadiness, save, org, people, loadAutomation } from "./store.js";
import { applyImportedPacks, importPack } from "./packs.js";
applyImportedPacks();
import { $, $$, esc, icon, hydrate, closeDrawer, openDrawer, avatar, toast, markActiveRow, skeleton, lastToastAt } from "./ui.js";
import { loadStatus, openCopilot, closeCopilot, sendChat, renderCopilot, aiName, aiHost } from "./ai.js";
import { startTour, maybeAutoTour } from "./tour.js";
import { dashboard, bindDashboard } from "./views/dashboard.js";
import * as home from "./views/home.js";
import * as assessment from "./views/assessment.js";
import * as controls from "./views/controls.js";
import * as frameworks from "./views/frameworks.js";
import * as evidence from "./views/evidence.js";
import * as audits from "./views/audits.js";
import * as risks from "./views/risks.js";
import * as tasks from "./views/tasks.js";
import * as policies from "./views/policies.js";
import * as vendors from "./views/vendors.js";
import * as cloud from "./views/cloud.js";
import * as settingsView from "./views/settings.js";
import * as baseline from "./views/baseline.js";
import * as connectors from "./views/connectors.js";
import * as trust from "./views/trust.js";
import * as questionnaires from "./views/questionnaires.js";
import * as portal from "./views/portal.js";
import * as assessments from "./views/assessments.js";

const BRAND = "Policrest";
const VIEWS = {
  home: { ...home, label: "Home", icon: "check" },
  dashboard: { render: dashboard, bind: bindDashboard, label: "Overview", icon: "dashboard" },
  assessment: { ...assessment, label: "AI Assessment", icon: "sparkles", ai: true },
  baseline: { ...baseline, label: "Baseline & violations", icon: "alert", group: "Compliance" },
  controls: { ...controls, label: "Controls", icon: "shield", group: "Compliance" },
  frameworks: { ...frameworks, label: "Frameworks", icon: "layers", group: "Compliance" },
  evidence: { ...evidence, label: "Evidence", icon: "file", group: "Compliance" },
  audits: { ...audits, label: "Audits", icon: "clipboard", group: "Compliance" },
  trust: { ...trust, label: "Trust Center", icon: "globe", group: "Compliance" },
  questionnaires: { ...questionnaires, label: "Questionnaires", icon: "list", group: "Compliance", pages: true },
  risks: { ...risks, label: "Risks", icon: "alert", group: "Risk" },
  vendors: { ...vendors, label: "Vendors", icon: "building", group: "Risk" },
  cloud: { ...cloud, label: "Cloud reviews", icon: "cloud", group: "Risk", pages: true },
  tasks: { ...tasks, label: "Tasks", icon: "check", group: "Work" },
  portal: { ...portal, label: "My security", icon: "shield", group: "Work" },
  assessments: { ...assessments, label: "Customer assessments", icon: "bolt", group: "Services", pages: true },
  policies: { ...policies, label: "Policies", icon: "book", group: "Work" },
  connectors: { ...connectors, label: "Connectors", icon: "layers", group: "Workspace", pages: true },
  settings: { ...settingsView, label: "Settings", icon: "settings", group: "Workspace" },
};

function badge(name) {
  if (name === "evidence") return state.evidence.filter((e) => evidenceStatus(e) === "Expired").length;
  if (name === "tasks") return state.tasks.filter((t) => t.status !== "Done" && daysUntil(t.due) < 0).length;
  if (name === "audits") return (state.audits[0]?.requests ?? []).filter((r) => r.status === "Needs info").length;
  if (name === "trust") return trust.pendingCount();
  if (name === "portal") return portal.pendingCount();
  if (name === "cloud") return state.cloud.filter((r) => ["Submitted", "In review"].includes(r.status)).length;
  return 0;
}

function renderNav(active) {
  let html = "", group = null;
  for (const [key, v] of Object.entries(VIEWS)) {
    if (sync.role === "employee" && key !== "portal") continue; // portal-only accounts
    if (v.group && v.group !== group) { group = v.group; html += `<p class="nav-group">${group}</p>`; }
    const n = badge(key);
    html += `<a href="#${key}" class="${key === active ? "active" : ""}${v.ai ? " ai-link" : ""}">${icon(v.icon)}<span>${v.label}</span>${n ? `<b class="nav-badge">${n}</b>` : ""}</a>`;
  }
  $("#nav").innerHTML = html;
}

let current = { name: "", param: "" };
function render({ keepScroll = false, withParam = true } = {}) {
  const [name0, ...rest] = location.hash.slice(1).split("/");
  const name = sync.role === "employee" ? "portal" : name0 in VIEWS ? name0 : "home";
  const urlParam = decodeURIComponent(rest.join("/"));
  // Full-page views (e.g. a cloud review report) keep their param on re-render; drawer views drop it.
  const param = withParam || (VIEWS[name]?.pages && name === current.name) ? urlParam : "";
  const changed = name !== current.name || (VIEWS[name].pages && param !== current.param && withParam);
  current = { name, param };
  const view = VIEWS[name];
  const host = $("#view");
  const y = window.scrollY;
  const root = document.createElement("div");
  root.className = "view-root";
  root.innerHTML = view.render(param);
  host.replaceChildren(root);
  hydrate(root, { animate: changed });
  root.addEventListener("rerender", () => render({ keepScroll: true, withParam: false }));
  view.bind?.(root, param);
  renderNav(name);
  markActiveRow();
  document.title = `${view.label} · ${BRAND}`;
  if (changed) { window.scrollTo(0, 0); $(".sidebar").classList.remove("open"); }
  else if (keepScroll) window.scrollTo(0, y);
}

// ---------- global interactions ----------
/** Everything floating (panels, menus, palette, tooltip) closes when the page changes. */
function closeOverlays() {
  closeCopilot();
  if ($("#palette").open) $("#palette").close();
  $("#display-menu").hidden = true;
  const um = $("#user-menu"); if (um) um.hidden = true;
  $("#tooltip").hidden = true;
}
let lastHash = "";
window.addEventListener("hashchange", () => {
  const [name] = location.hash.slice(1).split("/");
  const [prev] = lastHash.slice(1).split("/");
  lastHash = location.hash;
  // Deep link inside the current view (e.g. #controls/IAM-02): re-render with param.
  if (name === prev || name !== current.name) closeDrawer(true);
  if (name !== prev) closeOverlays();
  render();
});
// Panels open below the sticky header so its buttons stay reachable.
const topbar = $(".topbar");
new ResizeObserver(() => document.documentElement.style.setProperty("--topbar-h", `${topbar.offsetHeight}px`)).observe(topbar);
document.addEventListener("app:refresh", () => render({ keepScroll: true, withParam: false }));
// Confirmation + Undo for every recorded change. A burst (bulk action) becomes one toast;
// views that already showed their own message aren't doubled up.
let pendingChange = null;
document.addEventListener("app:changed", (e) => {
  if (pendingChange) { pendingChange.count++; return; }
  pendingChange = { ...e.detail, count: 1, at: Date.now() };
  setTimeout(() => {
    const c = pendingChange; pendingChange = null;
    if (Date.now() - lastToastAt < 600) return;
    const text = c.count > 1 ? `${c.count} changes saved` : c.text.charAt(0).toUpperCase() + c.text.slice(1);
    toast(text.length > 90 ? `${text.slice(0, 88)}…` : text, "good", { undo: () => { c.undo(); toast("Undone"); } });
  }, 120);
});
document.addEventListener("app:close-drawer", () => closeDrawer());

// Table rows with data-href behave like links (click + Enter).
document.addEventListener("click", (e) => {
  const row = e.target.closest("tr[data-href]");
  if (row && !e.target.closest("a, button, input, select, label")) location.hash = row.dataset.href;
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.matches?.("tr[data-href]")) location.hash = e.target.dataset.href;
  if (e.key === "Escape") { if ($("#palette").open) return; closeDrawer(); closeCopilot(); }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openPalette(); }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") { e.preventDefault(); $("#copilot").classList.contains("open") ? closeCopilot() : openCopilot(); }
});

$("#drawer").addEventListener("click", (e) => { if (e.target.id === "drawer") closeDrawer(); });
$(".drawer-close").addEventListener("click", () => closeDrawer());
$("#ask-ai").addEventListener("click", () => openCopilot());
$("#copilot-close").addEventListener("click", closeCopilot);
$("#copilot-clear").addEventListener("click", () => { state.chat = []; renderCopilot(); });
$("#copilot-messages").addEventListener("click", (e) => { const p = e.target.closest("[data-prompt]"); if (p) sendChat(p.dataset.prompt); });
$("#copilot-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const v = $("#copilot-input").value.trim();
  if (!v) return;
  $("#copilot-input").value = "";
  sendChat(v);
});
$("#copilot-input").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#copilot-form").requestSubmit(); } });
$("#menu").addEventListener("click", () => $(".sidebar").classList.toggle("open"));
$("#reset").addEventListener("click", () => {
  if (sync.mode === "cloud") return toast("Reset only applies to the browser demo. Use Settings → Version history in the shared workspace.", "bad");
  if (confirm("Reset the demo workspace to its original sample data?")) { reset(); closeDrawer(); render(); }
});

// ---------- command palette (⌘K): actions first, then pages, then records ----------
const go = (hash, then) => () => { if (location.hash !== hash) location.hash = hash; else render(); if (then) setTimeout(then, 60); };
const clickWhenReady = (sel) => () => document.querySelector(sel)?.click();
function setTheme(t) { pref("grc-theme", t); applyDisplay(); toast(`Theme: ${t}`); }
function paletteItems(q) {
  q = q.toLowerCase().trim();
  const dark = document.documentElement.dataset.theme === "dark" || (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
  const actions = [
    { icon: "plus", label: "Create task", keys: "new task todo", action: go("#tasks/new") },
    { icon: "sparkles", label: "Run AI gap assessment", keys: "audit readiness", action: go("#assessment", clickWhenReady("#run-assessment")) },
    { icon: "download", label: "Export board report (PDF)", keys: "executive print", action: go("#home/exec", () => window.print()) },
    { icon: "cloud", label: "Request a cloud app review", keys: "saas vendor", action: go("#cloud/new") },
    { icon: "upload", label: "Upload evidence", keys: "file proof", action: go("#evidence/new") },
    { icon: "alert", label: "Log a new risk", keys: "register", action: go("#risks/new") },
    { icon: "sparkles", label: "Ask the AI copilot", keys: "chat question", hint: "⌘J", action: () => openCopilot() },
    { icon: "download", label: "Export evidence index (CSV)", keys: "auditor", action: go("#home/auditor", clickWhenReady("#export-index")) },
    { icon: "settings", label: dark ? "Switch to light mode" : "Switch to dark mode", keys: "theme appearance", action: () => setTheme(dark ? "light" : "dark") },
    { icon: "bolt", label: "New customer security assessment", keys: "azure m365 intune entra scan 499 sell", action: go("#assessments") },
    { icon: "list", label: "Answer a security questionnaire", keys: "sig caiq vendor assessment import excel", action: go("#questionnaires") },
    { icon: "globe", label: "Edit the Trust Center", keys: "public security page share", action: go("#trust") },
    { icon: "globe", label: "Open the public Trust Center", keys: "share link", action: () => window.open(sync.mode === "cloud" ? `/trust/${state.trust?.slug ?? ""}` : "/trust/northwind-demo", "_blank", "noopener") },
    { icon: "layers", label: "Connect Azure", keys: "connector integration", action: go("#connectors/azure") },
    { icon: "layers", label: "Connect AWS", keys: "connector integration", action: go("#connectors/aws") },
    { icon: "book", label: "Map a policy to frameworks", keys: "nist iso soc", action: go("#policies") },
    { icon: "check", label: "Take the product tour", keys: "help onboarding", action: () => startTour() },
  ].map((a) => ({ ...a, group: "Actions", hint: a.hint ?? "Action" }));
  const pages = Object.entries(VIEWS).map(([k, v]) => ({ group: "Pages", icon: v.icon, label: v.label, hint: "Page", href: `#${k}` }));
  const records = [
    ...state.controls.map((c) => ({ icon: "shield", label: `${c.id} ${c.title}`, hint: c.status, href: `#controls/${c.id}` })),
    ...state.risks.map((r) => ({ icon: "alert", label: `${r.id} ${r.title}`, hint: "Risk", href: `#risks/${r.id}` })),
    ...state.evidence.map((e) => ({ icon: "file", label: `${e.id} ${e.name}`, hint: evidenceStatus(e), href: `#evidence/${e.id}` })),
    ...(state.audits[0]?.requests ?? []).map((r) => ({ icon: "clipboard", label: `${r.id} ${r.title}`, hint: r.status, href: `#audits/${r.id}` })),
    ...state.cloud.map((r) => ({ icon: "cloud", label: `${r.id} ${r.app.name}`, hint: r.status, href: `#cloud/${r.id}` })),
    ...state.vendors.map((v) => ({ icon: "building", label: v.name, hint: "Vendor", href: `#vendors/${v.id}` })),
    ...state.tasks.filter((t) => t.status !== "Done").map((t) => ({ icon: "check", label: `${t.id} ${t.title}`, hint: t.status, href: "#tasks" })),
  ].map((r) => ({ ...r, group: "Records" }));
  if (!q) return [...actions.slice(0, 7), ...pages.slice(0, 6)];
  const words = q.split(/\s+/);
  const hit = (i) => words.every((w) => `${i.label} ${i.keys ?? ""}`.toLowerCase().includes(w));
  return [...actions.filter(hit).slice(0, 5), ...pages.filter(hit).slice(0, 4), ...records.filter(hit).slice(0, 8)];
}
let palIndex = 0, palList = [];
function drawPalette() {
  palList = paletteItems($("#palette-input").value);
  palIndex = Math.min(palIndex, Math.max(0, palList.length - 1));
  let group = "";
  $("#palette-list").innerHTML = palList.map((i, n) => {
    const head = i.group !== group ? `<li class="pal-group" role="presentation">${esc((group = i.group))}</li>` : "";
    return `${head}<li class="${n === palIndex ? "active" : ""}" data-i="${n}" role="option" aria-selected="${n === palIndex}">${icon(i.icon, 16)}<span>${esc(i.label)}</span><small>${esc(i.hint)}</small></li>`;
  }).join("") || `<li class="muted pal-empty">No matches. Try a control ID like IAM-03, or "create task".</li>`;
  $("#palette-list .active")?.scrollIntoView({ block: "nearest" });
}
function choose(i) {
  const item = palList[i];
  if (!item) return;
  $("#palette").close();
  if (item.action) item.action(); else location.hash = item.href;
}
function openPalette() { closeCopilot(); $("#palette-input").value = ""; palIndex = 0; drawPalette(); $("#palette").showModal(); $("#palette-input").focus(); }
$("#search-btn").addEventListener("click", openPalette);
$("#palette-input").addEventListener("input", () => { palIndex = 0; drawPalette(); });
$("#palette-input").addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) { e.preventDefault(); palIndex = Math.min(palIndex + 1, palList.length - 1); drawPalette(); }
  if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) { e.preventDefault(); palIndex = Math.max(palIndex - 1, 0); drawPalette(); }
  if (e.key === "Enter") { e.preventDefault(); choose(palIndex); }
});
$("#palette-list").addEventListener("click", (e) => { const li = e.target.closest("[data-i]"); if (li) choose(+li.dataset.i); });
$("#palette").addEventListener("click", (e) => { if (e.target.id === "palette") $("#palette").close(); });

// ---------- tooltip for any [data-tip] ----------
const tip = $("#tooltip");
document.addEventListener("pointerover", (e) => {
  const t = e.target.closest?.("[data-tip]");
  if (!t) return;
  tip.textContent = t.dataset.tip;
  tip.hidden = false;
});
document.addEventListener("pointermove", (e) => {
  if (tip.hidden) return;
  if (!e.target.closest?.("[data-tip]")) { tip.hidden = true; return; }
  const x = Math.min(e.clientX + 14, window.innerWidth - tip.offsetWidth - 8);
  tip.style.transform = `translate(${x}px, ${e.clientY + 16}px)`;
});
document.addEventListener("pointerout", (e) => { if (e.target.closest?.("[data-tip]") && !e.relatedTarget?.closest?.("[data-tip]")) tip.hidden = true; });

// ---------- keyboard: j/k move through list rows, Enter opens ----------
document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]") || $("#palette").open) return;
  if (e.key !== "j" && e.key !== "k") return;
  const rows = $$("#view tr[data-href]");
  if (!rows.length) return;
  e.preventDefault();
  const cur = rows.findIndex((r) => r.classList.contains("active") || r === document.activeElement);
  const next = rows[Math.max(0, Math.min(rows.length - 1, cur + (e.key === "j" ? 1 : -1)))] ?? rows[0];
  next.focus();
  // With the docked panel open, moving also opens the next item (master-detail).
  if (!$("#drawer").hidden && $("#drawer").classList.contains("docked")) location.hash = next.dataset.href;
  else rows.forEach((r) => r.classList.toggle("active", r === next));
});

// ---------- display: theme and density (per viewer, remembered in this browser) ----------
const pref = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } return v; };
function applyDisplay() {
  const theme = pref("grc-theme") ?? "system", density = pref("grc-density") ?? "comfortable";
  if (theme === "system") document.documentElement.removeAttribute("data-theme"); else document.documentElement.dataset.theme = theme;
  if (density === "compact") document.documentElement.dataset.density = "compact"; else document.documentElement.removeAttribute("data-density");
  $$("[data-theme-opt]").forEach((b) => b.classList.toggle("active", b.dataset.themeOpt === theme));
  $$("[data-density-opt]").forEach((b) => b.classList.toggle("active", b.dataset.densityOpt === density));
}
$(".skip-link")?.addEventListener("click", (e) => {
  e.preventDefault();
  const main = $("#view");
  main?.focus();
  main?.scrollIntoView({ block: "start" });
});
$("#tour-btn").addEventListener("click", () => { $("#display-menu").hidden = true; startTour(); });
$("#display-btn").addEventListener("click", (e) => { e.stopPropagation(); $("#display-menu").hidden = !$("#display-menu").hidden; applyDisplay(); });
$("#display-menu").addEventListener("click", (e) => {
  e.stopPropagation();
  const t = e.target.closest("[data-theme-opt]"), d = e.target.closest("[data-density-opt]");
  if (t) pref("grc-theme", t.dataset.themeOpt);
  if (d) pref("grc-density", d.dataset.densityOpt);
  applyDisplay();
});
document.addEventListener("click", (e) => { if (!e.target.closest(".display")) $("#display-menu").hidden = true; });
applyDisplay();

// ---------- Microsoft sign-in ----------
const MS_LOGO = `<svg width="16" height="16" viewBox="0 0 21 21" aria-hidden="true"><rect x="1" y="1" width="9" height="9" fill="#f25022"/><rect x="11" y="1" width="9" height="9" fill="#7fba00"/><rect x="1" y="11" width="9" height="9" fill="#00a4ef"/><rect x="11" y="11" width="9" height="9" fill="#ffb900"/></svg>`;
const initialsOf = (name) => name.split(/[\s,]+/).filter(Boolean).map((p) => p[0]).join("").slice(0, 2).toUpperCase();

function renderAuth() {
  const slot = $("#auth"), me = $("#me");
  if (session.user) {
    slot.innerHTML = "";
    me.innerHTML = `<button class="user-btn" id="user-btn" type="button" aria-haspopup="true"><span class="avatar" data-hue="#2a78d6" data-size="30">${esc(initialsOf(session.user.name))}</span></button>
      <div class="user-menu" id="user-menu" hidden><div class="user-id">${MS_LOGO}<div><b>${esc(session.user.name)}</b><small>${esc(session.user.email)}</small></div></div>
      <p class="fine muted">Signed in with Microsoft Entra ID${aiModeLabel()}</p><a class="btn sm" href="/auth/logout">Sign out</a></div>`;
    $("#user-btn").addEventListener("click", (e) => { e.stopPropagation(); $("#user-menu").hidden = !$("#user-menu").hidden; });
    document.addEventListener("click", (e) => { if (!e.target.closest("#me")) $("#user-menu").hidden = true; });
  } else {
    slot.innerHTML = session.authEnabled ? `<a class="btn ms" href="/auth/login">${MS_LOGO}<span>Sign in</span></a>` : "";
    me.innerHTML = avatar("u4", 30);
  }
  hydrate($(".topbar"));
}
const aiModeLabel = () => (document.querySelector("#ai-status.live") ? " · live AI enabled" : "");

const signinError = location.hash.match(/[?&]signin=([^&]+)/);
if (signinError) { toast(decodeURIComponent(signinError[1]), "bad"); history.replaceState(null, "", "#dashboard"); }

// ---------- boot ----------
// ---------- shared workspace ----------
function renderChrome() {
  const chip = $("#sync-status"), banner = $(".demo-banner");
  $(".org b").textContent = org().name;
  $(".org small").textContent = sync.mode === "cloud" ? `Shared workspace · ${sync.role}` : "Demo workspace";
  $(".org-logo").textContent = (org().name[0] ?? "W").toUpperCase();
  if (sync.mode !== "cloud") { chip.hidden = true; return; }
  banner.classList.add("shared");
  banner.textContent = `Shared workspace for ${org().name}. Changes save automatically and are recorded in the audit log (Settings → Workspace).`;
  const label = { saved: "Saved", saving: "Saving…", error: "Not saved", readonly: "Read-only" }[sync.status];
  chip.hidden = false;
  chip.className = `sync-chip ${sync.status}`;
  chip.innerHTML = `${sync.status === "saving" ? `<span class="spinner"></span>` : icon(sync.status === "error" ? "alert" : sync.status === "readonly" ? "shield" : "check", 14)}<span>${label}</span>`;
  chip.dataset.tip = sync.status === "error" ? sync.error : sync.status === "readonly" ? "Your role is auditor (read-only). An admin can change it in Settings → Workspace." : `Version ${sync.version} · shared with your organization`;
}
document.addEventListener("sync:status", renderChrome);
document.addEventListener("sync:conflict", () => { toast("Merged your changes with a teammate's latest save"); render({ keepScroll: true, withParam: false }); });
document.addEventListener("sync:readonly", () => toast("You have read-only access, so changes won't be saved", "bad"));
document.addEventListener("sync:denied", (e) => { toast(e.detail, "bad"); render({ keepScroll: true, withParam: false }); });

async function connectWorkspace() {
  if (!session.sharedWorkspace || !session.user) return;
  const res = await fetch("/api/workspace");
  const d = await res.json().catch(() => ({}));
  if (!res.ok) { if (res.status === 404) toast(d.error, "bad"); return; }
  const me = session.user.email.toLowerCase();
  if (d.data) {
    enterCloud(d, me);
    // Make sure the signed-in person can be picked as an owner.
    if (!people().some((p) => p.id === me) && sync.role !== "auditor") { state.people = [...people(), { id: me, name: session.user.name, role: sync.role }]; save(); }
    if (sync.role !== "auditor" && recordReadiness()) save();
    await loadAutomation();
    renderChrome(); render({ keepScroll: true, withParam: false });
    return;
  }
  if (d.role === "employee") {
    // Portal-only account: no workspace data is ever loaded.
    Object.assign(sync, { mode: "employee", role: "employee", workspace: d.workspace });
    portal.reset();
    $(".demo-banner").classList.add("shared");
    $(".demo-banner").textContent = `${d.workspace.name}: your security tasks. Policy acceptance and training are recorded for your organization's compliance program.`;
    $(".org b").textContent = d.workspace.name; $(".org small").textContent = "Employee";
    location.hash = "#portal"; render();
    return;
  }
  if (d.role !== "admin") return toast("Your organization's shared workspace hasn't been set up yet. Ask your admin to sign in.", "bad");
  openDrawer(`<div class="drawer-head"><p class="eyebrow">${icon("building", 13)} ${esc(d.workspace.name)}</p><h2>Create your shared workspace</h2>
      <p class="muted">Your organization's GRC data will be stored on the server, shared with colleagues who sign in, and every change will be recorded in an audit log. Choose a starting point:</p></div>
    <div class="providers setup">
      <button class="provider" type="button" data-start="clean"><span class="provider-icon">${icon("shield", 20)}</span><b>Clean start (recommended)</b><small class="muted">The 20-control library mapped to all frameworks, nothing marked done, no sample people, risks or vendors.</small></button>
      <button class="provider" type="button" data-start="browser"><span class="provider-icon">${icon("upload", 20)}</span><b>Copy this browser's data</b><small class="muted">Moves what you've done in the demo here, including the fictional Northwind sample data.</small></button>
      <button class="provider" type="button" data-start="sample"><span class="provider-icon">${icon("sparkles", 20)}</span><b>Sample data</b><small class="muted">Fresh fictional Northwind data for training or demos.</small></button>
    </div>
    <label>Organization name<input id="ws-name" maxlength="120" value="${esc(d.workspace.name)}"></label>`, { modal: true });
  $("#drawer-body").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-start]");
    if (!b) return;
    const name = $("#ws-name").value.trim() || d.workspace.name;
    let data;
    if (b.dataset.start === "clean") data = cleanTemplate(name, { id: me, name: session.user.name });
    else {
      if (b.dataset.start === "sample") reset(); // fresh sample data (also resets this browser's demo copy)
      const { chat: _c, ...current } = state; void _c;
      data = { ...structuredClone(current), org: { ...org(), name } };
    }
    enterCloud({ ...d, data, version: 0 }, me);
    state.activity.unshift({ at: Date.now(), who: me, text: "created the shared workspace" });
    sync.pending.push(`created the shared workspace (${b.dataset.start} start)`);
    save(); closeDrawer(true); renderChrome(); render();
    toast("Shared workspace created");
  });
}

renderAuth();
lastHash = location.hash;
// The page shows a loading skeleton (index.html) until we know whether this visitor gets the
// demo or their organization's shared workspace, so fictional data never flashes for real users.
let booted = false;
const boot = () => { if (!booted) { booted = true; render(); } };
setTimeout(boot, 3000); // status endpoint slow or unreachable: show the demo anyway
loadAutomation().then(() => { if (booted) render({ keepScroll: true, withParam: false }); }); // connector catalog (and demo sample results)
loadStatus().then(async (mode) => {
  const el = $("#ai-status");
  const label = mode === "live" || mode === "workers-ai" ? `AI: ${aiName()}` : session.liveAiNeedsSignin ? "Sign in for live AI" : "AI: rule-based (offline)";
  el.innerHTML = `${icon("sparkles", 13)} ${label}`;
  el.classList.toggle("live", mode === "live" || mode === "workers-ai");
  el.dataset.tip = mode === "live" ? `Every AI feature uses ${aiName()} via the ${aiHost()}`
    : mode === "workers-ai" ? `Every AI feature uses ${aiName()} on ${aiHost()}. When the daily allowance is used up, results fall back to rule-based analysis and are labelled that way.`
    : session.liveAiNeedsSignin ? "Live AI is available after signing in with Microsoft" : "AI buttons return rule-based results";
  renderAuth();
  if (session.sharedWorkspace && session.user) await connectWorkspace().catch((err) => console.error("workspace connect failed", err));
  if (booted) render({ keepScroll: true, withParam: false }); else boot(); // AI copy names the model that is actually answering
  if (sync.mode !== "cloud") maybeAutoTour();
});
