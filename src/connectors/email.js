/** Email DNS connector and planned connector stubs. */
import { Q } from "./aws-sigv4.js";
import { JE } from "./aws.js";
import { XE } from "./azure.js";
import { D2, QE, eP } from "./intune.js";
import { YE, ne, pi } from "./m365.js";
import { s } from "../runtime/shared.js";

s(eP, "dns");
async function U2(e, t, n) {
  let o = (
      (
        await (
          await pi(e, n)
        ).get("/domains?$select=id,isVerified,supportedServices")
      ).value ?? []
    )
      .filter(
        (u) =>
          u.isVerified &&
          !/\.onmicrosoft\.com$/i.test(u.id) &&
          (u.supportedServices ?? []).includes("Email"),
      )
      .map((u) => u.id.toLowerCase())
      .slice(0, D2),
    a = new Map(),
    c = s((u, l) => (a.has(u) || a.set(u, l()), a.get(u)), "cached");
  return {
    domains: o,
    txt: s((u) => c(`TXT ${u}`, () => eP(u, "TXT")), "txt"),
    cname: s((u) => c(`CNAME ${u}`, () => eP(u, "CNAME")), "cname"),
  };
}
s(U2, "emailContext");
var xf = s(
    async (e, t) => (await Promise.all(e.domains.map(t))).filter(Boolean),
    "perDomain",
  ),
  If = {
    status: "na",
    summary: "No custom email domains are verified in Microsoft 365.",
  },
  j2 = [
    {
      id: "spf",
      title: "SPF is published and ends in ~all or -all",
      controls: ["NET-01"],
      references: [
        "CIS M365 2.1.8",
        "RFC 7208",
        "Google/Yahoo bulk sender rules",
      ],
      severity: "High",
      team: "Identity & M365",
      remediation:
        "Publish one TXT record per domain: v=spf1 include:spf.protection.outlook.com -all (add any other services that send as you before the -all).",
      run: ne(async (e) => {
        if (!e.domains.length) return If;
        let t = await xf(e, async (n) => {
          let i = (await e.txt(n)).filter((r) => /^v=spf1\b/i.test(r));
          return i.length
            ? i.length > 1
              ? {
                  resource: n,
                  detail: `${i.length} SPF records (only one is allowed)`,
                }
              : /[+?]all\b/i.test(i[0]) || !/[~-]all\b/i.test(i[0])
                ? { resource: n, detail: `weak policy: ${i[0].slice(0, 120)}` }
                : null
            : { resource: n, detail: "no SPF record" };
        });
        return {
          status: t.length ? "fail" : "pass",
          summary: `${e.domains.length - t.length} of ${e.domains.length} domains have a valid SPF record.`,
          findings: Q(t),
        };
      }),
    },
    {
      id: "dmarc",
      title: "DMARC enforces quarantine or reject",
      controls: ["NET-01"],
      references: ["CIS M365 2.1.10", "RFC 7489", "CISA BOD 18-01"],
      severity: "High",
      team: "Identity & M365",
      remediation:
        "Publish _dmarc.<domain> TXT: start with v=DMARC1; p=none; rua=mailto:you@yourdomain, review reports, then move to p=quarantine and p=reject.",
      run: ne(async (e) => {
        if (!e.domains.length) return If;
        let t = await xf(e, async (i) => {
            let r = (await e.txt(`_dmarc.${i}`)).find((a) =>
              /^v=DMARC1/i.test(a),
            );
            if (!r)
              return {
                resource: i,
                detail: "no DMARC record: anyone can spoof this domain",
              };
            let o = /\bp=(\w+)/i.exec(r)?.[1]?.toLowerCase();
            return o !== "quarantine" && o !== "reject"
              ? {
                  resource: i,
                  detail: `policy p=${o ?? "missing"} only monitors; spoofed mail is still delivered`,
                }
              : /\brua=/i.test(r)
                ? null
                : {
                    resource: i,
                    detail: "enforcing, but no rua= address to receive reports",
                  };
          }),
          n = t.filter((i) => !i.detail.startsWith("enforcing"));
        return {
          status: n.length ? "fail" : "pass",
          summary: `${e.domains.length - n.length} of ${e.domains.length} domains enforce DMARC.`,
          findings: Q(t),
        };
      }),
    },
    {
      id: "dkim",
      title: "DKIM signing is enabled for Microsoft 365",
      controls: ["NET-01"],
      references: ["CIS M365 2.1.9", "RFC 6376"],
      severity: "Medium",
      team: "Identity & M365",
      remediation:
        "In Microsoft Defender \u2192 Email authentication settings \u2192 DKIM, publish the two selector CNAME records for each domain and enable signing.",
      run: ne(async (e) => {
        if (!e.domains.length) return If;
        let t = await xf(e, async (n) => {
          let [i, r] = await Promise.all([
            e.cname(`selector1._domainkey.${n}`),
            e.cname(`selector2._domainkey.${n}`),
          ]);
          return i.length || r.length
            ? null
            : { resource: n, detail: "no Microsoft 365 DKIM selector records" };
        });
        return {
          status: t.length ? "fail" : "pass",
          summary: `${e.domains.length - t.length} of ${e.domains.length} domains have DKIM selectors published.`,
          findings: Q(t),
        };
      }),
    },
    {
      id: "mta-sts",
      title: "MTA-STS protects inbound mail in transit",
      controls: ["NET-01", "DAT-02"],
      references: ["RFC 8461", "CIS M365 2.1.x (Exchange)", "NIST 800-177"],
      severity: "Low",
      team: "Identity & M365",
      remediation:
        "Publish _mta-sts.<domain> TXT (v=STSv1; id=...) and an MTA-STS policy file at https://mta-sts.<domain>/.well-known/mta-sts.txt, starting in testing mode.",
      run: ne(async (e) => {
        if (!e.domains.length) return If;
        let t = await xf(e, async (n) =>
          (await e.txt(`_mta-sts.${n}`)).some((i) => /^v=STSv1/i.test(i))
            ? null
            : { resource: n, detail: "no MTA-STS record" },
        );
        return {
          status: t.length ? "fail" : "pass",
          summary: `${e.domains.length - t.length} of ${e.domains.length} domains publish MTA-STS.`,
          findings: Q(t),
        };
      }),
    },
  ],
  tP = {
    id: "email",
    name: "Email security (DNS)",
    category: "Email",
    description:
      "SPF, DMARC, DKIM and MTA-STS for every verified Microsoft 365 email domain, from public DNS.",
    reads: [
      "The list of verified domains (Microsoft Graph)",
      "Public DNS records for those domains",
    ],
    neverReads: ["Mailboxes or messages", "Anything outside your own tenant"],
    setup: [
      "Uses the Microsoft 365 connection; no extra permission is needed beyond Directory.Read.All.",
    ],
    fields: [],
    available: !0,
    context: U2,
    checks: j2,
  };
