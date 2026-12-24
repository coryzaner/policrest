import { automation, loadAutomation, sync, session, state, save, ensureControls, log, addTask, ME } from "../store.js";
import { $, $$, esc, icon, pill, toast, openDrawer, ago, list, skeleton } from "../ui.js";
import { DEMO_AUTOMATION } from "../data.js";

const TONE = { pass: "good", fail: "bad", na: "neutral", error: "warn" };
const LABEL = { pass: "Passing", fail: "Failing", na: "Not applicable", error: "Error" };
const AZURE_ROLES = `APP="<YOUR_AZURE_APP_CLIENT_ID>"
SUB="<TARGET_SUBSCRIPTION_ID>"
az role assignment create --assignee "$APP" --role "Reader" --scope "/subscriptions/$SUB" -o none
az role assignment create --assignee "$APP" --role "Security Reader" --scope "/subscriptions/$SUB" -o none`;

const demo = () => sync.mode !== "cloud";
/** Demo: fictional sample results so visitors see what a connected source produces. */
const source = () => demo()
  ? { connections: DEMO_AUTOMATION.connections.map((c) => ({ ...c, status: "ok", last_run: null, connected_by: "sample data" })), results: DEMO_AUTOMATION.results }
  : automation;
const HEAD = `<header class="page-head"><div><p class="eyebrow">Integrations</p><h1>Connectors</h1>
  <p class="muted">Read-only integrations that check your cloud, identity and security tools every night and keep controls and evidence up to date.</p></div></header>`;

const M365_CONSENT = `APP=<AZURE_CLIENT_ID>
for ROLE in Policy.Read.All Directory.Read.All RoleManagement.Read.Directory AuditLog.Read.All DeviceManagementManagedDevices.Read.All DeviceManagementConfiguration.Read.All SecurityEvents.Read.All SecurityAlert.Read.All SharePointTenantSettings.Read.All; do
  ROLE_ID=$(az ad sp show --id 00000003-0000-0000-c000-000000000000 --query "appRoles[?value=='$ROLE'].id" -o tsv)
  az ad app permission add --id $APP --api 00000003-0000-0000-c000-000000000000 --api-permissions $ROLE_ID=Role
done
az ad app permission admin-consent --id $APP`;

export function render(param) {
  if (!automation.loaded) return `${HEAD}${skeleton("cards", 6)}`;
  const src = source();
  const conn = (id) => src.connections.find((c) => c.connector === id);
  const resultsFor = (id) => src.results.filter((r) => r.connector === id);
  const focus = automation.catalog.find((c) => c.id === param);
  return `
  <header class="page-head">
    <div><p class="eyebrow">Integrations</p><h1>Connectors</h1>
      <p class="muted">Read-only integrations. Checks run nightly (06:17 UTC) and on demand; failures update control status and route to the owning team.</p></div>
  </header>
  ${demo() ? `<div class="callout">${icon("sparkles")}<p><b>Sample results.</b> Azure and Microsoft 365 below show fictional data so you can see what a connected source produces.
    ${session.authEnabled ? `<a class="link" href="/auth/login">Sign in with Microsoft</a> to connect your own tenant (read-only).` : "Connect your own tenant in your organization's shared workspace."}</p></div>` : ""}
  <section class="connector-grid">${automation.catalog.map((c) => {
    const k = conn(c.id), rs = resultsFor(c.id), fail = rs.filter((r) => r.status === "fail").length, pass = rs.filter((r) => r.status === "pass").length;
    return `<a class="card connector ${k ? "on" : ""} ${c.available ? "" : "soon"}" href="#connectors/${c.id}">
      <div class="connector-top"><span class="provider-icon">${icon(c.category === "Cloud" ? "cloud" : c.category === "Identity" ? "shield" : c.category === "Ticketing" ? "clipboard" : "layers", 20)}</span>
        ${k ? (k.status === "error" ? pill("Error", "warn") : demo() ? pill("Sample data", "info") : pill("Connected", "good")) : c.available ? pill("Available", "info") : `<span class="tag">Coming next</span>`}</div>
      <h3>${esc(c.name)}</h3><p class="muted fine">${esc(c.description)}</p>
      ${k ? `<div class="connector-stats"><span class="good-text">${pass} passing</span><span class="${fail ? "bad-text" : "muted"}">${fail} failing</span><span class="muted">${k.last_run ? `ran ${ago(Date.parse(k.last_run))}` : ""}</span></div>` : ""}
    </a>`; }).join("")}</section>
  ${focus ? detail(focus, conn(focus.id), resultsFor(focus.id)) : ""}`;
}

