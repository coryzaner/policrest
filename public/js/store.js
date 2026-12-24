import * as seed from "./data.js";

// Browser-only state: this is a public demo, nothing is sent to a database.
const KEY = "sentinel-grc-v3";
const fresh = () => ({
  controls: structuredClone(seed.CONTROLS),
  evidence: structuredClone(seed.EVIDENCE),
  risks: structuredClone(seed.RISKS),
  audits: structuredClone(seed.AUDITS),
  tasks: structuredClone(seed.TASKS),
  policies: structuredClone(seed.POLICIES),
  vendors: structuredClone(seed.VENDORS),
  cloud: structuredClone(seed.CLOUD_REVIEWS),
  trust: structuredClone(seed.TRUST),
  trustRequests: structuredClone(seed.TRUST_REQUESTS),
  activity: structuredClone(seed.ACTIVITY),
  assessment: null,
  settings: { policyStorage: "local", sharepoint: { siteUrl: "", library: "Documents", folder: "Policies", driveId: "", siteName: "", siteWebUrl: "" } },
  chat: [],
});

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s?.controls) return s;
  } catch { /* storage unavailable or corrupt */ }
  return fresh();
}

export let state = load();
// The workspace as of the last save: what Undo goes back to.
const workspaceJSON = () => { const { chat: _c, ...rest } = state; void _c; return JSON.stringify(rest); };
let lastSaved = workspaceJSON();
/** Current person's id in state.people (demo: Sam Okafor, GRC Lead). Live binding: updated in shared mode. */
export let ME = "u4";
/** Filled from /api/status: Microsoft sign-in state for this visitor. */
/** Latest connector catalog and check results for the shared workspace (empty in the demo). */
export const automation = { catalog: [], connections: [], results: [], runs: [], loaded: false };
export async function loadAutomation() {
  try {
    const d = await (await fetch("/api/connectors")).json();
    Object.assign(automation, { catalog: d.catalog ?? [], connections: d.connections ?? [], results: d.results ?? [], runs: d.runs ?? [], loaded: true });
  } catch { automation.loaded = true; }
  return automation;
}
/** Automated check results that provide evidence for a control. */
export function checksFor(controlId) {
  const results = sync.mode === "cloud" ? automation.results : seed.DEMO_AUTOMATION.results; // demo: labelled sample data
  return results.flatMap((r) => {
    const def = automation.catalog.find((c) => c.id === r.connector)?.checks.find((c) => c.id === r.check_id);
    return def?.controls.includes(controlId) ? [{ ...r, def, connector: automation.catalog.find((c) => c.id === r.connector) }] : [];
  });
}
/** Adds library controls that connectors map to but an older workspace lacks (e.g. NET-01). */
export function ensureControls(ids) {
  let added = 0;
  for (const id of ids) {
    if (state.controls.some((c) => c.id === id)) continue;
    const lib = seed.CONTROLS.find((c) => c.id === id);
    if (lib) { state.controls.push({ ...structuredClone(lib), status: "Not implemented", implementation: "", tests: [], owner: ME }); added++; }
  }
  return added;
}

export const session = { authEnabled: false, user: null, liveAiNeedsSignin: false, sharedWorkspace: false };