var gS = s(
    (e, t, n, i, r) => ({
      id: e,
      name: t,
      category: n,
      description: i,
      reads: r,
      neverReads: [],
      setup: [],
      fields: [],
      available: !1,
      checks: [],
    }),
    "planned",
  ),
  _S = [
    XE,
    JE,
    YE,
    QE,
    tP,
    gS(
      "active-directory",
      "Active Directory (on-prem)",
      "Identity",
      "Privileged groups, stale accounts, password policy, krbtgt age, Kerberoastable and delegated accounts via an outbound-only collector.",
      [
        "Group membership, account flags and policy settings (read-only service account)",
      ],
    ),
    gS(
      "splunk",
      "Splunk",
      "Security operations",
      "Log source health, retention, detection coverage and notable events; sends GRC events to Splunk via HEC.",
      [
        "Index/sourcetype ingestion stats, index retention, saved search status",
      ],
    ),
    gS(
      "glpi",
      "GLPI (ITSM)",
      "Ticketing",
      "Open change requests and tickets in GLPI from failed checks and tasks, with a named change approver.",
      ["Writes tickets/changes; reads their status"],
    ),
  ],
  Ru = s((e) => _S.find((t) => t.id === e), "connectorById");

export { If, Ru, U2, _S, gS, j2, tP, xf };
