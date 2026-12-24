import { state, save, log, nextId, today, evidenceStatus, daysUntil, people, ME } from "../store.js";
import { $, $$, esc, icon, pill, who, list, fmtDate, openDrawer, toast, emptyState } from "../ui.js";
import { api, runAI, modeBadge } from "../ai.js";
import { stack } from "../charts.js";

let show = "All";

export function render() {
  const counts = { Fresh: 0, Expiring: 0, Expired: 0 };
  state.evidence.forEach((e) => counts[evidenceStatus(e)]++);
  const automated = state.evidence.filter((e) => e.automated).length;
  const rows = state.evidence.filter((e) => show === "All" || evidenceStatus(e) === show).sort((a, b) => a.expires.localeCompare(b.expires));
  return `
  <header class="page-head">
    <div><p class="eyebrow">Evidence library</p><h1>Evidence</h1><p class="muted">Every artifact, the controls it proves, and when it goes stale.</p></div>
    <div class="head-actions"><a class="btn ai" href="#evidence/new">${icon("upload")} Upload & auto-map</a></div>
  </header>
  <section class="grid two">
    <article class="card"><div class="card-head"><h2>Freshness</h2></div>
      ${stack([{ label: "Fresh", value: counts.Fresh, tone: "good" }, { label: "Expiring ≤30d", value: counts.Expiring, tone: "warn" }, { label: "Expired", value: counts.Expired, tone: "bad" }], { name: "Evidence freshness" })}</article>
    <article class="card"><div class="card-head"><h2>Automation</h2></div>
      ${stack([{ label: "Automated collection", value: automated, tone: "info" }, { label: "Manual", value: state.evidence.length - automated, tone: "neutral" }], { name: "Evidence automation" })}
      <p class="fine muted">Automated items refresh from connected systems (Microsoft 365, Azure, AWS, Intune). Manual items need an owner to re-upload.</p></article>
  </section>
  <div class="toolbar"><div class="seg-control">${["All", "Fresh", "Expiring", "Expired"].map((s) => `<button type="button" data-show="${s}" class="${show === s ? "active" : ""}">${s}${s !== "All" ? ` <b>${counts[s]}</b>` : ""}</button>`).join("")}</div></div>
  <div class="card flush"><div class="table-wrap"><table>
    <thead><tr><th>Evidence</th><th>Controls</th><th>Owner</th><th>Collected</th><th>Expires</th></tr></thead>
    <tbody>${rows.map((e) => { const n = daysUntil(e.expires);
      return `<tr data-href="#evidence/${e.id}" tabindex="0">
        <td><div class="cell-title"><b>${esc(e.id)}</b><span>${esc(e.name)}</span></div><small class="muted">${esc(e.type)} · ${esc(e.source)}${e.automated ? ` · ${icon("refresh", 11)} auto` : ""}</small></td>
        <td>${e.controls.map((c) => `<span class="tag">${esc(c)}</span>`).join("")}</td>
        <td>${who(e.owner)}</td><td>${fmtDate(e.collected)}</td>
        <td>${pill(evidenceStatus(e))}<br><small class="muted">${n < 0 ? `${-n}d ago` : `in ${n}d`}</small></td></tr>`; }).join("") || `<tr class="empty-row"><td colspan="5">${show === "All" ? emptyState("file", "No evidence yet.", { label: "Upload evidence", href: "#evidence/new", icon: "upload" }) : emptyState("check", show === "Fresh" ? "No fresh evidence. Re-collect expired items to restore coverage." : `No ${show.toLowerCase()} evidence. Everything is current.`, show === "Fresh" ? { label: "Upload evidence", href: "#evidence/new", icon: "upload" } : undefined)}</td></tr>`}</tbody>
  </table></div></div>`;
}

export function bind(root, param) {
  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-show]");
    if (b) { show = b.dataset.show; root.dispatchEvent(new CustomEvent("rerender")); }
  });
  if (param === "new") openUpload();
  else if (param) openEvidence(param);
}

const done = () => { if (location.hash.startsWith("#evidence/")) history.replaceState(null, "", "#evidence"); document.dispatchEvent(new CustomEvent("app:refresh")); };

function openEvidence(id) {
  const e = state.evidence.find((x) => x.id === id);
  if (!e) return;
  openDrawer(`
    <div class="drawer-head"><p class="eyebrow">${esc(e.id)} · ${esc(e.type)}</p><h2>${esc(e.name)}</h2><div class="row">${pill(evidenceStatus(e))}</div></div>
    <dl class="meta"><dt>Owner</dt><dd>${who(e.owner)}</dd><dt>Source</dt><dd>${esc(e.source)}${e.automated ? " (automated)" : ""}</dd>
      <dt>Collected</dt><dd>${fmtDate(e.collected)}</dd><dt>Expires</dt><dd>${fmtDate(e.expires)}</dd>
      <dt>Proves</dt><dd>${e.controls.map((c) => `<a class="tag link-tag" href="#controls/${esc(c)}">${esc(c)}</a>`).join("")}</dd>
      ${e.summary ? `<dt>AI summary</dt><dd>${esc(e.summary)}</dd>` : ""}</dl>
    <div class="row"><button class="btn primary" id="e-refresh" type="button">${icon("refresh")} Mark re-collected today</button></div>`, { onClose: done });
  $("#e-refresh").addEventListener("click", () => {
    const life = Math.max(30, Math.round((new Date(e.expires) - new Date(e.collected)) / 86400000));
    e.collected = today(); e.expires = new Date(Date.now() + life * 86400000).toISOString().slice(0, 10);
    log(`re-collected evidence ${e.id} ${e.name}`); save(); toast("Evidence refreshed"); openEvidence(e.id);
  });
}

