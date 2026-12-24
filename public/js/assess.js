// Customer-facing consent page for a security assessment: /assess/<token>.
import { esc, icon } from "./ui.js";

const host = document.getElementById("assess");
const token = (location.pathname.match(/^\/assess\/([A-Za-z0-9_-]{20,64})\/?$/) ?? [])[1] ?? "";
const params = new URLSearchParams(location.search);
const MS_LOGO = `<svg width="18" height="18" viewBox="0 0 21 21" aria-hidden="true"><rect x="1" y="1" width="9" height="9" fill="#f25022"/><rect x="11" y="1" width="9" height="9" fill="#7fba00"/><rect x="1" y="11" width="9" height="9" fill="#00a4ef"/><rect x="11" y="11" width="9" height="9" fill="#ffb900"/></svg>`;

const shell = (inner) => `<div class="tc">
  <header class="tc-bar"><div class="tc-org"><img src="/favicon.svg" alt="" width="40" height="40"><div><b>Policrest</b><small>Microsoft 365 &amp; Azure security assessment</small></div></div></header>
  ${inner}
  <footer class="tc-foot"><span>Read-only assessment delivered with Policrest. No changes are made to your environment.</span><span>Powered by <b>Policrest</b></span></footer></div>`;

function fail(title, msg) {
  host.removeAttribute("aria-busy");
  host.innerHTML = shell(`<section class="tc-hero"><h1>${esc(title)}</h1><p>${esc(msg)}</p></section>`);
}

function azureCommand(appId) {
  return `APP="${appId}"
SUB="<TARGET_SUBSCRIPTION_ID>"
az role assignment create --assignee "$APP" --role "Reader" --scope "/subscriptions/$SUB" -o none
az role assignment create --assignee "$APP" --role "Security Reader" --scope "/subscriptions/$SUB" -o none`;
}

(async () => {
  if (location.pathname.startsWith("/assess/expired")) return fail("This sign-in expired", "Please open the assessment link from your email again and retry.");
  if (!token) return fail("Link not found", "This doesn't look like a valid assessment link.");
  const res = await fetch(`/api/assess/${token}`).catch(() => null);
  const d = res ? await res.json().catch(() => ({})) : {};
  if (!res?.ok) return fail("Link not available", d.error || "This assessment link is invalid or has expired. Ask your Policrest contact for a new one.");
  document.title = `${d.customer} · Security assessment`;
  const granted = d.status !== "awaiting_consent" || params.get("done");
  const err = params.get("error");
  host.removeAttribute("aria-busy");
  host.innerHTML = shell(`
    <section class="tc-hero"><p class="eyebrow">Prepared for ${esc(d.customer)}</p>
      <h1>${granted ? "Thank you. Read-only access is granted." : "Grant read-only access for your security assessment"}</h1>
      <p>${granted ? `Policrest can now run the assessment for <b>${esc(d.tenantName || d.customer)}</b>. You'll receive your report with prioritized findings and fixes.` : "Policrest will review your Microsoft Entra ID, Microsoft 365, Intune, Defender and (optionally) Azure configuration against CIS and NIST best practices, then deliver a prioritized report."}</p>
      ${err ? `<p class="error assess-err">${icon("alert", 16)} ${esc(err)}</p>` : ""}
      ${granted ? "" : `<div class="assess-cta"><a class="btn ms lg" href="/assess/${esc(token)}/consent">${MS_LOGO}<span>Sign in with Microsoft to grant access</span></a>
        <small class="muted">Must be done by a Global Administrator (or Privileged Role / Cloud Application Administrator).</small></div>`}
    </section>
    ${granted ? `<section class="tc-sec"><h2>Optional: include Azure subscriptions</h2>
      <p class="tc-sub">To include Azure, run this once in Azure Cloud Shell. It grants read-only Reader and Security Reader on the subscription you name.</p>
      <pre class="code">${esc(azureCommand(d.appId))}</pre></section>` : ""}
    <section class="tc-sec assess-grid">
      <article class="tc-domain"><h3>${icon("check", 15)} What happens</h3><ol class="assess-steps">
        <li>You sign in with Microsoft and approve read-only permissions on Microsoft's own consent screen.</li>
        <li>Policrest runs about 20 automated checks against your tenant.</li>
        <li>You get a report with a score, findings and step-by-step fixes.</li></ol></article>
      <article class="tc-domain"><h3>${icon("shield", 15)} What we never access</h3><ul class="assess-never">
        <li>Email, files, Teams chats or calendars</li><li>Passwords or authentication secrets</li><li>We can't change anything: every permission is read-only</li></ul></article>
    </section>
    <section class="tc-sec"><h2>Permissions requested</h2><div class="card flush"><div class="table-wrap"><table><thead><tr><th>Permission</th><th>Used for</th></tr></thead><tbody>
      ${d.permissions.map((p) => `<tr><td><code>${esc(p.permission)}</code></td><td>${esc(p.why)}</td></tr>`).join("")}</tbody></table></div></div></section>
    <section class="tc-sec"><h2>Removing access afterwards</h2>
      <p class="tc-sub">Any time: Microsoft Entra admin center → Enterprise applications → find <b>Policrest</b> → Delete. Azure role assignments can be removed under each subscription's Access control (IAM).</p></section>`);
})();
