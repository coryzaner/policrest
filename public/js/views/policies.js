import { FRAMEWORKS } from "../data.js";
import { CATALOG } from "../catalog.js";
import { state, save, log, nextId, today, daysUntil, addTask, org, ME } from "../store.js";
import { $, $$, esc, icon, pill, who, fmtDate, openDrawer, toast, tags, tabs, bindTabs, list, download, csv, safeUrl } from "../ui.js";
import { api, runAI, modeBadge } from "../ai.js";
import { spReady, spSave, spList, spRead, storageLabel, policyMarkdown, policyText, generateMeta, metaStale } from "../storage.js";
import { bars } from "../charts.js";

const TYPES = ["Access Control Policy", "Incident Response Policy", "Business Continuity and Disaster Recovery Policy", "Data Classification and Handling Policy", "Vulnerability Management Policy", "Secure Software Development Policy", "AI Acceptable Use Policy", "Vendor Management Policy", "Cloud Security Policy", "Encryption and Key Management Policy", "Logging and Monitoring Policy", "Privacy Policy"];
const fwName = (id) => FRAMEWORKS.find((f) => f.id === id)?.name ?? id;
const reqTitle = (fw, id) => CATALOG.find((r) => r.framework === fw && r.id === id)?.title ?? "";
let tab = "library", gapFw = "csf";

/** Best coverage of each catalog requirement across all approved/draft policies. */
function coverage() {
  const best = new Map();
  for (const p of state.policies) for (const mp of p.mappings ?? []) {
    const k = `${mp.framework}|${mp.requirement_id}`;
    if (best.get(k)?.coverage !== "Full") best.set(k, { coverage: mp.coverage, policy: p.id });
  }
  return best;
}
const fwCoverage = (fw, best) => {
  const reqs = CATALOG.filter((r) => r.framework === fw);
  const score = reqs.reduce((s, r) => s + ({ Full: 1, Partial: 0.5 }[best.get(`${fw}|${r.id}`)?.coverage] ?? 0), 0);
  return { reqs, pct: reqs.length ? Math.round((score / reqs.length) * 100) : 0 };
};

export function render() {
  return `
  <header class="page-head">
    <div><p class="eyebrow">Governance</p><h1>Policies</h1><p class="muted">Policy library, framework mapping, review cycle and employee attestations.</p>
      <a class="storage-badge" href="#settings">${icon(spReady() ? "building" : "dashboard", 14)} Stored in: ${esc(storageLabel())}</a></div>
    <div class="head-actions"><a class="btn" href="#policies/import">${icon("upload")} Import & map a policy</a><a class="btn ai" href="#policies/new">${icon("sparkles")} Draft with AI</a></div>
  </header>
  <nav class="seg-control fw-tabs"><button type="button" data-ptab="library" class="${tab === "library" ? "active" : ""}">Library</button><button type="button" data-ptab="mapping" class="${tab === "mapping" ? "active" : ""}">Framework mapping</button></nav>
  ${tab === "library" ? library() : mapping()}`;
}

function library() {
  return `<div class="card flush"><div class="table-wrap"><table>
    <thead><tr><th>Policy</th><th>Owner</th><th>Status</th><th>Mapped requirements</th><th>Attestation</th><th>Next review</th></tr></thead>
    <tbody>${state.policies.map((p) => { const pct = p.total ? Math.round((p.acknowledged / p.total) * 100) : 0, n = p.next ? daysUntil(p.next) : null;
      const fws = [...new Set((p.mappings ?? []).map((x) => x.framework))];
      return `<tr data-href="#policies/${p.id}" tabindex="0"><td><div class="cell-title"><b>${esc(p.id)}</b><span>${esc(p.title)}</span></div>${p.content ? `<small class="ai-mini">${icon("sparkles", 11)} AI drafted</small>` : ""}${p.doc?.provider === "sharepoint" ? ` <small class="ai-mini sp">${icon("building", 11)} SharePoint</small>` : ""}</td>
        <td>${who(p.owner)}</td><td>${pill(p.status)}</td>
        <td>${(p.mappings ?? []).length ? `<b>${p.mappings.length}</b> <span class="muted fine">across ${fws.map(fwName).join(", ")}</span>` : `<span class="tag warn">Not mapped</span>`}</td>
        <td><div class="attest" data-tip="${p.acknowledged} of ${p.total} employees"><span class="hbar-track"><span class="hbar-fill" data-w="${pct}"></span></span><b>${pct}%</b></div></td>
        <td>${p.next ? `${fmtDate(p.next)}${n < 0 ? `<br><span class="tag bad">${-n}d overdue</span>` : ""}` : "—"}</td></tr>`; }).join("")}</tbody>
  </table></div></div>`;
}