function detail(c, k, rs) {
  const admin = !demo() && sync.role === "admin", canRun = !demo() && sync.role !== "auditor", canTask = demo() || sync.role !== "auditor";
  if (!c.available) {
    return `<section class="card" id="detail"><div class="card-head"><h2>${esc(c.name)}</h2><span class="tag">Coming next</span></div>
      <p>${esc(c.description)}</p><h4>Will read</h4>${list(c.reads)}</section>`;
  }
  if (!k) {
    return `<section class="card" id="detail"><div class="card-head"><h2>Connect ${esc(c.name)}</h2></div>
      <div class="grid two"><div><h4>Reads</h4>${list(c.reads)}</div><div><h4>Never reads</h4>${list(c.neverReads)}</div></div>
      <h4>Setup</h4><ol class="bullets">${c.setup.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>
      ${c.id === "azure" ? `<pre class="code">${esc(AZURE_ROLES)}</pre>` : ""}
      ${c.id === "microsoft365" || c.id === "intune" ? `<p class="fine muted">Run once in Azure Cloud Shell as a Global Administrator (covers Microsoft 365, Entra, Intune and Defender):</p><pre class="code">${esc(M365_CONSENT)}</pre>` : ""}
      ${c.id === "aws" ? `<p><a class="btn" href="/api/connectors/aws/template" download>${icon("download")} Download CloudFormation template</a>
        <span class="muted fine">Bound to this workspace. The role can perform only the 12 read actions listed under "Reads".</span></p>` : ""}
      <div class="form-grid">${c.fields.map((f) => `<label>${esc(f.label)}${f.optional ? ` <span class="muted">(optional)</span>` : ""}<input data-field="${esc(f.key)}" maxlength="2000" placeholder="${esc(f.placeholder ?? "")}"></label>`).join("")}</div>
      <h4>Checks (${c.checks.length})</h4><ul class="bullets">${c.checks.map((x) => `<li>${esc(x.title)} <span class="muted fine">→ ${x.controls.map(esc).join(", ")} · ${esc(x.team)}</span></li>`).join("")}</ul>
      ${admin ? `<button class="btn primary" id="cn-connect" type="button">${icon("check")} Connect & run checks</button>`
        : demo() ? (session.authEnabled ? `<a class="btn primary" href="/auth/login">${icon("shield")} Sign in with Microsoft to connect</a>` : `<p class="muted">Connect sources in your organization's shared workspace.</p>`)
        : `<p class="muted">Only admins can connect integrations.</p>`}
      <div id="cn-out"></div></section>`;
  }
  const byId = new Map(rs.map((r) => [r.check_id, r]));
  return `<section class="card flush" id="detail">
    <div class="card-head pad"><h2>${esc(c.name)}</h2><div class="row">
      <span class="muted fine">${demo() ? "Fictional sample results" : `${k.last_run ? `Last run ${ago(Date.parse(k.last_run))}` : "Not run yet"} · connected by ${esc(k.connected_by)}`}</span>
      ${canRun ? `<button class="btn sm" id="cn-run" type="button">${icon("refresh", 14)} Run now</button>` : ""}
      ${admin ? `<button class="btn sm ghost" id="cn-disconnect" type="button">Disconnect</button>` : ""}</div></div>
    ${k.last_error ? `<p class="error pad-x">${icon("alert", 16)} ${esc(k.last_error)}</p>` : ""}
    <div class="table-wrap"><table><thead><tr><th>Check</th><th>Result</th><th>Controls</th><th>Owner team</th><th></th></tr></thead><tbody>
    ${c.checks.map((x) => { const r = byId.get(x.id);
      return `<tr><td><b>${esc(x.title)}</b><br><small class="muted">${esc(r?.summary ?? "Not run yet")}</small>
          ${r?.findings?.length ? `<details class="findings"><summary>${r.findings.length} finding${r.findings.length > 1 ? "s" : ""}</summary><ul>${r.findings.map((f) => `<li><b>${esc(f.resource)}</b> ${esc(f.detail)}</li>`).join("")}</ul><p class="fine"><b>Fix:</b> ${esc(x.remediation)}</p></details>` : ""}
          ${r?.status === "fail" && r.previous_status === "pass" ? `<span class="tag bad">newly failing</span>` : ""}</td>
        <td>${r ? pill(LABEL[r.status], TONE[r.status]) : `<span class="muted">—</span>`}${x.severity && r?.status === "fail" ? `<br><small class="muted">${esc(x.severity)}</small>` : ""}</td>
        <td>${x.controls.map((id) => `<a class="tag link-tag" href="#controls/${esc(id)}">${esc(id)}</a>`).join("")}<br><small class="muted">${x.references.slice(0, 2).map(esc).join(" · ")}</small></td>
        <td class="fine">${esc(x.team)}</td>
        <td>${r?.status === "fail" && canTask ? `<button class="btn sm" type="button" data-task="${esc(x.id)}">${icon("plus", 13)} Task</button>` : ""}</td></tr>`; }).join("")}
    </tbody></table></div></section>`;
}

async function call(path, body) {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || `Request failed (${res.status})`);
  return d;
}

/** After results arrive, make sure mapped controls exist in this workspace. */
function syncControls() {
  if (demo() || sync.role === "auditor") return;
  const ids = automation.catalog.flatMap((c) => automation.connections.some((k) => k.connector === c.id) ? c.checks.flatMap((x) => x.controls) : []);
  if (ensureControls([...new Set(ids)])) save();
}

export function bind(root, param) {
  if (!automation.loaded) { loadAutomation().then(() => { syncControls(); root.dispatchEvent(new CustomEvent("rerender")); }); return; }
  if (param) $("#detail", root)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const busy = (b, text) => { b.disabled = true; b.innerHTML = `<span class="spinner"></span>${text}`; };
  $("#cn-connect", root)?.addEventListener("click", async (e) => {
    busy(e.currentTarget, "Connecting and running checks…");
    const config = Object.fromEntries($$("[data-field]", root).map((i) => [i.dataset.field, i.value.trim()]));
    try {
      const r = await call(`/api/connectors/${param}/connect`, { config });
      toast(`Connected: ${r.passed} passing, ${r.failed} failing`);
      log(`connected ${param} (${r.passed} passing, ${r.failed} failing)`); save();
    } catch (err) { toast(err.message, "bad"); }
    await loadAutomation(); syncControls(); root.dispatchEvent(new CustomEvent("rerender"));
  });
  $("#cn-run", root)?.addEventListener("click", async (e) => {
    busy(e.currentTarget, "Running…");
    try { const r = await call(`/api/connectors/${param}/run`); toast(`${r.passed} passing, ${r.failed} failing${r.flipped.length ? `, ${r.flipped.length} newly failing` : ""}`); }
    catch (err) { toast(err.message, "bad"); }
    await loadAutomation(); root.dispatchEvent(new CustomEvent("rerender"));
  });
  $("#cn-disconnect", root)?.addEventListener("click", async () => {
    if (!confirm("Disconnect and delete this connector's stored results?")) return;
    try { await call(`/api/connectors/${param}/disconnect`); toast("Disconnected"); } catch (err) { toast(err.message, "bad"); }
    await loadAutomation(); root.dispatchEvent(new CustomEvent("rerender"));
  });
  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-task]");
    if (!b) return;
    const def = automation.catalog.find((c) => c.id === param)?.checks.find((x) => x.id === b.dataset.task);
    const owner = state.people?.find((p) => p.role && p.role.toLowerCase().includes(def.team.toLowerCase().split(" ")[0]))?.id ?? ME;
    const t = addTask({ title: `${def.title}: ${def.remediation}`.slice(0, 200), controls: def.controls, assignee: owner, priority: def.severity === "Critical" || def.severity === "High" ? "High" : "Medium", dueInDays: def.severity === "Critical" ? 7 : 30, source: "AI" });
    save(); b.disabled = true; b.innerHTML = `${icon("check", 13)} ${t ? t.id : "Exists"}`;
  });
}
