import { state, save, log, session, sync, org, people, enterCloud } from "../store.js";
import { $, $$, esc, icon, toast, fmtDate, safeUrl } from "../ui.js";
import { PROVIDERS, settings, spStatus, spResolve, spDisconnect, spSave, spReady, spSetupColumns, storageLabel } from "../storage.js";
import { importPack } from "../packs.js";

let status = null;

export function render() {
  const s = settings();
  const sp = s.sharepoint;
  return `
  <header class="page-head">
    <div><p class="eyebrow">Workspace</p><h1>Settings</h1><p class="muted">Shared workspace, people and where policy documents are stored.</p></div>
  </header>
  ${workspaceSection()}
  <section class="card">
    <div class="card-head"><h2>Framework packs</h2></div>
    <p class="muted">NIST frameworks are built in. Import a JSON pack you are licensed to use. See docs/framework-packs.md.</p>
    <label>Import framework pack<input id="fw-pack" type="file" accept="application/json"></label>
  </section>
  <section class="card">
    <div class="card-head"><h2>Policy storage</h2><span class="muted fine">Currently: <b>${esc(storageLabel())}</b></span></div>
    <div class="providers">${PROVIDERS.map((p) => `<label class="provider ${p.soon ? "soon" : ""} ${s.policyStorage === p.id ? "selected" : ""}">
        <input type="radio" name="provider" value="${p.id}" ${s.policyStorage === p.id ? "checked" : ""} ${p.soon ? "disabled" : ""}>
        <span class="provider-icon">${icon(p.icon, 20)}</span><b>${esc(p.name)}${p.soon ? ` <span class="tag">Coming soon</span>` : ""}</b><small class="muted">${esc(p.desc)}</small></label>`).join("")}</div>
  </section>
  ${s.policyStorage === "sharepoint" ? `
  <section class="card sp-card">
    <div class="card-head"><h2>${icon("building")} SharePoint connection</h2><span id="sp-status">${statusPill()}</span></div>
    <ol class="steps">
      <li class="${session.user ? "done" : ""}"><b>Sign in with Microsoft</b>${session.user ? `<span class="muted"> · ${esc(session.user.email)}</span>` : session.authEnabled ? ` <a class="btn sm ms" href="/auth/login">Sign in</a>` : `<span class="muted"> · Microsoft sign-in isn't configured on this deployment yet</span>`}</li>
      <li class="${status?.connected ? "done" : ""}"><b>Allow access to SharePoint</b> <span class="muted fine">(delegated: only sites you can already open)</span>
        ${session.user ? (status?.connected ? ` <button class="btn sm ghost" id="sp-disconnect" type="button">Disconnect</button>` : ` <a class="btn sm" href="/auth/connect-sharepoint">Connect SharePoint</a>`) : ""}</li>
      <li class="${sp.driveId ? "done" : ""}"><b>Choose a site and library</b></li>
      <li class="${sp.columnsReady ? "done" : ""}"><b>Add metadata columns for Copilot search</b> <span class="muted fine">(needs site-owner rights)</span>
        ${sp.driveId && !sp.columnsReady ? ` <button class="btn sm" id="sp-columns" type="button">Create columns</button>` : ""}</li>
    </ol>
    <div class="form-grid">
      <label>Site URL<input id="sp-site" type="url" maxlength="300" placeholder="https://contoso.sharepoint.com/sites/GRC" value="${esc(sp.siteUrl)}"></label>
      <label>Document library<input id="sp-lib" maxlength="120" value="${esc(sp.library)}" placeholder="Documents"></label>
      <label>Folder<input id="sp-folder" maxlength="200" value="${esc(sp.folder)}" placeholder="Policies"></label>
    </div>
    <div class="row"><button class="btn primary" id="sp-verify" type="button" ${status?.connected ? "" : "disabled"}>${icon("check")} Verify & save</button>
      ${spReady() ? `<button class="btn" id="sp-sync" type="button">${icon("upload")} Sync all ${state.policies.length} policies now</button>
      <a class="link" href="${esc(safeUrl(sp.siteWebUrl))}" target="_blank" rel="noopener">Open site ${icon("arrow", 13)}</a>` : ""}</div>
    <div id="sp-out">${sp.driveId ? `<p class="fine muted">Saving to <b>${esc(sp.siteName)}</b> → ${esc(sp.library)}/${esc(sp.folder)}. Files are Markdown with metadata and framework mappings; the folder is created on first save.</p>
      ${sp.columnsReady ? `<p class="fine muted">${icon("search", 13)} Each save fills the columns <i>Policy ID, Policy status, Policy owner, Next review, Applies to, Frameworks, Mapped requirements, Policy summary, Search keywords, Questions answered</i>. SharePoint search indexes them automatically; map them to managed properties in the SharePoint admin center if you want search refiners.</p>` : ""}` : ""}</div>
  </section>` : `
  <section class="card"><p class="muted">${icon("shield", 15)} Policies, mappings and drafts are stored in this browser only. Use “Download .md” on any policy to keep a copy, or switch to SharePoint to share them with your team.</p></section>`}`;
}