// ---------- shared workspace sync (D1 via /api/workspace) ----------
/** mode "local": demo data in this browser. mode "cloud": the organization's shared workspace. */
export const sync = { mode: "local", version: 0, role: null, workspace: null, status: "saved", error: "", pending: [], inflight: false, warnedReadonly: false };
const CHAT_KEY = "sentinel-grc-chat";
const emit = () => document.dispatchEvent(new CustomEvent("sync:status"));
let pushTimer = 0;
let base = null; // last document known to match the server at sync.version

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Three-way merge of workspace documents: keeps both people's edits unless they touched the same item (then local wins). */
export function merge3(b, l, r) {
  const out = {};
  for (const k of new Set([...Object.keys(r ?? {}), ...Object.keys(l ?? {})])) {
    const bk = b?.[k], lk = l?.[k], rk = r?.[k];
    if (same(lk, bk)) out[k] = rk;
    else if (same(rk, bk)) out[k] = lk;
    else if (Array.isArray(lk) && Array.isArray(rk)) out[k] = mergeList(Array.isArray(bk) ? bk : [], lk, rk);
    else out[k] = lk;
    if (out[k] === undefined) delete out[k];
  }
  return out;
}
function mergeList(b, l, r) {
  const hasIds = [...b, ...l, ...r].every((x) => x && typeof x === "object" && "id" in x);
  if (!hasIds) return [...r, ...l.filter((x) => !b.some((y) => same(x, y)) && !r.some((y) => same(x, y)))]; // e.g. activity feed
  const key = (x) => String(x.id), bm = new Map(b.map((x) => [key(x), x])), lm = new Map(l.map((x) => [key(x), x])), rm = new Map(r.map((x) => [key(x), x]));
  const out = [];
  for (const id of [...rm.keys(), ...[...lm.keys()].filter((k) => !rm.has(k))]) {
    const bi = bm.get(id), li = lm.get(id), ri = rm.get(id);
    if (!li && bi && same(ri, bi)) continue; // deleted locally, untouched remotely
    if (!ri && bi && same(li, bi)) continue; // deleted remotely, untouched locally
    if (!li) { out.push(ri); continue; }
    if (!ri) { out.push(li); continue; }
    out.push(same(li, bi) ? ri : same(ri, bi) ? li : li);
  }
  return out;
}

export function save() {
  if (sync.mode === "cloud") {
    try { localStorage.setItem(CHAT_KEY, JSON.stringify(state.chat ?? [])); } catch { /* storage unavailable */ }
    if (sync.role === "auditor") {
      sync.status = "readonly";
      if (!sync.warnedReadonly) { sync.warnedReadonly = true; document.dispatchEvent(new CustomEvent("sync:readonly")); }
      return emit();
    }
    sync.status = "saving"; emit();
    lastSaved = workspaceJSON();
    clearTimeout(pushTimer);
    pushTimer = setTimeout(push, 700);
    return;
  }
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage unavailable */ }
  lastSaved = workspaceJSON();
}
export function reset() { state = fresh(); save(); }

const restoreFrom = (json) => () => {
  state = { ...JSON.parse(json), chat: state.chat };
  if (sync.mode === "cloud") sync.pending.push("undid their last change");
  save();
  document.dispatchEvent(new CustomEvent("app:refresh"));
};
/** Snapshot for undo: returns a function that puts the workspace back (chat is untouched). */
export const checkpoint = () => restoreFrom(workspaceJSON());

/** Replaces the whole state (shared workspace load, restore, conflict). Chat stays per person. */
export function replaceState(data) {
  let chat = [];
  try { chat = JSON.parse(localStorage.getItem(CHAT_KEY)) ?? []; } catch { /* storage unavailable */ }
  state = { ...LIST_DEFAULTS(), ...data, chat };
  for (const [k, v] of Object.entries(LIST_DEFAULTS())) if (!Array.isArray(state[k])) state[k] = v; // tolerate partial or older documents
  lastSaved = workspaceJSON();
}
function LIST_DEFAULTS() {
  return { controls: [], evidence: [], risks: [], audits: [], tasks: [], policies: [], vendors: [], cloud: [], activity: [] };
}

export function enterCloud({ workspace, role, version, data }, me) {
  Object.assign(sync, { mode: "cloud", workspace, role, version, status: role === "auditor" ? "readonly" : "saved", error: "" });
  if (data) { replaceState(data); base = structuredClone(data); }
  if (me) ME = me;
  emit();
}

