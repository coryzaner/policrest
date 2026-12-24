/** Read-only Azure connector checks. */
import { Q } from "./aws-sigv4.js";
import { s } from "../runtime/shared.js";

var pS = "https://management.azure.com",
  k2 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function S2(e, t, n) {
  let i = n?.tenantId || e.ENTRA_TENANT_ID || "";
  if (!k2.test(i)) throw new Error("Tenant ID must be a GUID");
  if (!e.ENTRA_CLIENT_ID || !e.ENTRA_CLIENT_SECRET)
    throw new Error(
      "The Entra app registration isn't configured on this deployment",
    );
  let r = await fetch(
      `https://login.microsoftonline.com/${i}/oauth2/v2.0/token`,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: e.ENTRA_CLIENT_ID,
          client_secret: e.ENTRA_CLIENT_SECRET,
          grant_type: "client_credentials",
          scope: `${pS}/.default`,
        }),
      },
    ),
    o = await r.json();
  if (!o.access_token)
    throw new Error(
      `Azure sign-in failed: ${
        o.error_description?.split(`
`)[0] ?? r.status
      }`,
    );
  let a = {
      authorization: `Bearer ${o.access_token}`,
      "content-type": "application/json",
    },
    c = s(async (f) => {
      let h = await fetch(`${pS}${f}`, { headers: a }),
        _ = await h.json().catch(() => ({}));
      if (!h.ok)
        throw new Error(`Azure API ${h.status}: ${_.error?.message ?? f}`);
      return _;
    }, "arm"),
    u = await c("/subscriptions?api-version=2022-12-01"),
    l = (t.subscriptionIds ?? "")
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((f) => f.toLowerCase()),
    d = (u.value ?? [])
      .filter(
        (f) =>
          f.state === "Enabled" &&
          (!l.length || l.includes(f.subscriptionId.toLowerCase())),
      )
      .map((f) => ({ id: f.subscriptionId, name: f.displayName }));
  if (!d.length)
    throw new Error(
      "No subscriptions visible. Assign the Reader role to the app on at least one subscription.",
    );
  let p = s(async (f) => {
    let h = [],
      _;
    do {
      let w = await fetch(
          `${pS}/providers/Microsoft.ResourceGraph/resources?api-version=2022-10-01`,
          {
            method: "POST",
            headers: a,
            body: JSON.stringify({
              subscriptions: d.map((A) => A.id),
              query: f,
              options: {
                resultFormat: "objectArray",
                $top: 1e3,
                ...(_ ? { $skipToken: _ } : {}),
              },
            }),
          },
        ),
        k = await w.json();
      if (!w.ok)
        throw new Error(
          `Resource Graph ${w.status}: ${k.error?.message ?? "query failed"}`,
        );
      (h.push(...(k.data ?? [])), (_ = k.$skipToken));
    } while (_ && h.length < 5e3);
    return h;
  }, "graph");
  return { token: o.access_token, subscriptions: d, graph: p, arm: c };
}
s(S2, "azureContext");
var we = s((e) => String(e ?? ""), "s");
var $2 = [
    {
      id: "storage-secure",
      title: "Storage accounts block public access and require secure transfer",
      controls: ["DAT-02"],
      references: [
        "CIS Azure 3.1, 3.7",
        "ISO 27001 A.8.24",
        "SOC 2 CC6.7",
        "NIST 800-53 SC-8",
      ],
      severity: "High",
      team: "Cloud Architect",
      remediation:
        "Set 'Allow Blob anonymous access' to Disabled, 'Secure transfer required' to Enabled and minimum TLS to 1.2 on each listed account.",
      async run(e) {
        let t =
          await e.graph(`resources | where type =~ 'microsoft.storage/storageaccounts'
        | project name, id, allowBlob = tobool(properties.allowBlobPublicAccess), https = tobool(properties.supportsHttpsTrafficOnly), tls = tostring(properties.minimumTlsVersion)`);
        if (!t.length)
          return { status: "na", summary: "No storage accounts found." };
        let n = t.filter(
          (i) =>
            i.allowBlob === !0 ||
            i.https === !1 ||
            (i.tls && i.tls !== "TLS1_2" && i.tls !== "TLS1_3"),
        );
        return {
          status: n.length ? "fail" : "pass",
          summary: `${t.length - n.length} of ${t.length} storage accounts compliant.`,
          findings: Q(
            n.map((i) => ({
              resource: we(i.name),
              detail: [
                i.allowBlob === !0 && "anonymous blob access allowed",
                i.https === !1 && "HTTP allowed",
                i.tls &&
                  i.tls !== "TLS1_2" &&
                  i.tls !== "TLS1_3" &&
                  `minimum TLS ${i.tls}`,
              ]
                .filter(Boolean)
                .join("; "),
            })),
          ),
          evidence: t.map((i) => ({
            name: i.name,
            allowBlob: i.allowBlob,
            https: i.https,
            tls: i.tls,
          })),
        };
      },
    },
    {
      id: "nsg-mgmt-ports",
      title: "No RDP (3389) or SSH (22) open to the internet",
      controls: ["NET-01"],
      references: [
        "CIS Azure 6.1, 6.2",
        "ISO 27001 A.8.20",
        "SOC 2 CC6.6",
        "NIST 800-53 SC-7",
      ],
      severity: "Critical",
      team: "Cloud Architect",
      remediation:
        "Remove inbound Allow rules from Any/Internet to ports 22 and 3389; use Azure Bastion or just-in-time VM access instead.",
      async run(e) {
        let t =
            await e.graph(`resources | where type =~ 'microsoft.network/networksecuritygroups'
        | mv-expand rule = properties.securityRules
        | where tostring(rule.properties.direction) == 'Inbound' and tostring(rule.properties.access) == 'Allow'
        | extend src = tostring(rule.properties.sourceAddressPrefix), port = tostring(rule.properties.destinationPortRange), ports = rule.properties.destinationPortRanges
        | where src in ('*', 'Internet', '0.0.0.0/0', 'Any')
        | project nsg = name, rule = tostring(rule.name), src, port, ports`),
          n = s(
            (r) =>
              [we(r.port), ...(r.ports ?? [])]
                .filter(Boolean)
                .some(
                  (a) =>
                    a === "*" ||
                    a === "22" ||
                    a === "3389" ||
                    (a.includes("-") &&
                      ((c, u) =>
                        (c <= 22 && u >= 22) || (c <= 3389 && u >= 3389))(
                        ...a.split("-").map(Number),
                      )),
                ),
            "opens",
          ),
          i = t.filter(n);
        return {
          status: i.length ? "fail" : "pass",
          summary: i.length
            ? `${i.length} inbound rule(s) expose management ports to the internet.`
            : "No internet-facing RDP/SSH rules found.",
          findings: Q(
            i.map((r) => ({
              resource: `${we(r.nsg)} / ${we(r.rule)}`,
              detail: `from ${we(r.src)} to port ${[we(r.port), ...(r.ports ?? [])].filter(Boolean).join(",")}`,
            })),
          ),
          evidence: {
            internetInboundAllowRules: t.length,
            exposingManagementPorts: i.length,
          },
        };
      },
    },
    {
      id: "keyvault-protection",
      title: "Key Vaults have soft delete and purge protection",
      controls: ["DAT-02", "DAT-03"],
      references: ["CIS Azure 8.5", "ISO 27001 A.8.24", "NIST 800-53 SC-12"],
      severity: "Medium",
      team: "Cloud Architect",
      remediation:
        "Enable purge protection on each listed vault (it cannot be disabled afterwards, which is the point).",
      async run(e) {
        let t =
          await e.graph(`resources | where type =~ 'microsoft.keyvault/vaults'
        | project name, soft = tobool(properties.enableSoftDelete), purge = tobool(properties.enablePurgeProtection)`);
        if (!t.length) return { status: "na", summary: "No Key Vaults found." };
        let n = t.filter((i) => i.soft === !1 || i.purge !== !0);
        return {
          status: n.length ? "fail" : "pass",
          summary: `${t.length - n.length} of ${t.length} vaults protected.`,
          findings: Q(
            n.map((i) => ({
              resource: we(i.name),
              detail: [
                i.soft === !1 && "soft delete off",
                i.purge !== !0 && "purge protection off",
              ]
                .filter(Boolean)
                .join("; "),
            })),
          ),
          evidence: t,
        };
      },
    },
    {
      id: "sql-tls",
      title: "Azure SQL servers require TLS 1.2 and restrict public access",
      controls: ["DAT-02", "NET-01"],
      references: ["CIS Azure 4.1", "ISO 27001 A.8.24", "SOC 2 CC6.7"],
      severity: "Medium",
      team: "Cloud Architect",
      remediation:
        "Set minimal TLS version to 1.2 and disable public network access (use private endpoints).",
      async run(e) {
        let t = await e.graph(`resources | where type =~ 'microsoft.sql/servers'
        | project name, tls = tostring(properties.minimalTlsVersion), pub = tostring(properties.publicNetworkAccess)`);
        if (!t.length)
          return { status: "na", summary: "No Azure SQL servers found." };
        let n = s((r) => ["1.2", "1.3"].includes(we(r)), "tlsOk"),
          i = t.filter((r) => !n(r.tls) || r.pub === "Enabled");
        return {
          status: i.length ? "fail" : "pass",
          summary: `${t.length - i.length} of ${t.length} SQL servers compliant.`,
          findings: Q(
            i.map((r) => ({
              resource: we(r.name),
              detail: [
                !n(r.tls) && `minimum TLS ${we(r.tls) || "not set"}`,
                r.pub === "Enabled" && "public network access enabled",
              ]
                .filter(Boolean)
                .join("; "),
            })),
          ),
          evidence: t,
        };
      },
    },
    {
      id: "defender-plans",
      title:
        "Microsoft Defender for Cloud plans enabled for key resource types",
      controls: ["END-01", "VUL-01"],
      references: [
        "CIS Azure 2.1",
        "ISO 27001 A.8.7, A.8.8",
        "SOC 2 CC7.1",
        "NIST 800-53 RA-5, SI-3",
      ],
      severity: "High",
      team: "SecOps",
      remediation:
        "Enable Defender plans for Servers, Storage, Key Vault and SQL in Defender for Cloud \u2192 Environment settings.",
      async run(e) {
        let t =
            await e.graph(`securityresources | where type =~ 'microsoft.security/pricings'
        | project subscriptionId, plan = name, tier = tostring(properties.pricingTier)`),
          n = ["VirtualMachines", "StorageAccounts", "KeyVaults", "SqlServers"],
          i = t.filter((a) => n.includes(we(a.plan)));
        if (!i.length)
          return {
            status: "error",
            summary:
              "Could not read Defender plans (Security Reader role missing?).",
          };
        let r = i.filter((a) => a.tier !== "Standard"),
          o = s(
            (a) => e.subscriptions.find((c) => c.id === we(a))?.name ?? we(a),
            "subName",
          );
        return {
          status: r.length ? "fail" : "pass",
          summary: `${i.length - r.length} of ${i.length} key Defender plans enabled.`,
          findings: Q(
            r.map((a) => ({
              resource: o(a.subscriptionId),
              detail: `${we(a.plan)} plan is ${we(a.tier) || "off"}`,
            })),
          ),
          evidence: i,
        };
      },
    },
    {
      id: "secure-score",
      title: "Defender for Cloud Secure Score at or above 70%",
      controls: ["GOV-03", "VUL-01"],
      references: ["ISO 27001 6.1.2", "SOC 2 CC3.2", "NIST CSF ID.RA-01"],
      severity: "Medium",
      team: "Cloud Architect",
      remediation:
        "Work through the top Defender for Cloud recommendations by score impact.",
      async run(e) {
        let t =
          await e.graph(`securityresources | where type =~ 'microsoft.security/securescores'
        | project subscriptionId, pct = todouble(properties.score.percentage)`);
        if (!t.length)
          return {
            status: "na",
            summary:
              "Secure Score not available (Defender for Cloud not enabled?).",
          };
        let n = s(
            (r) => e.subscriptions.find((o) => o.id === we(r))?.name ?? we(r),
            "subName",
          ),
          i = t.filter((r) => Number(r.pct) < 0.7);
        return {
          status: i.length ? "fail" : "pass",
          summary: t
            .map(
              (r) =>
                `${n(r.subscriptionId)}: ${Math.round(Number(r.pct) * 100)}%`,
            )
            .join(", "),
          findings: Q(
            i.map((r) => ({
              resource: n(r.subscriptionId),
              detail: `Secure Score ${Math.round(Number(r.pct) * 100)}%`,
            })),
          ),
          evidence: t,
        };
      },
    },
    {
      id: "activity-log-export",
      title: "Subscription activity logs exported (diagnostic settings)",
      controls: ["LOG-01"],
      references: [
        "CIS Azure 5.1.1",
        "ISO 27001 A.8.15",
        "SOC 2 CC7.2",
        "NIST 800-53 AU-6",
      ],
      severity: "Medium",
      team: "SecOps",
      remediation:
        "Create a subscription diagnostic setting that sends the Activity Log to Log Analytics, a storage account or your SIEM.",
      async run(e) {
        let t = [];
        for (let n of e.subscriptions.slice(0, 25))
          (
            (
              await e.arm(
                `/subscriptions/${n.id}/providers/Microsoft.Insights/diagnosticSettings?api-version=2021-05-01-preview`,
              )
            ).value ?? []
          ).length || t.push(n.name);
        return {
          status: t.length ? "fail" : "pass",
          summary: t.length
            ? `${t.length} of ${e.subscriptions.length} subscriptions don't export activity logs.`
            : "All subscriptions export activity logs.",
          findings: t.map((n) => ({
            resource: n,
            detail: "no subscription diagnostic setting",
          })),
          evidence: {
            subscriptions: e.subscriptions.length,
            missing: t.length,
          },
        };
      },
    },
    {
      id: "appservice-https",
      title: "Web apps accept HTTPS only",
      controls: ["DAT-02"],
      references: ["CIS Azure 9.2", "ISO 27001 A.8.24", "NIST 800-53 SC-8"],
      severity: "Medium",
      team: "Cloud Architect",
      remediation:
        "Turn on 'HTTPS Only' for each listed App Service (Settings \u2192 Configuration \u2192 General settings) and set minimum TLS to 1.2.",
      async run(e) {
        let t = await e.graph(
          "resources | where type =~ 'microsoft.web/sites' | project name, https = tobool(properties.httpsOnly)",
        );
        if (!t.length)
          return { status: "na", summary: "No App Service apps found." };
        let n = t.filter((i) => i.https !== !0);
        return {
          status: n.length ? "fail" : "pass",
          summary: `${t.length - n.length} of ${t.length} web apps are HTTPS-only.`,
          findings: Q(
            n.map((i) => ({ resource: we(i.name), detail: "HTTP allowed" })),
          ),
        };
      },
    },
    {
      id: "keyvault-network",
      title: "Key Vaults aren't open to all networks",
      controls: ["NET-01", "DAT-02"],
      references: ["CIS Azure 8.7", "ISO 27001 A.8.20", "NIST 800-53 SC-7"],
      severity: "Medium",
      team: "Cloud Architect",
      remediation:
        "For each listed vault, disable public network access or restrict it to selected networks / private endpoints (Networking \u2192 Firewalls and virtual networks).",
      async run(e) {
        let t = await e.graph(
          "resources | where type =~ 'microsoft.keyvault/vaults' | project name, pna = tostring(properties.publicNetworkAccess), def = tostring(properties.networkAcls.defaultAction)",
        );
        if (!t.length) return { status: "na", summary: "No Key Vaults found." };
        let n = t.filter(
          (i) =>
            we(i.pna).toLowerCase() !== "disabled" &&
            we(i.def).toLowerCase() !== "deny",
        );
        return {
          status: n.length ? "fail" : "pass",
          summary: `${t.length - n.length} of ${t.length} vaults restrict network access.`,
          findings: Q(
            n.map((i) => ({
              resource: we(i.name),
              detail: "reachable from all networks",
            })),
          ),
        };
      },
    },
    {
      id: "vm-public-ip",
      title: "Virtual machines don't have public IP addresses",
      controls: ["NET-01"],
      references: ["CIS Azure 7.x", "ISO 27001 A.8.20", "NIST 800-53 SC-7"],
      severity: "Medium",
      team: "Cloud Architect",
      remediation:
        "Remove public IPs from the listed VMs and reach them through Azure Bastion, a VPN or a load balancer/WAF instead.",
      async run(e) {
        let t =
          await e.graph(`resources | where type =~ 'microsoft.network/networkinterfaces'
        | mv-expand ip = properties.ipConfigurations
        | where isnotempty(ip.properties.publicIPAddress.id)
        | project nic = name, vm = tostring(split(tostring(properties.virtualMachine.id), '/')[8])`);
        return {
          status: t.length ? "fail" : "pass",
          summary: t.length
            ? `${t.length} network interfaces have public IPs.`
            : "No VM network interfaces have public IPs.",
          findings: Q(
            t.map((n) => ({
              resource: we(n.vm) || we(n.nic),
              detail: `public IP on ${we(n.nic)}`,
            })),
          ),
        };
      },
    },
  ],
  XE = {
    id: "azure",
    name: "Microsoft Azure",
    category: "Cloud",
    description:
      "Checks subscription security configuration across storage, network, Key Vault, SQL, Defender for Cloud and logging.",
    reads: [
      "Resource configuration via Azure Resource Graph (storage, network security groups, Key Vault, SQL)",
      "Defender for Cloud plans and Secure Score",
      "Subscription diagnostic settings",
    ],
    neverReads: [
      "Data inside storage accounts, databases or vaults",
      "Secrets, keys or certificates",
      "Anything outside the subscriptions you grant",
    ],
    setup: [
      "The configured Policrest app registration is reused; no new credentials are created.",
      "Assign it the built-in Reader and Security Reader roles on each subscription to monitor (Cloud Shell command below).",
      "Leave Subscription IDs empty to monitor every subscription the app can see.",
    ],
    fields: [
      {
        key: "subscriptionIds",
        label: "Subscription IDs (comma-separated)",
        placeholder: "leave empty for all visible subscriptions",
        optional: !0,
      },
    ],
    available: !0,
    context: S2,
    checks: $2,
  };

export { $2, S2, XE, k2, pS, we };