function workspaceSection() {
  if (sync.mode !== "cloud") {
    return `<section class="card"><div class="card-head"><h2>${icon("building")} Shared workspace</h2>${pill2("Not connected")}</div>
      <p class="muted">You're using the browser demo. ${session.authEnabled ? (session.user ? "Your organization's shared workspace isn't available for your account yet." : `<a class="link" href="/auth/login">Sign in with Microsoft</a> to open your organization's shared workspace.`) : "Shared workspaces need Microsoft sign-in to be configured."}</p></section>`;
  }
  const admin = sync.role === "admin", canEdit = sync.role !== "auditor";
  return `<section class="card">
    <div class="card-head"><h2>${icon("building")} Shared workspace</h2><span class="muted fine">Your role: <b>${esc(sync.role)}</b> · version ${sync.version}</span></div>
    <div class="form-grid"><label>Organization name<input id="ws-org" maxlength="120" value="${esc(org().name)}" ${canEdit ? "" : "disabled"}></label>
      <label>Organization context <span class="muted">(used by AI)</span><input id="ws-ctx" maxlength="2000" value="${esc(org().context ?? "")}" ${canEdit ? "" : "disabled"} placeholder="e.g. 40-person consultancy on Microsoft 365, SOC 2 in progress"></label></div>
    ${tabsHtml(admin)}
    <div data-wspanel="members"><div id="ws-members" class="muted fine">Loading members…</div>${sync.role === "admin" ? `<section id="ws-scim" class="scim-box"></section>` : ""}</div>
    <div data-wspanel="people" hidden>
      <p class="fine muted">People who can own controls, risks and tasks. They don't need to sign in.</p>
      <ul class="people">${people().map((p) => `<li><b>${esc(p.name)}</b><span class="muted fine">${esc(p.role || "")}</span>${canEdit && people().length > 1 ? `<button class="btn sm ghost" type="button" data-rmperson="${esc(p.id)}">Remove</button>` : ""}</li>`).join("")}</ul>
      ${canEdit ? `<div class="add-map"><input id="pp-name" maxlength="80" placeholder="Name"><input id="pp-role" maxlength="60" placeholder="Role, e.g. IT Manager"><button class="btn" id="pp-add" type="button">${icon("plus", 14)} Add</button></div>` : ""}
    </div>
    <div data-wspanel="audit" hidden><div id="ws-audit" class="muted fine">Loading audit log…</div></div>
    <div data-wspanel="versions" hidden><div id="ws-versions" class="muted fine">Loading history…</div></div>
  </section>`;
}
const tabsHtml = (admin) => `<div class="tabs" role="tablist">${[["members", admin ? "Members & roles" : "Members"], ["people", "People"], ["audit", "Audit log"], ["versions", "Version history"]].map(([k, l], i) => `<button type="button" role="tab" class="${i ? "" : "active"}" data-wstab="${k}">${l}</button>`).join("")}</div>`;
const pill2 = (t) => `<span class="pill"><i></i>${esc(t)}</span>`;
const ROLE_HELP = { admin: "Full access, manages roles", editor: "Can change the areas you allow", auditor: "Read-only, sees everything", employee: "Employee portal only" };
const AREAS = [["controls", "Controls & evidence"], ["risks", "Risks"], ["vendors", "Vendors & cloud apps"], ["policies", "Policies"], ["audits", "Audits"], ["trust", "Trust Center & questionnaires"]];