async function push() {
  if (sync.inflight) { pushTimer = setTimeout(push, 500); return; }
  sync.inflight = true;
  const changes = sync.pending.splice(0);
  const { chat: _chat, ...data } = state;
  void _chat;
  try {
    const res = await fetch("/api/workspace", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ baseVersion: sync.version, data, changes }) });
    const d = await res.json().catch(() => ({}));
    if (res.status === 409) {
      if (d.data) {
        // Someone saved first: merge their version with ours and save the result.
        const merged = merge3(base, data, d.data);
        replaceState(merged);
        base = structuredClone(d.data);
        sync.version = d.version;
        sync.pending.unshift(...changes);
        if (!same(merged, d.data)) { sync.status = "saving"; pushTimer = setTimeout(push, 50); }
        else sync.status = "saved";
      }
      document.dispatchEvent(new CustomEvent("sync:conflict"));
    } else if (res.status === 403 && d.revert) {
      // Outside this person's permissions: go back to the last saved version.
      replaceState(structuredClone(base));
      sync.status = "saved";
      document.dispatchEvent(new CustomEvent("sync:denied", { detail: d.error }));
    } else if (!res.ok) {
      sync.status = "error"; sync.error = d.error || `Save failed (${res.status})`;
      sync.pending.unshift(...changes);
    } else {
      sync.version = d.version; base = structuredClone(data); sync.status = sync.pending.length ? "saving" : "saved";
    }
  } catch {
    sync.status = "error"; sync.error = "Offline: changes will retry on the next edit";
    sync.pending.unshift(...changes);
  } finally {
    sync.inflight = false;
    emit();
  }
}

export function log(text, who = ME) {
  const before = lastSaved;
  // Every recorded change gets a confirmation toast with Undo (app.js coalesces bursts).
  if (!(sync.mode === "cloud" && sync.role === "auditor")) document.dispatchEvent(new CustomEvent("app:changed", { detail: { text, undo: restoreFrom(before) } }));
  if (sync.mode === "cloud") sync.pending.push(text);
  state.activity.unshift({ at: Date.now(), who, text });
  state.activity.length = Math.min(state.activity.length, 60);
  save();
}

export const today = () => new Date().toISOString().slice(0, 10);
export const daysUntil = (date) => Math.round((new Date(date) - new Date(today())) / 86400000);
/** People who can own controls and tasks: the workspace's own list, or the demo's fictional staff. */
export const people = () => state.people ?? seed.USERS;
export const user = (id) => people().find((u) => u.id === id) ?? { id, name: id || "Unassigned", role: "" };
export const org = () => state.org ?? seed.ORG;
/** Trust Center settings; older demo copies and new workspaces get a sensible default. */
export function trustCfg() {
  if (!state.trust) {
    state.trust = sync.mode === "cloud"
      ? { enabled: false, slug: "", headline: `Security at ${org().name}`, intro: "", contact: "", showReadiness: false, showControls: true, showPolicies: true, showSubprocessors: true, showMonitoring: true,
          frameworks: Object.fromEntries(seed.FRAMEWORKS.map((f) => [f.id, "Hidden"])), hiddenPolicies: [], documents: [], subprocessors: [], published: null, publishedAt: null }
      : structuredClone(seed.TRUST);
    if (sync.mode !== "cloud") state.trustRequests ??= structuredClone(seed.TRUST_REQUESTS);
  }
  return state.trust;
}
/** Monthly readiness history: the workspace's own record, or the demo's sample trend. */
export const history = () => state.history ?? seed.HISTORY.map((h) => ({ month: monthKey(h.month), score: h.score }));
export const monthKey = (offset = 0) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + offset); return d.toISOString().slice(0, 7); };
export const nextId = (prefix, list, pad = 3) =>
  `${prefix}${String(list.reduce((m, x) => Math.max(m, +x.id.replace(/\D/g, "") || 0), 0) + 1).padStart(pad, "0")}`;

// ---------- derived metrics ----------
export const WEIGHT = { Implemented: 1, "Partially implemented": 0.5, "Not implemented": 0 };
export const STATUSES = Object.keys(WEIGHT);

export function evidenceStatus(e) {
  const left = daysUntil(e.expires);
  return left < 0 ? "Expired" : left <= 30 ? "Expiring" : "Fresh";
}
export const evidenceFor = (controlId) => state.evidence.filter((e) => e.controls.includes(controlId));

/** A control only counts as fully ready when implemented, evidenced, tested, and free of failing checks. */
export function controlHealth(c) {
  const ev = evidenceFor(c.id);
  const last = c.tests[0];
  const issues = [];
  if (c.status !== "Implemented") issues.push(c.status);
  if (!ev.length) issues.push("No evidence");
  else if (ev.every((e) => evidenceStatus(e) === "Expired")) issues.push("Evidence expired");
  if (last?.result === "Fail") issues.push("Failed test");
  if (last?.result === "Exception") issues.push("Open exception");
  if (checksFor(c.id).some((r) => r.status === "fail")) issues.push("Failing check");
  return issues;
}