function mapping() {
  const best = coverage();
  const { reqs } = fwCoverage(gapFw, best);
  const uncovered = reqs.filter((r) => best.get(`${gapFw}|${r.id}`)?.coverage !== "Full");
  return `
  <section class="grid two-one">
    <div class="card flush"><div class="card-head pad"><h2>Policy × framework matrix</h2><button class="btn sm" id="export-map" type="button">${icon("download", 14)} Export CSV</button></div>
      <div class="table-wrap"><table class="matrix"><thead><tr><th>Policy</th>${FRAMEWORKS.map((f) => `<th>${esc(f.name)}</th>`).join("")}</tr></thead>
      <tbody>${state.policies.map((p) => `<tr data-href="#policies/${p.id}/map" tabindex="0"><td><div class="cell-title"><b>${esc(p.id)}</b><span>${esc(p.title)}</span></div></td>
        ${FRAMEWORKS.map((f) => { const ms = (p.mappings ?? []).filter((x) => x.framework === f.id), full = ms.filter((x) => x.coverage === "Full").length, part = ms.length - full;
          return `<td class="mx ${ms.length ? (part && !full ? "part" : "full") : "none"}" data-tip="${esc(p.title)} → ${esc(f.name)}: ${ms.map((x) => `${x.requirement_id} (${x.coverage})`).join(", ") || "not mapped"}">${ms.length ? `${full ? `<b>${full}</b>` : ""}${part ? `<small>${full ? "+" : ""}${part} partial</small>` : ""}` : "—"}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>
      <p class="fine muted pad-x">Cells show requirements fully covered, plus partial coverage. Click a row to review or re-map with AI.</p></div>
    <article class="card"><div class="card-head"><h2>Policy coverage by framework</h2></div>
      ${bars(FRAMEWORKS.map((f) => ({ label: f.name, value: fwCoverage(f.id, best).pct })))}
      <p class="fine muted">Share of policy-level requirements in each framework that at least one policy fully addresses (partial counts half).</p></article>
  </section>
  <section class="card">
    <div class="card-head"><h2>Gaps: requirements no policy fully addresses</h2>
      <select id="gap-fw" aria-label="Framework">${FRAMEWORKS.map((f) => `<option value="${f.id}" ${gapFw === f.id ? "selected" : ""}>${esc(f.full)}</option>`).join("")}</select></div>
    ${uncovered.length ? `<div class="table-wrap"><table><thead><tr><th>Requirement</th><th>Current coverage</th><th></th></tr></thead><tbody>
      ${uncovered.map((r) => { const b = best.get(`${gapFw}|${r.id}`);
        return `<tr><td><b>${esc(r.id)}</b> ${esc(r.title)}</td><td>${b ? `${pill("Partial", "warn")} <span class="muted fine">${esc(b.policy)}</span>` : pill("Not covered", "bad")}</td>
        <td class="right"><button class="btn sm" type="button" data-gaptask="${esc(r.id)}">${icon("plus", 14)} Task</button></td></tr>`; }).join("")}</tbody></table></div>`
    : `<p class="empty">Every ${esc(fwName(gapFw))} policy requirement in the catalog is fully covered.</p>`}
  </section>`;
}

export function bind(root, param) {
  root.addEventListener("click", (e) => {
    const t = e.target.closest("[data-ptab]");
    if (t) { tab = t.dataset.ptab; root.dispatchEvent(new CustomEvent("rerender")); }
    const g = e.target.closest("[data-gaptask]");
    if (g) {
      const task = addTask({ title: `Update policies to address ${fwName(gapFw)} ${g.dataset.gaptask}: ${reqTitle(gapFw, g.dataset.gaptask)}`, priority: "Medium", dueInDays: 30 });
      save(); toast(task ? `Created ${task.id}` : "Task already exists"); g.disabled = true;
    }
    if (e.target.closest("#export-map")) {
      const rows = state.policies.flatMap((p) => (p.mappings ?? []).map((x) => [p.id, p.title, fwName(x.framework), x.requirement_id, reqTitle(x.framework, x.requirement_id), x.coverage, x.rationale ?? ""]));
      download(`${org().name.replace(/\s+/g, "-")}-policy-mapping.csv`, csv([["Policy ID", "Policy", "Framework", "Requirement", "Requirement title", "Coverage", "Rationale"], ...rows]));
      toast("Mapping exported");
    }
  });
  root.addEventListener("change", (e) => { if (e.target.id === "gap-fw") { gapFw = e.target.value; root.dispatchEvent(new CustomEvent("rerender")); } });
  if (param === "new") openDrafter();
  else if (param === "import") openImport();
  else if (param) { const [id, sub] = param.split("/"); openPolicy(id, sub === "map" ? 1 : 0); }
}
const done = () => { if (location.hash.startsWith("#policies/")) history.replaceState(null, "", "#policies"); document.dispatchEvent(new CustomEvent("app:refresh")); };

const doc = (d) => `<article class="policy-doc"><h2>${esc(d.title)}</h2>
  <h4>1. Purpose</h4><p>${esc(d.purpose)}</p><h4>2. Scope</h4><p>${esc(d.scope)}</p>
  <h4>3. Policy</h4>${d.policy_statements.map((s, i) => `<p><b>3.${i + 1} ${esc(s.heading)}.</b> ${esc(s.statement)}</p>`).join("")}
  <h4>4. Roles and responsibilities</h4><ul class="bullets">${d.roles.map((r) => `<li><b>${esc(r.role)}:</b> ${esc(r.responsibility)}</li>`).join("")}</ul>
  <h4>5. Exceptions</h4><p>${esc(d.exceptions)}</p><h4>6. Review</h4><p>${esc(d.review_cadence)}</p>
  <h4>Framework references</h4><p>${tags(d.framework_references)}</p></article>`;

const mappingList = (p) => FRAMEWORKS.map((f) => {
  const ms = (p.mappings ?? []).filter((x) => x.framework === f.id);
  return `<div class="map-group"><h4>${esc(f.full)} <span class="count">${ms.length}</span></h4>${ms.length ? ms.map((x) =>
    `<span class="req-chip ${x.coverage === "Full" ? "full" : "part"}" data-tip="${esc(reqTitle(x.framework, x.requirement_id))}${x.rationale ? ` — ${esc(x.rationale)}` : ""}">${esc(x.requirement_id)}<small>${x.coverage}</small><button type="button" aria-label="Remove" data-unmap="${esc(f.id)}|${esc(x.requirement_id)}">×</button></span>`).join("") : `<span class="muted fine">Not mapped</span>`}</div>`;
}).join("");

function openPolicy(id, startTab = 0) {
  const p = state.policies.find((x) => x.id === id);
  if (!p) return;
  openDrawer(`<div class="drawer-head"><p class="eyebrow">${esc(p.id)}</p><h2>${esc(p.title)}</h2><div class="row">${pill(p.status)}<span class="muted fine">${(p.mappings ?? []).length} mapped requirements</span></div></div>
    ${tabs("pol", ["Overview", "Framework mapping"], startTab)}
    <div data-panel="pol-0" ${startTab ? "hidden" : ""}>
      <dl class="meta"><dt>Owner</dt><dd>${who(p.owner)}</dd><dt>Last review</dt><dd>${fmtDate(p.lastReview)}</dd><dt>Next review</dt><dd>${fmtDate(p.next)}</dd><dt>Attested</dt><dd>${p.acknowledged} of ${p.total} employees</dd></dl>
      <div class="row"><button class="btn primary" id="p-approve" type="button">${icon("check")} ${p.status === "Approved" ? "Mark reviewed today" : "Approve & publish"}</button>
        ${p.status === "Approved" && p.acknowledged < p.total ? `<button class="btn" id="p-remind" type="button">${icon("send")} Remind ${p.total - p.acknowledged} employees</button>` : ""}</div>
      <div class="doc-store"><span class="muted fine">${p.doc?.provider === "sharepoint" ? `${icon("building", 13)} In SharePoint, synced ${new Date(p.doc.synced).toLocaleString()}` : `${icon("dashboard", 13)} Stored in this browser`}</span>
        ${p.doc?.webUrl ? `<a class="btn sm" href="${esc(safeUrl(p.doc.webUrl))}" target="_blank" rel="noopener">Open in SharePoint</a>` : ""}
        ${spReady() ? `<button class="btn sm" id="p-sp" type="button">${icon("upload", 14)} ${p.doc ? "Update in" : "Save to"} SharePoint</button>` : ""}
        <button class="btn sm ghost" id="p-dl" type="button">${icon("download", 14)} Download .md</button></div>
      <section class="meta-box"><div class="meta-head"><b>${icon("search", 15)} Copilot & search metadata</b>
          <button class="btn sm ai" id="p-meta" type="button">${icon("sparkles", 13)} ${p.meta ? "Regenerate" : "Generate with AI"}</button></div>
        <div id="p-meta-out">${metaHtml(p)}</div></section>
      ${p.content ? doc(p.content) : p.summary || p.text ? `<h4>Summary</h4><p>${esc(p.summary || p.text.slice(0, 600))}</p>` : ""}
    </div>
    <div data-panel="pol-1" ${startTab ? "" : "hidden"}>
      <div id="p-maplist">${mappingList(p)}</div>
      <div class="add-map"><select id="add-req" aria-label="Add requirement"><option value="">Add a requirement manually…</option>${FRAMEWORKS.map((f) => `<optgroup label="${esc(f.name)}">${CATALOG.filter((r) => r.framework === f.id).map((r) => `<option value="${r.framework}|${esc(r.id)}">${esc(r.id)} · ${esc(r.title)}</option>`).join("")}</optgroup>`).join("")}</select>
        <select id="add-cov" aria-label="Coverage"><option>Full</option><option>Partial</option></select><button class="btn" id="add-btn" type="button">${icon("plus", 14)} Add</button></div>
      ${mapper(policyText(p))}
    </div>`, { wide: true, onClose: done });
  const body = $("#drawer-body");
  bindTabs(body, "pol");
  $("#p-approve").addEventListener("click", async () => {
    p.status = "Approved"; p.lastReview = today(); p.next = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
    log(`approved ${p.id} ${p.title}`); save(); toast("Policy approved");
    if (spReady()) await syncToSharePoint(p);
    openPolicy(p.id);
  });
  $("#p-sp")?.addEventListener("click", async (e) => { e.currentTarget.disabled = true; e.currentTarget.innerHTML = `<span class="spinner"></span>Saving…`; await syncToSharePoint(p); openPolicy(p.id); });
  $("#p-meta").addEventListener("click", (e) => runAI(e.currentTarget, $("#p-meta-out"), async () => {
    await generateMeta(p); log(`generated Copilot search metadata for ${p.id}`);
    $("#p-meta-out").innerHTML = metaHtml(p);
    if (p.doc?.provider === "sharepoint" && spReady()) await syncToSharePoint(p);
  }, "Writing…"));
  $("#p-dl").addEventListener("click", () => download(`${p.id} ${p.title}.md`.replace(/[\\/:*?"<>|]+/g, " "), policyMarkdown(p), "text/markdown"));
  $("#p-remind")?.addEventListener("click", (e) => { log(`sent attestation reminders for ${p.id}`); save(); toast("Reminders queued (demo)"); e.currentTarget.disabled = true; });
  const refreshList = () => { $("#p-maplist").innerHTML = mappingList(p); };
  body.addEventListener("click", (e) => {
    const u = e.target.closest("[data-unmap]");
    if (!u) return;
    const [fw, rid] = u.dataset.unmap.split("|");
    p.mappings = p.mappings.filter((x) => !(x.framework === fw && x.requirement_id === rid));
    log(`unmapped ${p.id} from ${fwName(fw)} ${rid}`); save(); refreshList();
  });
  $("#add-btn").addEventListener("click", () => {
    const v = $("#add-req").value;
    if (!v) return;
    const [framework, requirement_id] = v.split("|");
    p.mappings = (p.mappings ?? []).filter((x) => !(x.framework === framework && x.requirement_id === requirement_id));
    p.mappings.push({ framework, requirement_id, coverage: $("#add-cov").value, rationale: "Mapped manually" });
    log(`mapped ${p.id} to ${fwName(framework)} ${requirement_id}`); save(); refreshList(); toast("Mapping added");
  });
  bindMapper(p.title, (mappings) => {
    p.mappings = mappings; if ($("#m-text").value.trim() !== policyText(p)) p.text = $("#m-text").value.trim();
    log(`applied AI policy mapping to ${p.id} (${mappings.length} requirements)`); save(); refreshList(); toast(`Applied ${mappings.length} mappings`);
    if (p.doc?.provider === "sharepoint" && spReady()) syncToSharePoint(p);
  });
}

/** AI mapper block: policy text (paste or upload) → requirement mappings, gaps, suggestions. */
const mapper = (text) => `
  <div class="ai-cta"><div>${icon("sparkles")}<div><b>Map with AI</b><p class="muted fine">Reads the policy text and maps it to NIST CSF 2.0, NIST 800-53, ISO 27001, SOC 2 and CIS v8, with gaps to close.</p></div></div></div>
  <label>Policy text <span class="muted">(paste, or load a .txt / .md file)</span><textarea id="m-text" rows="7" maxlength="12000">${esc(text)}</textarea></label>
  <div class="row"><label class="btn ghost sm file-btn">${icon("upload", 14)} Load file<input type="file" id="m-file" accept=".txt,.md,.markdown,.text,text/*"></label>
    <span class="muted fine">Frameworks:</span>${FRAMEWORKS.map((f) => `<label class="chip sm"><input type="checkbox" class="m-fw" value="${f.id}" checked><span>${esc(f.name)}</span></label>`).join("")}</div>
  <button class="btn ai" id="m-go" type="button">${icon("sparkles")} Map to frameworks</button>
  <div id="m-out"></div>`;

function bindMapper(title, onApply) {
  $("#m-file").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 500_000) return toast("File too large (500 KB max)", "bad");
    $("#m-text").value = (await f.text()).slice(0, 12000);
    toast(`Loaded ${f.name}`);
  });
  $("#m-go").addEventListener("click", (e) => {
    const text = $("#m-text").value.trim();
    const fws = $$(".m-fw").filter((x) => x.checked).map((x) => x.value);
    const t = typeof title === "function" ? title() : title;
    if (!t || text.length < 40) return toast("Add a title and at least a few sentences of policy text", "bad");
    if (!fws.length) return toast("Pick at least one framework", "bad");
    runAI(e.currentTarget, $("#m-out"), async () => {
      const catalog = CATALOG.filter((r) => fws.includes(r.framework)).map((r) => ({ framework: r.framework, id: r.id, title: r.title }));
      const { mode, result } = await api("/api/ai/map-policy", { title: t, text, catalog });
      const valid = result.mappings.filter((m) => CATALOG.some((r) => r.framework === m.framework && r.id === m.requirement_id));
      $("#m-out").innerHTML = `<div class="ai-result"><div class="ai-result-head"><b>${valid.length} requirements mapped</b>${modeBadge(mode)}</div><p>${esc(result.summary)}</p>
        <div class="table-wrap"><table class="compact"><thead><tr><th></th><th>Requirement</th><th>Coverage</th><th>Why</th></tr></thead><tbody>
        ${valid.map((m, i) => `<tr><td><input type="checkbox" class="m-pick" data-i="${i}" checked aria-label="Keep"></td><td><b>${esc(fwName(m.framework))} ${esc(m.requirement_id)}</b><br><small class="muted">${esc(reqTitle(m.framework, m.requirement_id))}</small></td><td>${pill(m.coverage, m.coverage === "Full" ? "good" : "warn")}</td><td class="fine">${esc(m.rationale)}</td></tr>`).join("")}
        </tbody></table></div>
        ${result.gaps.length ? `<h4>Gaps</h4><ul class="bullets">${result.gaps.map((g) => `<li><b>${esc(fwName(g.framework))} ${esc(g.requirement_id)}:</b> ${esc(g.missing)}</li>`).join("")}</ul>` : ""}
        ${result.suggested_additions.length ? `<h4>Suggested additions to the policy</h4>${list(result.suggested_additions)}` : ""}
        <button class="btn primary" id="m-apply" type="button">${icon("check")} Apply selected mappings</button></div>`;
      $("#m-apply").addEventListener("click", () => {
        const keep = $$(".m-pick").filter((x) => x.checked).map((x) => valid[+x.dataset.i]);
        onApply(keep.map((m) => ({ framework: m.framework, requirement_id: m.requirement_id, coverage: m.coverage, rationale: m.rationale })));
      });
    }, "Mapping…");
  });
}

function openImport() {
  openDrawer(`<div class="drawer-head"><p class="eyebrow">${icon("upload", 13)} Import</p><h2>Import & map a policy</h2>
      <p class="muted">Bring an existing policy. AI maps it to every framework and shows what's missing. Text stays in your browser and is sent only for analysis.</p></div>
    ${spReady() ? `<div class="sp-browse"><button class="btn" id="i-browse" type="button">${icon("building")} Browse SharePoint library</button><div id="i-files"></div></div>` : `<p class="fine muted">${icon("building", 13)} Connect SharePoint in <a href="#settings">Settings</a> to import Word policies straight from a document library.</p>`}
    <label>Policy title<input id="i-title" maxlength="200" placeholder="e.g. Cloud Security Policy"></label>
    ${mapper("")}`, { wide: true, onClose: done });
  $("#i-browse")?.addEventListener("click", async (e) => {
    const b = e.currentTarget; b.disabled = true; b.innerHTML = `<span class="spinner"></span>Loading…`;
    try {
      const files = (await spList()).filter((f) => /\.(docx|md|txt)$/i.test(f.name));
      $("#i-files").innerHTML = files.length ? `<ul class="file-list">${files.map((f) => `<li><button type="button" data-file="${esc(f.id)}" data-name="${esc(f.name)}">${icon("file", 15)}<span>${esc(f.name)}</span><small>${(f.size / 1024).toFixed(0)} KB · ${new Date(f.modified).toLocaleDateString()}</small></button></li>`).join("")}</ul>` : `<p class="muted fine">No .docx, .md or .txt files in this folder yet.</p>`;
    } catch (err) { $("#i-files").innerHTML = `<p class="error">${icon("alert", 16)} ${esc(err.message)}</p>`; }
    b.disabled = false; b.innerHTML = `${icon("building")} Refresh list`;
  });
  $("#i-files")?.addEventListener("click", async (e) => {
    const f = e.target.closest("[data-file]");
    if (!f) return;
    f.disabled = true;
    try {
      const { name, text } = await spRead(f.dataset.file);
      $("#m-text").value = text.slice(0, 12000);
      $("#i-title").value ||= name.replace(/\.[^.]+$/, "").replace(/^POL-\d+\s*/, "");
      toast(`Loaded ${name}${text.length > 12000 ? " (first 12,000 characters)" : ""}`);
    } catch (err) { toast(err.message, "bad"); }
    f.disabled = false;
  });
  bindMapper(() => $("#i-title").value.trim(), (mappings) => {
    const p = { id: nextId("POL-", state.policies, 2), title: $("#i-title").value.trim(), owner: ME, status: "In review", lastReview: "", next: "", acknowledged: 0, total: 120, text: $("#m-text").value.trim(), summary: $("#m-text").value.trim().slice(0, 400), mappings };
    state.policies.push(p); log(`imported ${p.id} ${p.title} with ${mappings.length} framework mappings`); save(); toast(`Saved ${p.id}`);
    if (spReady()) syncToSharePoint(p);
    openPolicy(p.id, 1);
  });
}

function openDrafter() {
  let draft = null;
  openDrawer(`<div class="drawer-head"><p class="eyebrow">${icon("sparkles", 13)} AI policy writer</p><h2>Draft a policy</h2></div>
    <label>Policy<select id="p-type">${TYPES.map((t) => `<option>${t}</option>`).join("")}</select></label>
    <label>Organization context<textarea id="p-ctx" maxlength="2000">${esc(org().context)}</textarea></label>
    <div class="chips">${FRAMEWORKS.map((f) => `<label class="chip"><input type="checkbox" class="p-fw" value="${esc(f.full)}" checked><span>${esc(f.name)}</span></label>`).join("")}</div>
    <button class="btn ai" id="p-go" type="button">${icon("sparkles")} Generate draft</button>
    <div id="p-out"></div>`, { wide: true, onClose: done });
  $("#p-go").addEventListener("click", (e) => runAI(e.currentTarget, $("#p-out"), async () => {
    const { mode, result } = await api("/api/ai/draft-policy", { policyType: $("#p-type").value, orgContext: $("#p-ctx").value, frameworks: $$(".p-fw").filter((x) => x.checked).map((x) => x.value) });
    draft = result;
    $("#p-out").innerHTML = `<div class="ai-result"><div class="ai-result-head"><b>Draft</b>${modeBadge(mode)}</div>${doc(result)}
      <button class="btn primary" id="p-save" type="button">${icon("check")} Save to library and map to frameworks</button></div>`;
    $("#p-save").addEventListener("click", () => {
      const p = { id: nextId("POL-", state.policies, 2), title: draft.title, owner: ME, status: "In review", lastReview: "", next: "", acknowledged: 0, total: 120, content: draft, mappings: [] };
      state.policies.push(p); log(`drafted ${p.id} ${p.title} with AI`); save(); toast(`Saved ${p.id}. Map it to frameworks next.`);
      if (spReady()) syncToSharePoint(p);
      openPolicy(p.id, 1);
    });
  }, "Writing…"));
}


async function syncToSharePoint(p) {
  try {
    const d = await spSave(p);
    log(`saved ${p.id} to SharePoint${d.metadata === "saved" ? " with search metadata" : ""}`);
    if (d.metadata === "saved") toast(`${p.id} saved to SharePoint with Copilot metadata`);
    else toast(d.metadata === "skipped" ? `${p.id} saved to SharePoint` : d.metadata, d.metadata === "skipped" ? "good" : "bad");
  } catch (err) { toast(`SharePoint: ${err.message}`, "bad"); }
}

function metaHtml(p) {
  const m = p.meta;
  if (!m) return `<p class="fine muted">Generates a summary, keywords, audience and the questions this policy answers. When the policy is saved to SharePoint they're written into library columns and the document itself, so Microsoft 365 Copilot and SharePoint search can find it and answer from it.</p>`;
  return `${metaStale(p) ? `<p class="fine warn-text">${icon("alert", 13)} Policy changed since this was generated; it will refresh on the next SharePoint save.</p>` : ""}
    <dl class="meta"><dt>Summary</dt><dd>${esc(m.summary)}</dd><dt>Applies to</dt><dd>${esc(m.audience)}</dd>
      <dt>Topics</dt><dd>${tags(m.topics)}</dd><dt>Keywords</dt><dd>${tags(m.keywords)}</dd>
      <dt>Answers</dt><dd><ul class="bullets">${m.questions_answered.map((q) => `<li>${esc(q)}</li>`).join("")}</ul></dd></dl>
    <p class="fine muted">${modeBadge(m.mode)} ${p.doc?.metadata === "saved" ? "Written to SharePoint columns." : spReady() ? "Will be written to SharePoint on save." : "Stored with the policy in this browser."}</p>`;
}
