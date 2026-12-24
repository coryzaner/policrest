import { FRAMEWORKS } from "../data.js";
import { controlsFor, readiness, controlHealth, evidenceFor, evidenceStatus, user, org } from "../store.js";
import { esc, icon, pill, download, csv, toast } from "../ui.js";
import { ring } from "../charts.js";

let current = "soc2";

export function render(param) {
  if (FRAMEWORKS.some((f) => f.id === param)) current = param;
  const f = FRAMEWORKS.find((x) => x.id === current);
  const cs = controlsFor(f.id);
  // Requirement -> controls (one requirement can be met by several controls).
  const reqs = new Map();
  cs.forEach((c) => c.map[f.id].forEach((r) => reqs.set(r, [...(reqs.get(r) ?? []), c])));
  const sorted = [...reqs.entries()].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
  const met = sorted.filter(([, ctl]) => ctl.every((c) => !controlHealth(c).length)).length;
  return `
  <header class="page-head">
    <div><p class="eyebrow">Frameworks</p><h1>${esc(f.full)}</h1><p class="muted">Requirement coverage from the unified control library.</p></div>
    <div class="head-actions"><button class="btn" id="export" type="button">${icon("download")} ${f.id === "iso" ? "Export Statement of Applicability" : "Export control matrix"}</button></div>
  </header>
  <nav class="seg-control fw-tabs">${FRAMEWORKS.map((x) => `<a href="#frameworks/${x.id}" class="${x.id === current ? "active" : ""}">${esc(x.name)}</a>`).join("")}</nav>
  <section class="grid fw-summary">
    <article class="card center">${ring(readiness(cs), { label: f.name, sub: "readiness" })}</article>
    <article class="card big-stats"><div><strong>${sorted.length}</strong><span>Requirements in scope</span></div><div><strong>${met}</strong><span>Fully met and evidenced</span></div><div><strong>${sorted.length - met}</strong><span>Need work</span></div></article>
  </section>
  <div class="card flush"><div class="table-wrap"><table>
    <thead><tr><th>Requirement</th><th>Satisfied by</th><th>Status</th><th>Evidence</th></tr></thead>
    <tbody>${sorted.map(([req, ctl]) => { const issues = ctl.flatMap(controlHealth);
      const ev = ctl.flatMap((c) => evidenceFor(c.id)), freshEv = ev.filter((e) => evidenceStatus(e) !== "Expired").length;
      return `<tr><td><b>${esc(req)}</b></td>
        <td>${ctl.map((c) => `<a class="tag link-tag" href="#controls/${c.id}">${esc(c.id)}</a> <span class="muted fine">${esc(c.title)}</span>`).join("<br>")}</td>
        <td>${issues.length ? pill("Gaps", "warn") : pill("Met", "good")}${issues.length ? `<br><small class="muted">${esc([...new Set(issues)].join(", "))}</small>` : ""}</td>
        <td>${freshEv}/${ev.length} current</td></tr>`; }).join("")}</tbody>
  </table></div></div>`;
}

export function bind(root) {
  root.querySelector("#export").addEventListener("click", () => {
    const f = FRAMEWORKS.find((x) => x.id === current);
    const rows = controlsFor(f.id).flatMap((c) => c.map[f.id].map((r) =>
      [r, "Yes", c.id, c.title, c.status, user(c.owner).role, evidenceFor(c.id).map((e) => `${e.name} (${evidenceStatus(e)})`).join("; "), c.implementation]));
    rows.sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
    const header = ["Requirement", "Applicable", "Control ID", "Control", "Status", "Owner", "Evidence", "Implementation / justification"];
    download(`${org().name.replace(/\s+/g, "-")}-${f.id}-${f.id === "iso" ? "SoA" : "control-matrix"}.csv`, csv([header, ...rows]));
    toast("Export downloaded");
  });
}