export function readiness(controls = state.controls) {
  if (!controls.length) return 0;
  const ready = controls.filter((c) => controlHealth(c).length === 0).length;
  return Math.round((ready / controls.length) * 100);
}
export const controlsFor = (fw) => state.controls.filter((c) => c.map[fw]?.length);
export const riskScore = (r) => r.likelihood * r.impact;
export const riskLevel = (n) => (n >= 15 ? "Critical" : n >= 10 ? "High" : n >= 5 ? "Medium" : "Low");

/** Compact JSON the AI endpoints analyze. */
export function snapshot() {
  return {
    organization: org(),
    today: today(),
    frameworks: seed.FRAMEWORKS.map((f) => ({ id: f.id, name: f.name })),
    controls: state.controls.map((c) => ({
      id: c.id, title: c.title, owner: user(c.owner).role, status: c.status, frequency: c.frequency,
      implementation: c.implementation.slice(0, 240), maps: c.map,
      evidence: evidenceFor(c.id).map((e) => ({ name: e.name, status: evidenceStatus(e), automated: e.automated })),
      last_test: c.tests[0]?.result ?? "Never tested",
      checks: checksFor(c.id).map((r) => ({ status: r.status, controls: [c.id] })),
    })),
    checks: state.controls.flatMap((c) => checksFor(c.id).filter((r) => r.status === "fail").map((r) => ({ status: "fail", controls: [c.id], check_id: r.check_id }))),
    risks: state.risks.map((r) => ({ id: r.id, title: r.title, inherent: riskScore(r), residual: r.residual, treatment: r.treatment, status: r.status, controls: r.controls })),
    open_tasks: state.tasks.filter((t) => t.status !== "Done").map((t) => ({ title: t.title, due: t.due, priority: t.priority, controls: t.controls })),
    policies: state.policies.map((p) => ({ title: p.title, status: p.status, next_review: p.next, acknowledged: `${p.acknowledged}/${p.total}` })),
    vendors: state.vendors.map((v) => ({ name: v.name, data_access: v.dataAccess, tier: v.tier })),
    audit: (state.audits ?? []).map((a) => ({ name: a.name, phase: a.phases[a.phase], fieldwork_start: a.fieldworkStart, open_requests: a.requests.filter((r) => r.status !== "Accepted").length })),
  };
}

export function addTask({ title, controls = [], assignee = ME, priority = "Medium", dueInDays = 14, source = "Manual" }) {
  if (state.tasks.some((t) => t.title === title && t.status !== "Done")) return null;
  const task = { id: nextId("T-", state.tasks), title, controls, assignee, due: new Date(Date.now() + dueInDays * 86400000).toISOString().slice(0, 10), priority, status: "To do", source };
  state.tasks.push(task);
  log(`created task ${task.id} ${title}`);
  return task;
}

/** A real workspace's starting point: the control library with nothing marked done yet. */
export function cleanTemplate(orgName, me) {
  return {
    org: { name: orgName, context: "" },
    people: [{ id: me.id, name: me.name, role: "Admin" }],
    controls: structuredClone(seed.CONTROLS).map((c) => ({ ...c, owner: me.id, status: "Not implemented", implementation: "", tests: [] })),
    evidence: [], risks: [], audits: [], tasks: [], vendors: [], cloud: [], history: [],
    policies: [], activity: [{ at: Date.now(), who: me.id, text: "created the shared workspace" }],
    assessment: null,
    settings: { policyStorage: "local", sharepoint: { siteUrl: "", library: "Documents", folder: "Policies", driveId: "", siteName: "", siteWebUrl: "" } },
  };
}

/** Keeps a monthly readiness point so the dashboard trend reflects real history. */
export function recordReadiness() {
  if (!Array.isArray(state.history)) return false;
  const key = monthKey(0), score = readiness();
  const cur = state.history.find((h) => h.month === key);
  if (cur?.score === score) return false;
  if (cur) cur.score = score; else state.history.push({ month: key, score });
  state.history = state.history.slice(-24);
  return true;
}
