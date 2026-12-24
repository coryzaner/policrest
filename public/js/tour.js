// First-run spotlight tour. Shown once per browser (remembered in localStorage) and
// restartable from the command palette or the Display menu.
import { $, esc, icon } from "./ui.js";

const KEY = "grc-tour-done";
const STEPS = [
  { hash: "#dashboard", sel: ".hero-score .ring", title: "This is your program readiness score",
    body: "One number for audit readiness across every framework. It weights each control by implementation status and discounts controls without current evidence." },
  { hash: "#dashboard", sel: '#nav a[href="#evidence"]', title: "Evidence lives here, with freshness tracking",
    body: "Every artifact records when it was collected and when it expires, so you see stale proof before an auditor does." },
  { hash: "#dashboard", sel: '#nav a[href="#baseline"]', title: "Violations surface automatically",
    body: "Detection rules check connected sources (Azure, AWS, Microsoft 365) against your NIST 800-53 baseline and list what's out of policy." },
  { hash: "#dashboard", sel: "#ask-ai", title: "Ask the AI copilot anything",
    body: "Questions are answered from this workspace's controls, evidence, risks and audits. Press ⌘J (Ctrl+J) from anywhere." },
  { hash: "#dashboard", sel: "#search-btn", title: "Jump anywhere, do anything",
    body: "Press ⌘K (Ctrl+K) to open a control like IAM-03, create a task, run an assessment or export the board report." },
];

let i = 0, layer = null, spot = null, pop = null, onKey = null, onResize = null, placeTimer = 0;

const done = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return true; } };
const markDone = () => { try { localStorage.setItem(KEY, "1"); } catch { /* storage unavailable */ } };

/** Auto-start for first-time visitors of the demo (never during print or on tiny screens). */
export function maybeAutoTour() {
  if (done() || matchMedia("print").matches || window.innerWidth < 700) return;
  setTimeout(() => { if (!layer && !document.querySelector("#drawer:not([hidden]), dialog[open]")) startTour(); }, 900);
}

export function startTour() {
  endTour(false);
  i = 0;
  layer = document.createElement("div");
  layer.className = "tour";
  layer.innerHTML = `<div class="tour-spot"></div><div class="tour-pop" role="dialog" aria-modal="true" aria-labelledby="tour-title"></div>`;
  document.body.append(layer);
  spot = $(".tour-spot", layer); pop = $(".tour-pop", layer);
  layer.addEventListener("click", (e) => {
    if (e.target.closest("[data-tour-next]")) step(1);
    else if (e.target.closest("[data-tour-back]")) step(-1);
    else if (e.target.closest("[data-tour-skip]") || e.target === layer) endTour();
  });
  onKey = (e) => {
    if (e.key === "Escape") { e.stopPropagation(); endTour(); }
    if (e.key === "ArrowRight") step(1);
    if (e.key === "ArrowLeft") step(-1);
  };
  onResize = () => place();
  document.addEventListener("keydown", onKey, true);
  window.addEventListener("resize", onResize);
  show();
}

function step(d) {
  const n = i + d;
  if (n >= STEPS.length) return endTour();
  if (n < 0) return;
  i = n; show();
}

function show() {
  const stepIndex = i;
  const s = STEPS[stepIndex];
  const hashChanged = location.hash.split("/")[0] !== s.hash;
  if (hashChanged) location.hash = s.hash;
  // Update the active step in the DOM before measuring the spotlight target.
  pop.innerHTML = `<p class="tour-count">${stepIndex + 1} of ${STEPS.length}</p><h3 id="tour-title">${esc(s.title)}</h3><p>${esc(s.body)}</p>
    <div class="tour-actions"><button type="button" class="btn sm ghost" data-tour-skip>${stepIndex === STEPS.length - 1 ? "Close" : "Skip tour"}</button>
      <span>${stepIndex ? `<button type="button" class="btn sm" data-tour-back>Back</button>` : ""}
      <button type="button" class="btn sm primary" data-tour-next>${stepIndex === STEPS.length - 1 ? "Finish" : `Next ${icon("arrow", 13)}`}</button></span></div>
    <div class="tour-dots">${STEPS.map((_, n) => `<i class="${n === stepIndex ? "on" : ""}"></i>`).join("")}</div>`;
  clearTimeout(placeTimer);
  const sync = () => {
    if (!layer || i !== stepIndex) return;
    place(stepIndex);
    pop.querySelector("[data-tour-next]")?.focus();
  };
  if (hashChanged) placeTimer = setTimeout(sync, 220);
  else {
    sync();
    requestAnimationFrame(sync);
  }
}

function place(stepIndex = i) {
  if (!layer) return;
  const el = document.querySelector(STEPS[stepIndex].sel);
  const r = el?.getBoundingClientRect();
  const visible = r && r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth;
  const vw = innerWidth, vh = innerHeight, pw = Math.min(340, vw - 32);
  pop.style.width = `${pw}px`;
  if (!visible) {
    // Target off-screen (e.g. collapsed sidebar on a phone): centre the card, dim everything.
    spot.classList.add("none");
    pop.style.left = `${(vw - pw) / 2}px`; pop.style.top = `${Math.max(16, vh / 2 - 110)}px`;
    return;
  }
  el.scrollIntoView({ block: "nearest" });
  const pad = 6, b = el.getBoundingClientRect();
  spot.classList.remove("none");
  Object.assign(spot.style, { left: `${b.left - pad}px`, top: `${b.top - pad}px`, width: `${b.width + pad * 2}px`, height: `${b.height + pad * 2}px` });
  const ph = pop.offsetHeight || 200;
  // Prefer the right side of the target, then below, then above; always inside the viewport.
  let left = b.right + 16, top = b.top;
  if (left + pw > vw - 16) { left = Math.min(Math.max(16, b.left), vw - pw - 16); top = b.bottom + 14; }
  if (top + ph > vh - 16) top = Math.max(16, b.top - ph - 14);
  pop.style.left = `${left}px`; pop.style.top = `${Math.max(16, Math.min(top, vh - ph - 16))}px`;
}

export function endTour(remember = true) {
  if (remember) markDone();
  clearTimeout(placeTimer);
  layer?.remove(); layer = null;
  if (onKey) document.removeEventListener("keydown", onKey, true);
  if (onResize) window.removeEventListener("resize", onResize);
  onKey = onResize = null;
}
