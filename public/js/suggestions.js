// Proactive suggestion cards: deterministic rules over the workspace and connector
// results, each with a one-click action. Dismissals are remembered per suggestion for
// 14 days (stored with the workspace so teammates don't see the same nag twice).
import { state, save, log, addTask, user, people, evidenceFor, evidenceStatus, daysUntil, checksFor, ME, today } from "./store.js";

const SNOOZE_DAYS = 14;
const dismissed = (id) => (state.dismissedSuggestions ?? {})[id] >= today();

export function dismiss(id) {
  state.dismissedSuggestions = Object.fromEntries(Object.entries(state.dismissedSuggestions ?? {}).filter(([, until]) => until >= today()));
  state.dismissedSuggestions[id] = new Date(Date.now() + SNOOZE_DAYS * 86400000).toISOString().slice(0, 10);
  save();
}

const hasTask = (pred) => state.tasks.some((t) => t.status !== "Done" && pred(t));

/** Returns suggestions, most important first. `mine` limits to items owned by the current person. */
export function suggestions({ mine = false } = {}) {
  const out = [];
  const mineOk = (owner) => !mine || owner === ME;

  // 1. Automated checks say a control works but it isn't marked implemented.
  for (const c of state.controls) {
    const rs = checksFor(c.id).filter((r) => r.status !== "na");
    const ev = evidenceFor(c.id), evidenceOk = !ev.length || ev.some((e) => evidenceStatus(e) !== "Expired");
    if (c.status !== "Implemented" && rs.length && rs.every((r) => r.status === "pass") && evidenceOk && mineOk(c.owner)) {
      out.push({ id: `impl:${c.id}`, rank: 1, icon: "check", title: `Mark ${c.id} ${c.title} as implemented?`,
        why: `${rs.length} automated check${rs.length > 1 ? "s" : ""} pass (${rs.map((r) => r.def.title).join("; ")}). The control is still "${c.status}".`,
        action: "Mark implemented", href: `#controls/${c.id}`,
        apply() { c.status = "Implemented"; log(`marked ${c.id} implemented based on passing automated checks`); } });
    }
  }
  // 2. Failing automated checks with no remediation task.
  for (const c of state.controls) {
    for (const r of checksFor(c.id).filter((x) => x.status === "fail")) {
      if (hasTask((t) => t.title.startsWith(r.def.title)) || !mineOk(c.owner)) continue;
      out.push({ id: `fix:${r.connector.id}:${r.check_id}`, rank: 0, icon: "alert", title: `Create a task to fix "${r.def.title}"`,
        why: `${r.connector.name}: ${r.summary} Mapped to ${r.def.controls.join(", ")}; owner team ${r.def.team}.`,
        action: "Create task", href: `#connectors/${r.connector.id}`,
        apply() { addTask({ title: `${r.def.title}: ${r.def.remediation}`.slice(0, 200), controls: r.def.controls, assignee: c.owner, priority: ["Critical", "High"].includes(r.def.severity) ? "High" : "Medium", dueInDays: r.def.severity === "Critical" ? 7 : 30, source: "AI" }); } });
      break;
    }
  }
  // 3. Evidence expiring within 14 days without a refresh task.
  for (const e of state.evidence) {
    const n = daysUntil(e.expires);
    if (n < 0 || n > 14 || hasTask((t) => t.title.includes(e.name)) || !mineOk(e.owner)) continue;
    out.push({ id: `ev:${e.id}`, rank: 2, icon: "file", title: `${e.name} expires in ${n} day${n === 1 ? "" : "s"}. Assign a refresh to ${user(e.owner).name}?`,
      why: `It proves ${e.controls.join(", ")}. Once it expires, those controls lose current evidence and readiness drops.`,
      action: "Assign refresh", href: `#evidence/${e.id}`,
      apply() { addTask({ title: `Re-collect evidence: ${e.name}`, controls: e.controls, assignee: e.owner, priority: n <= 5 ? "High" : "Medium", dueInDays: Math.max(1, n - 1) }); } });
  }
  // 4. Already-expired evidence.
  for (const c of state.controls) {
    const ev = evidenceFor(c.id);
    if (ev.length && ev.every((e) => evidenceStatus(e) === "Expired") && !hasTask((t) => t.controls.includes(c.id) && t.title.startsWith("Refresh evidence")) && mineOk(c.owner)) {
      out.push({ id: `stale:${c.id}`, rank: 1, icon: "refresh", title: `All evidence for ${c.id} has expired`,
        why: `${c.title} has ${ev.length} evidence item${ev.length > 1 ? "s" : ""}, all expired. An auditor would treat the control as unevidenced.`,
        action: "Create task", href: `#controls/${c.id}`,
        apply() { addTask({ title: `Refresh evidence for ${c.id} ${c.title}`, controls: [c.id], assignee: c.owner, priority: "High", dueInDays: 7 }); } });
    }
  }
  // 5. Overdue tasks: nudge priority.
  for (const t of state.tasks.filter((x) => x.status !== "Done" && daysUntil(x.due) < -3 && x.priority !== "High" && mineOk(x.assignee))) {
    out.push({ id: `late:${t.id}`, rank: 3, icon: "clock", title: `${t.id} is ${-daysUntil(t.due)} days late. Raise to high priority?`,
      why: `"${t.title}" is assigned to ${user(t.assignee).name}.`, action: "Raise priority", href: "#tasks",
      apply() { t.priority = "High"; log(`raised ${t.id} to high priority (overdue)`); } });
  }
  // 6. Audit requests due within 7 days with no response.
  for (const a of state.audits ?? []) for (const r of a.requests.filter((x) => ["Open", "Needs info"].includes(x.status) && daysUntil(x.due) <= 7 && !x.response && mineOk(x.assignee))) {
    out.push({ id: `pbc:${r.id}`, rank: 0, icon: "clipboard", title: `${r.id} "${r.title}" is due ${daysUntil(r.due) < 0 ? "and overdue" : `in ${daysUntil(r.due)} days`}`,
      why: `No response drafted yet. Assigned to ${user(r.assignee).name}. AI can draft one from the linked controls and evidence.`,
      action: "Open request", href: `#audits/${r.id}`, navigate: true });
  }
  // 7. Policies overdue for review.
  for (const p of state.policies.filter((x) => x.next && daysUntil(x.next) < 0 && mineOk(x.owner))) {
    out.push({ id: `pol:${p.id}`, rank: 2, icon: "book", title: `${p.title} review is ${-daysUntil(p.next)} days overdue`,
      why: "Annual policy review is a common audit exception (SOC 2 CC5.3, ISO 27001 A.5.1).", action: "Create review task", href: `#policies/${p.id}`,
      apply() { addTask({ title: `Review and re-approve ${p.title}`, assignee: p.owner, priority: "Medium", dueInDays: 14 }); } });
  }
  // 8. Controls owned by someone who isn't in the people list.
  if (!mine) for (const c of state.controls.filter((x) => !people().some((p) => p.id === x.owner)).slice(0, 1)) {
    out.push({ id: `owner:${c.id}`, rank: 4, icon: "shield", title: `${c.id} has no current owner`, why: "Every control needs a named owner for audits.",
      action: "Assign to me", href: `#controls/${c.id}`, apply() { c.owner = ME; log(`took ownership of ${c.id}`); } });
  }
  return out.filter((s) => !dismissed(s.id)).sort((a, b) => a.rank - b.rank);
}