async function loadScim(root) {
  const box = $("#ws-scim", root);
  if (!box) return;
  const res = await fetch("/api/workspace/scim");
  if (!res.ok) { box.innerHTML = ""; return; }
  const d = await res.json();
  box.innerHTML = `<div class="card-head"><h2>${icon("refresh")} Automatic user provisioning (SCIM)</h2>${d.configured ? `<span class="pill good"><i></i>Token active</span>` : `<span class="pill neutral"><i></i>Not set up</span>`}</div>
    <p class="muted">Let Microsoft Entra ID add people to Policrest as employees and remove access the moment they leave. Roles are still granted here.</p>
    <dl class="meta"><dt>Tenant URL</dt><dd><code>${esc(d.endpoint)}</code></dd><dt>Secret token</dt><dd>${d.configured ? `Generated ${esc((d.createdAt ?? "").slice(0, 10))} by ${esc(d.createdBy ?? "")}` : "None yet"}</dd></dl>
    <div id="scim-token"></div>
    <div class="row"><button class="btn sm primary" id="scim-gen" type="button">${icon("refresh", 13)} ${d.configured ? "Rotate token" : "Generate token"}</button>${d.configured ? `<button class="btn sm ghost" id="scim-revoke" type="button">Revoke</button>` : ""}</div>
    <details class="fine"><summary>Set up in Entra ID</summary><ol class="bullets">
      <li>Entra admin center → Enterprise applications → New application → Create your own application → "Integrate any other application (non-gallery)", named Policrest.</li>
      <li>Provisioning → Get started → Provisioning mode: Automatic. Paste the Tenant URL and Secret token above, then Test connection.</li>
      <li>Mappings: turn off "Provision Microsoft Entra ID Groups". Keep the user mapping (userName → userPrincipalName, active → Switch([IsSoftDeleted]…)).</li>
      <li>Users and groups → assign who should get Policrest, then Start provisioning. People appear here as employees; deactivated in Entra = no access here.</li></ol></details>`;
}

