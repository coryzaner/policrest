// Builds the public Trust Center snapshot from the workspace. Only summaries leave here:
// control titles that are healthy, framework status, policy titles, documents an admin
// chose to list and subprocessors. Never evidence, findings, owners or notes.
import { FRAMEWORKS } from "./data.js";
import { state, org, readiness, controlsFor, controlHealth, checksFor, automation, sync, trustCfg, today } from "./store.js";
import { DEMO_AUTOMATION } from "./data.js";

export const FW_STATUSES = ["Certified", "Attested", "In progress", "Aligned", "Hidden"];

export function buildSnapshot() {
  const t = trustCfg();
  const auto = sync.mode === "cloud" ? automation : { ...DEMO_AUTOMATION, catalog: automation.catalog };
  const frameworks = FRAMEWORKS.filter((f) => (t.frameworks?.[f.id] ?? "Hidden") !== "Hidden").map((f) => ({
    id: f.id, name: f.name, full: f.full, status: t.frameworks[f.id],
    ...(t.showReadiness ? { readiness: readiness(controlsFor(f.id)) } : {}),
  }));
  // Healthy controls only, grouped by domain. Gaps are never published.
  const domains = [];
  if (t.showControls) {
    for (const c of state.controls) {
      if (controlHealth(c).length || c.status !== "Implemented") continue;
      const checks = checksFor(c.id).filter((r) => r.status !== "na");
      if (checks.some((r) => r.status === "fail")) continue;
      let dm = domains.find((x) => x.name === c.domain);
      if (!dm) domains.push((dm = { name: c.domain, controls: [] }));
      dm.controls.push({ title: c.title, monitored: checks.length > 0 && checks.every((r) => r.status === "pass") });
    }
  }
  let monitoring = null;
  if (t.showMonitoring && auto.connections?.length) {
    const rs = (auto.results ?? []).filter((r) => r.status !== "na");
    const names = auto.connections.map((k) => auto.catalog?.find((c) => c.id === k.connector)?.name ?? k.connector);
    const last = auto.connections.map((k) => k.last_run).filter(Boolean).sort().at(-1) ?? "";
    monitoring = { sources: names, passing: rs.filter((r) => r.status === "pass").length, checkedAt: last ? last.slice(0, 10) : today() };
  }
  const hidden = new Set(t.hiddenPolicies ?? []);
  const policies = t.showPolicies
    ? state.policies.filter((p) => p.status === "Approved" && !hidden.has(p.id)).map((p) => ({ title: p.title, reviewed: p.lastReview ?? "" }))
    : [];
  const documents = (t.documents ?? []).filter((x) => x.access !== "hidden" && x.title.trim())
    .map((x) => ({ id: x.id, title: x.title.trim(), description: (x.description ?? "").trim(), access: x.access, ...(x.access === "link" ? { url: x.url } : {}) }));
  const subprocessors = t.showSubprocessors ? (t.subprocessors ?? []).filter((s) => s.name.trim()) : [];
  return { v: 1, org: { name: org().name }, headline: t.headline || `Security at ${org().name}`, intro: t.intro ?? "", contact: t.contact ?? "", updated: today(), frameworks, domains, monitoring, policies, documents, subprocessors };
}

/** Things to fix before publishing (shown in the editor). */
export function publishProblems(t) {
  const out = [];
  if (sync.mode === "cloud" && !/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(t.slug ?? "")) out.push("Choose a page address (3–40 lowercase letters, numbers and hyphens).");
  for (const d of t.documents ?? []) if (d.access === "link" && !/^https:\/\//.test(d.url ?? "")) out.push(`"${d.title || "Untitled document"}" needs an https:// link.`);
  if (t.contact && !/^\S+@\S+\.\S+$/.test(t.contact) && !/^https:\/\//.test(t.contact)) out.push("Security contact should be an email address or https:// link.");
  return out;
}
