// Renders a Trust Center snapshot. Used by the public page (/trust/<slug>) and the
// in-app preview, so what admins preview is exactly what visitors see.
import { esc, icon, fmtDate, safeUrl } from "./ui.js";

const TONE = { Certified: "good", Attested: "good", "In progress": "info", Aligned: "neutral" };
const LABEL = { Certified: "Certified", Attested: "Report available", "In progress": "In progress", Aligned: "Aligned" };
const contactHref = (c) => safeUrl(/^https:\/\//.test(c) ? c : `mailto:${c}`);

export function renderTrust(s, { demo = false, preview = false } = {}) {
  const initial = (s.org.name.trim()[0] ?? "T").toUpperCase();
  const checks = s.domains.reduce((n, d) => n + d.controls.length, 0);
  return `<div class="tc ${preview ? "tc-preview" : ""}">
  <header class="tc-bar"><div class="tc-org"><span class="tc-logo">${esc(initial)}</span><div><b>${esc(s.org.name)}</b><small>Trust Center</small></div></div>
    ${s.contact ? `<a class="btn sm" href="${esc(contactHref(s.contact))}" ${/^https/.test(s.contact) ? 'target="_blank" rel="noopener"' : ""}>${icon("send", 14)} Contact security</a>` : ""}</header>
  ${demo ? `<div class="tc-demo">${icon("sparkles", 14)} Sample Trust Center for a fictional company. Requests made here are not sent anywhere.</div>` : ""}
  <section class="tc-hero"><h1>${esc(s.headline)}</h1>${s.intro ? `<p>${esc(s.intro)}</p>` : ""}
    <div class="tc-meta"><span>${icon("clock", 14)} Updated ${esc(fmtDate(s.updated))}</span>${checks ? `<span>${icon("shield", 14)} ${checks} controls in place</span>` : ""}${s.monitoring ? `<span>${icon("refresh", 14)} Continuously monitored</span>` : ""}</div></section>

  ${s.frameworks.length ? `<section class="tc-sec"><h2>Compliance</h2><div class="tc-fws">${s.frameworks.map((f) => `<article class="tc-fw">
      <span class="tc-fw-badge">${icon("shield", 20)}</span><div><b>${esc(f.name)}</b><small>${esc(f.full)}</small></div>
      <span class="pill ${TONE[f.status] ?? "neutral"}"><i></i>${esc(LABEL[f.status] ?? f.status)}</span>
      ${f.readiness !== undefined ? `<div class="tc-ready"><span class="hbar-track"><span class="hbar-fill ${f.readiness >= 80 ? "good" : f.readiness >= 50 ? "warn" : "bad"}" data-w="${f.readiness}"></span></span><small>${f.readiness}% ready</small></div>` : ""}</article>`).join("")}</div></section>` : ""}

  ${s.monitoring ? `<section class="tc-sec tc-monitor">${icon("refresh", 18)}<div><b>Monitored every day</b><p>${s.monitoring.passing} automated security checks passing across ${esc(s.monitoring.sources.join(", "))}. Last checked ${esc(fmtDate(s.monitoring.checkedAt))}.</p></div></section>` : ""}

  ${s.documents.length ? `<section class="tc-sec"><h2>Documents</h2><div class="tc-docs">${s.documents.map((d) => `<article class="tc-doc">
      <span class="tc-doc-icon">${icon(d.access === "request" ? "file" : "download", 18)}</span><div><b>${esc(d.title)}</b>${d.description ? `<small>${esc(d.description)}</small>` : ""}</div>
      ${d.access === "link" ? `<a class="btn sm" href="${esc(safeUrl(d.url))}" target="_blank" rel="noopener noreferrer">View</a>` : `<button class="btn sm primary" type="button" data-request="${esc(d.id)}">${icon("shield", 13)} Request access</button>`}</article>`).join("")}</div></section>` : ""}

  ${s.domains.length ? `<section class="tc-sec"><h2>Security controls</h2><p class="tc-sub">Controls that are implemented and evidenced today.</p><div class="tc-domains">${s.domains.map((dm) => `<article class="tc-domain"><h3>${esc(dm.name)}</h3><ul>${dm.controls.map((c) => `<li>${icon("check", 15)}<span>${esc(c.title)}</span>${c.monitored ? `<em>monitored</em>` : ""}</li>`).join("")}</ul></article>`).join("")}</div></section>` : ""}

  ${s.policies.length ? `<section class="tc-sec"><h2>Policies</h2><ul class="tc-policies">${s.policies.map((p) => `<li>${icon("book", 15)}<span>${esc(p.title)}</span>${p.reviewed ? `<small>Reviewed ${esc(fmtDate(p.reviewed))}</small>` : ""}</li>`).join("")}</ul></section>` : ""}

  ${s.subprocessors.length ? `<section class="tc-sec"><h2>Subprocessors</h2><div class="card flush"><div class="table-wrap"><table><thead><tr><th>Name</th><th>Purpose</th><th>Location</th></tr></thead><tbody>
      ${s.subprocessors.map((x) => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.purpose)}</td><td>${esc(x.location)}</td></tr>`).join("")}</tbody></table></div></div></section>` : ""}

  <footer class="tc-foot"><span>Information is provided by ${esc(s.org.name)} and summarizes its security program; it is not a certification.</span><span>Powered by <b>Policrest</b></span></footer>
</div>`;
}

const requestForm = (doc) => `<form class="tc-form" method="dialog">
  <h2>Request "${esc(doc.title)}"</h2><p class="muted">The security team reviews each request and replies by email.</p>
  <div class="form-grid"><label>Full name<input name="name" required minlength="2" maxlength="120" autocomplete="name"></label>
    <label>Work email<input name="email" type="email" required maxlength="200" autocomplete="email"></label></div>
  <label>Company<input name="company" required minlength="2" maxlength="160" autocomplete="organization"></label>
  <label>Why do you need it? <span class="muted">(optional)</span><textarea name="reason" maxlength="1000" rows="3"></textarea></label>
  <label class="tc-hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
  <label class="tc-nda"><input type="checkbox" name="nda" required><span>I agree to keep the document confidential and use it only to evaluate ${"{{org}}"}'s security.</span></label>
  <p class="error tc-err" hidden></p>
  <div class="tc-form-actions"><button class="btn ghost" type="button" data-close>Cancel</button><button class="btn primary" type="submit">${icon("send", 14)} Send request</button></div></form>`;

/** Wires request buttons. submit(doc, fields) resolves on success or throws an Error. */
export function bindTrust(root, s, submit) {
  let dlg = root.querySelector("dialog.tc-dialog");
  if (!dlg) { dlg = document.createElement("dialog"); dlg.className = "tc-dialog"; root.append(dlg); }
  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-request]");
    if (!b) return;
    const doc = s.documents.find((d) => d.id === b.dataset.request);
    if (!doc) return;
    dlg.innerHTML = requestForm(doc).replace("{{org}}", esc(s.org.name));
    dlg.showModal();
    const form = dlg.querySelector("form"), err = dlg.querySelector(".tc-err");
    dlg.querySelector("[data-close]").addEventListener("click", () => dlg.close());
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      const btn = form.querySelector('[type="submit"]');
      btn.disabled = true; err.hidden = true;
      try {
        await submit(doc, { name: f.name, email: f.email, company: f.company, reason: f.reason ?? "", nda: f.nda === "on", website: f.website ?? "" });
        dlg.innerHTML = `<div class="tc-form tc-done">${icon("check", 28)}<h2>Request sent</h2><p class="muted">The ${esc(s.org.name)} security team will review it and reply to ${esc(f.email)}.</p><div class="tc-form-actions"><button class="btn primary" type="button" data-close>Done</button></div></div>`;
        dlg.querySelector("[data-close]").addEventListener("click", () => dlg.close());
      } catch (x) { err.textContent = x.message; err.hidden = false; btn.disabled = false; }
    });
  });
}