async function loadMembers(root) {
  const d = await (await fetch("/api/workspace/members")).json();
  const admin = sync.role === "admin";
  $("#ws-members", root).innerHTML = `<div class="table-wrap"><table class="compact"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Last seen</th></tr></thead><tbody>
    ${d.members.map((m) => { const perms = (m.permissions ?? "").split(",").filter(Boolean); return `<tr><td><b>${esc(m.name)}</b>${m.source === "scim" ? ` <span class="tag">SCIM</span>` : ""}${Number(m.active) === 0 ? ` <span class="tag bad">deactivated</span>` : ""}</td><td>${esc(m.email)}</td>
      <td>${admin ? `<select data-role="${esc(m.oid)}">${["admin", "editor", "auditor", "employee"].map((r) => `<option value="${r}" ${m.role === r ? "selected" : ""}>${r} · ${ROLE_HELP[r]}</option>`).join("")}</select>
        ${m.role === "editor" ? `<div class="perm-chips" data-perms="${esc(m.oid)}"><small class="muted">Can change${perms.length ? "" : " everything"}:</small>${AREAS.map(([k, l]) => `<label class="chip"><input type="checkbox" value="${k}" ${perms.includes(k) ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>` : ""}` : `${esc(m.role)}${perms.length ? `<br><small class="muted">${esc(perms.join(", "))}</small>` : ""}`}</td>
      <td class="fine">${m.last_seen ? fmtDate(m.last_seen.slice(0, 10)) : ""}</td></tr>`; }).join("")}</tbody></table></div>
    <p class="fine muted">Anyone in your Microsoft tenant who signs in gets the employee portal only, until an admin grants a role. People provisioned by SCIM are marked; deprovisioned people lose access immediately.</p>`;
}
async function loadAudit(root) {
  const d = await (await fetch("/api/workspace/audit?limit=150")).json();
  $("#ws-audit", root).innerHTML = `<div class="table-wrap"><table class="compact"><thead><tr><th>When (UTC)</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead><tbody>
    ${d.entries.map((e) => `<tr><td class="fine">${esc(e.at.replace("T", " ").slice(0, 19))}</td><td>${esc(e.actor_name)}</td><td><span class="tag">${esc(e.action)}</span></td><td class="fine">${esc(e.detail)}</td></tr>`).join("") || `<tr><td colspan="4" class="empty">No entries yet.</td></tr>`}</tbody></table></div>
    <p class="fine muted">Append-only record of every save, role change and restore.</p>`;
}
async function loadVersions(root) {
  const d = await (await fetch("/api/workspace/versions")).json();
  const admin = sync.role === "admin";
  $("#ws-versions", root).innerHTML = `<div class="table-wrap"><table class="compact"><thead><tr><th>Version</th><th>Saved</th><th>By</th><th>Changes</th><th></th></tr></thead><tbody>
    ${d.versions.map((v) => `<tr><td><b>${v.version}</b>${v.version === sync.version ? ` <span class="tag">current</span>` : ""}</td><td class="fine">${esc(v.created_at)}</td><td class="fine">${esc(v.created_by)}</td><td class="fine">${esc(v.summary)}</td>
      <td>${admin && v.version !== sync.version ? `<button class="btn sm" type="button" data-restore="${v.version}">Restore</button>` : ""}</td></tr>`).join("")}</tbody></table></div>
    <p class="fine muted">The latest 50 versions are kept. Restoring creates a new version, so nothing is lost.</p>`;
}

function bindWorkspace(root) {
  if (sync.mode !== "cloud") return;
  const loaded = new Set();
  const show = (k) => {
    $$("[data-wstab]", root).forEach((b) => b.classList.toggle("active", b.dataset.wstab === k));
    $$("[data-wspanel]", root).forEach((p) => { p.hidden = p.dataset.wspanel !== k; });
    if (!loaded.has(k)) { loaded.add(k); ({ members: (r) => Promise.all([loadMembers(r), loadScim(r)]), audit: loadAudit, versions: loadVersions })[k]?.(root).catch(() => toast("Could not load workspace details", "bad")); }
  };
  show("members");
  root.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-wstab]");
    if (t) show(t.dataset.wstab);
    if (e.target.closest("#scim-gen")) {
      if (e.target.closest("#scim-gen").textContent.includes("Rotate") && !confirm("Rotate the SCIM token? Entra stops syncing until you paste the new token.")) return;
      const res = await fetch("/api/workspace/scim", { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return toast(d.error || "Could not create a token", "bad");
      await loadScim(root);
      $("#scim-token", root).innerHTML = `<div class="callout">${icon("alert")}<div><p><b>Copy this token now.</b> It won't be shown again; Policrest stores only a fingerprint of it.</p><p><code class="scim-secret">${esc(d.token)}</code> <button class="btn sm" type="button" id="scim-copy">Copy</button></p></div></div>`;
      $("#scim-copy", root).addEventListener("click", () => navigator.clipboard?.writeText(d.token).then(() => toast("Token copied"), () => toast("Select and copy the token manually", "bad")));
    }
    if (e.target.closest("#scim-revoke")) {
      if (!confirm("Revoke the SCIM token? Entra provisioning will stop.")) return;
      const res = await fetch("/api/workspace/scim", { method: "DELETE" });
      if (!res.ok) return toast("Could not revoke", "bad");
      toast("SCIM token revoked"); loadScim(root);
    }
    const rm = e.target.closest("[data-rmperson]");
    if (rm) { state.people = people().filter((p) => p.id !== rm.dataset.rmperson); log(`removed ${rm.dataset.rmperson} from people`); save(); root.dispatchEvent(new CustomEvent("rerender")); }
    if (e.target.closest("#pp-add")) {
      const name = $("#pp-name", root).value.trim();
      if (!name) return toast("Name is required", "bad");
      state.people = [...people(), { id: `p-${Date.now().toString(36)}`, name, role: $("#pp-role", root).value.trim() }];
      log(`added ${name} to people`); save(); root.dispatchEvent(new CustomEvent("rerender"));
    }
    const rs = e.target.closest("[data-restore]");
    if (rs && confirm(`Restore version ${rs.dataset.restore}? The current state stays in the history.`)) {
      const res = await fetch("/api/workspace/restore", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ version: Number(rs.dataset.restore) }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return toast(d.error || "Restore failed", "bad");
      enterCloud({ workspace: sync.workspace, role: sync.role, version: d.version, data: d.data }); document.dispatchEvent(new CustomEvent("sync:status"));
      toast(`Restored version ${rs.dataset.restore}`); document.dispatchEvent(new CustomEvent("app:refresh"));
    }
  });
  root.addEventListener("change", async (e) => {
    if (e.target.id === "ws-org" || e.target.id === "ws-ctx") {
      state.org = { ...org(), name: $("#ws-org", root).value.trim() || org().name, context: $("#ws-ctx", root).value.trim() };
      log("updated organization details"); save(); document.dispatchEvent(new CustomEvent("sync:status"));
    }
    const r = e.target.closest("[data-role]"), pc = e.target.closest("[data-perms]");
    if (pc) {
      const permissions = [...pc.querySelectorAll("input:checked")].map((i) => i.value);
      const res = await fetch("/api/workspace/members", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ oid: pc.dataset.perms, role: "editor", permissions }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d.error || "Could not change permissions", "bad"); return loadMembers(root); }
      toast(permissions.length ? "Permissions updated" : "Editor can change everything");
      return loadMembers(root);
    }
    if (r) {
      const res = await fetch("/api/workspace/members", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ oid: r.dataset.role, role: r.value }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast(d.error || "Could not change role", "bad"); return loadMembers(root); }
      toast("Role updated");
      loadMembers(root);
    }
  });
}