function openUpload() {
  let file = { name: "", excerpt: "" }, mapping = null;
  openDrawer(`
    <div class="drawer-head"><p class="eyebrow">${icon("sparkles", 13)} AI evidence mapping</p><h2>Upload evidence</h2>
      <p class="muted">Drop in an export, screenshot, report or policy. AI identifies what it is, which controls it proves and how long it stays valid. Files stay in your browser; only the name and a text excerpt are analyzed.</p></div>
    <label class="dropzone" id="u-drop">${icon("upload", 26)}<span><b>Choose a file</b> or drag it here</span><small class="muted">Text-based files (CSV, JSON, TXT, MD) are read for a better match</small><input type="file" id="u-file"></label>
    <label>Name<input id="u-name" maxlength="200" placeholder="e.g. Okta admin roles export Q3"></label>
    <label>Description <span class="muted">(optional)</span><textarea id="u-desc" maxlength="2000" placeholder="What does it show? Which system, which period?"></textarea></label>
    <label>Owner<select id="u-owner">${people().map((u) => `<option value="${u.id}" ${u.id === ME ? "selected" : ""}>${esc(u.name)} · ${esc(u.role)}</option>`).join("")}</select></label>
    <div class="row"><button class="btn ai" id="u-map" type="button">${icon("sparkles")} Map to controls</button>
      <button class="btn ghost" id="u-sample" type="button">Try a sample</button></div>
    <div id="u-out"></div>`, { onClose: done });

  const readFile = async (f) => {
    file = { name: f.name, excerpt: "" };
    $("#u-name").value ||= f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
    if (/^text\/|json|csv|xml|markdown/.test(f.type) || /\.(csv|json|txt|md|log|yaml|yml)$/i.test(f.name)) file.excerpt = (await f.slice(0, 4000).text()).trim();
    $("#u-drop span").innerHTML = `<b>${esc(f.name)}</b> · ${(f.size / 1024).toFixed(1)} KB${file.excerpt ? " · text read" : ""}`;
  };
  $("#u-file").addEventListener("change", (e) => e.target.files[0] && readFile(e.target.files[0]));
  const drop = $("#u-drop");
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]); });
  $("#u-sample").addEventListener("click", () => {
    $("#u-name").value = "Salesforce user access review - Q3";
    $("#u-desc").value = "Spreadsheet of all Salesforce users with manager sign-off on whether access is still needed; 4 accounts revoked.";
    file = { name: "salesforce_access_review_q3.csv", excerpt: "user,email,profile,manager,decision,date\njdoe,jdoe@northwind.example,System Administrator,M. Lee,Revoke,2026-09-30\nasmith,asmith@northwind.example,Sales User,M. Lee,Keep,2026-09-30" };
    $("#u-drop span").innerHTML = `<b>${esc(file.name)}</b> · sample`;
  });

  $("#u-map").addEventListener("click", (ev) => {
    const name = $("#u-name").value.trim() || file.name;
    if (!name) return toast("Add a file or a name first", "bad");
    runAI(ev.currentTarget, $("#u-out"), async () => {
      const { mode, result } = await api("/api/ai/map-evidence", {
        name, description: $("#u-desc").value.trim(), excerpt: file.excerpt,
        controlLibrary: state.controls.map((c) => ({ id: c.id, title: c.title, description: c.description.slice(0, 300) })),
      });
      mapping = result;
      const valid = result.matches.filter((m) => state.controls.some((c) => c.id === m.control_id));
      $("#u-out").innerHTML = `<div class="ai-result"><div class="ai-result-head"><b>${esc(result.evidence_type)}</b>${modeBadge(mode)}</div>
        <p>${esc(result.summary)}</p>
        <h4>Proves these controls</h4>
        ${valid.length ? `<ul class="matches">${valid.map((m) => `<li><label><input type="checkbox" class="u-ctl" value="${esc(m.control_id)}" ${m.confidence >= 60 ? "checked" : ""}>
          <b>${esc(m.control_id)}</b>&nbsp;${esc(state.controls.find((c) => c.id === m.control_id).title)}</label>
          <span class="conf"><span class="hbar-track"><span class="hbar-fill" data-w="${m.confidence}"></span></span>${m.confidence}%</span><small class="muted">${esc(m.reason)}</small></li>`).join("")}</ul>` : `<p class="muted">No confident matches. Add a description and try again.</p>`}
        <p class="fine">Suggested validity: <b>${result.suggested_validity_days} days</b></p>
        ${result.quality_issues.length ? `<h4>Auditor might reject because</h4>${list(result.quality_issues)}` : ""}
        <button class="btn primary" id="u-save" type="button">${icon("check")} Save evidence</button></div>`;
      $$("#u-out [data-w]").forEach((el) => { el.style.width = `${el.dataset.w}%`; });
      $("#u-save").addEventListener("click", () => {
        const controls = $$(".u-ctl").filter((x) => x.checked).map((x) => x.value);
        const e = { id: nextId("E-", state.evidence), name, type: mapping.evidence_type, source: "Upload", automated: false, owner: $("#u-owner").value,
          collected: today(), expires: new Date(Date.now() + mapping.suggested_validity_days * 86400000).toISOString().slice(0, 10), controls, summary: mapping.summary };
        state.evidence.push(e);
        log(`uploaded ${e.id} ${e.name} and mapped it to ${controls.join(", ") || "no controls"}`);
        save(); toast(`Saved ${e.id}`); openEvidence(e.id);
      });
    }, "Mapping…");
  });
}