const statusPill = () => !status ? `<span class="muted fine">Checking…</span>`
  : status.connected ? `<span class="pill good"><i></i>Connected</span>` : status.signedIn ? `<span class="pill warn"><i></i>Not connected</span>` : `<span class="pill"><i></i>Signed out</span>`;

export function bind(root) {
  bindWorkspace(root);
  $("#fw-pack", root)?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      importPack(JSON.parse(await file.text()));
      toast("Framework pack imported");
    } catch (err) { toast(err.message || "Could not import that pack", "bad"); }
  });
  if (location.hash.includes("connected=sharepoint")) { toast("SharePoint connected"); history.replaceState(null, "", "#settings"); }
  root.addEventListener("change", (e) => {
    if (e.target.name !== "provider") return;
    settings().policyStorage = e.target.value;
    log(`set policy storage to ${PROVIDERS.find((p) => p.id === e.target.value).name}`); save();
    root.dispatchEvent(new CustomEvent("rerender"));
  });
  if (settings().policyStorage !== "sharepoint") return;
  if (!status) spStatus().then((s) => { status = s; root.dispatchEvent(new CustomEvent("rerender")); });

  $("#sp-disconnect", root)?.addEventListener("click", async () => {
    await spDisconnect().catch(() => {});
    status = { ...status, connected: false }; toast("SharePoint disconnected"); root.dispatchEvent(new CustomEvent("rerender"));
  });
  $("#sp-verify", root)?.addEventListener("click", async (e) => {
    const b = e.currentTarget; b.disabled = true;
    settings().sharepoint.folder = $("#sp-folder", root).value.trim() || "Policies";
    try {
      const r = await spResolve($("#sp-site", root).value.trim(), $("#sp-lib", root).value.trim());
      log(`connected policy storage to SharePoint site ${r.siteName}`); toast(`Connected to ${r.siteName} / ${r.library}`);
      root.dispatchEvent(new CustomEvent("rerender"));
    } catch (err) { $("#sp-out", root).innerHTML = `<p class="error">${icon("alert", 16)} ${esc(err.message)}</p>`; b.disabled = false; }
  });
  $("#sp-columns", root)?.addEventListener("click", async (e) => {
    const b = e.currentTarget; b.disabled = true; b.innerHTML = `<span class="spinner"></span>Creating…`;
    try {
      const r = await spSetupColumns();
      log(`created ${r.created.length} SharePoint metadata columns`);
      toast(r.created.length ? `Created ${r.created.length} columns` : "Columns already exist");
      root.dispatchEvent(new CustomEvent("rerender"));
    } catch (err) { $("#sp-out", root).innerHTML = `<p class="error">${icon("alert", 16)} ${esc(err.message)}</p>`; b.disabled = false; b.textContent = "Retry"; }
  });
  $("#sp-sync", root)?.addEventListener("click", async (e) => {
    const b = e.currentTarget; b.disabled = true;
    let n = 0;
    for (const p of state.policies) {
      b.innerHTML = `<span class="spinner"></span>Saving ${++n}/${state.policies.length}…`;
      try { await spSave(p); } catch (err) { toast(`${p.id}: ${err.message}`, "bad"); b.disabled = false; b.textContent = "Retry sync"; return; }
    }
    log(`synced ${n} policies to SharePoint`); toast(`Saved ${n} policies to SharePoint`); b.textContent = "Synced";
  });
}
