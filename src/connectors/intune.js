/** Intune and Defender connector checks. */
import { Q } from "./aws-sigv4.js";
import { hS, ne, oe, z2 } from "./m365.js";
import { s } from "../runtime/shared.js";

function N2(e, t) {
  let n = e.toLowerCase(),
    i = Number(t.split(".")[0]) || 0,
    r = Number(t.split(".")[2]) || 0;
  return n === "windows" && i === 10 && r > 0 && r < 22e3
    ? "Windows 10 (end of support)"
    : n === "ios" && i > 0 && i < 17
      ? `iOS ${t}`
      : n === "macos" && i > 0 && i < 13
        ? `macOS ${t}`
        : n === "android" && i > 0 && i < 12
          ? `Android ${t}`
          : null;
}
s(N2, "outdated");
var C2 = s(
    (e) => oe(e.managedDeviceOwnerType).toLowerCase() !== "personal",
    "corp",
  ),
  O2 = [
    {
      id: "device-compliance",
      title: "Managed devices meet compliance policy",
      controls: ["END-01", "AST-01"],
      references: [
        "CIS Controls 4.1",
        "ISO 27001 A.8.1",
        "SOC 2 CC6.8",
        "NIST 800-53 CM-6",
      ],
      severity: "High",
      team: "Systems",
      remediation:
        "Open each non-compliant device in Intune, fix the failing setting (usually encryption, OS version or Defender), or retire devices no longer in use.",
      run: ne(async (e) => {
        let t = await e.devices();
        if (!t.length)
          return {
            status: "na",
            summary: "No devices are enrolled in Intune.",
          };
        let n = t.filter(
          (i) =>
            !["compliant", "inGracePeriod"].includes(oe(i.complianceState)),
        );
        return {
          status: n.length ? "fail" : "pass",
          summary: `${t.length - n.length} of ${t.length} devices compliant.`,
          findings: Q(
            n.map((i) => ({
              resource: oe(i.deviceName),
              detail: `${oe(i.complianceState) || "unknown"} \xB7 ${oe(i.operatingSystem)} \xB7 ${oe(i.userPrincipalName)}`,
            })),
          ),
          evidence: { devices: t.length, nonCompliant: n.length },
        };
      }),
    },
    {
      id: "disk-encryption",
      title: "Company laptops and desktops are encrypted",
      controls: ["DAT-02", "END-01"],
      references: [
        "CIS Controls 3.6",
        "ISO 27001 A.8.24",
        "SOC 2 CC6.7",
        "NIST 800-53 SC-28",
      ],
      severity: "High",
      team: "Systems",
      remediation:
        "Deploy an Intune disk encryption policy (BitLocker for Windows, FileVault for macOS) and require encryption in the compliance policy.",
      run: ne(async (e) => {
        let t = (await e.devices()).filter(
          (i) =>
            ["windows", "macos"].includes(
              oe(i.operatingSystem).toLowerCase(),
            ) && C2(i),
        );
        if (!t.length)
          return {
            status: "na",
            summary: "No company Windows or macOS devices enrolled.",
          };
        let n = t.filter((i) => i.isEncrypted !== !0);
        return {
          status: n.length ? "fail" : "pass",
          summary: `${t.length - n.length} of ${t.length} company computers encrypted.`,
          findings: Q(
            n.map((i) => ({
              resource: oe(i.deviceName),
              detail: `${oe(i.operatingSystem)} not encrypted \xB7 ${oe(i.userPrincipalName)}`,
            })),
          ),
          evidence: { computers: t.length, unencrypted: n.length },
        };
      }),
    },
    {
      id: "os-supported",
      title: "Devices run supported operating systems",
      controls: ["VUL-01", "END-01"],
      references: [
        "CIS Controls 2.2",
        "ISO 27001 A.8.8",
        "SOC 2 CC7.1",
        "NIST 800-53 SA-22",
      ],
      severity: "High",
      team: "Systems",
      remediation:
        "Upgrade Windows 10 devices to Windows 11 (or enroll in Extended Security Updates) and update mobile and Mac devices; block outdated versions in the compliance policy.",
      run: ne(async (e) => {
        let t = await e.devices();
        if (!t.length)
          return {
            status: "na",
            summary: "No devices are enrolled in Intune.",
          };
        let n = t
          .map((i) => ({
            d: i,
            why: N2(oe(i.operatingSystem), oe(i.osVersion)),
          }))
          .filter((i) => i.why);
        return {
          status: n.length ? "fail" : "pass",
          summary: n.length
            ? `${n.length} of ${t.length} devices on unsupported or outdated systems.`
            : `All ${t.length} devices on supported systems.`,
          findings: Q(
            n.map(({ d: i, why: r }) => ({
              resource: oe(i.deviceName),
              detail: `${r} \xB7 ${oe(i.userPrincipalName)}`,
            })),
          ),
          evidence: { devices: t.length, outdated: n.length },
        };
      }),
    },
    {
      id: "stale-devices",
      title: `Devices have checked in within ${hS} days`,
      controls: ["AST-01"],
      references: ["CIS Controls 1.1", "ISO 27001 A.5.9", "NIST 800-53 CM-8"],
      severity: "Medium",
      team: "Systems",
      remediation:
        "Confirm whether each listed device is still in use; retire and wipe lost or replaced devices in Intune so the inventory stays accurate.",
      run: ne(async (e) => {
        let t = await e.devices();
        if (!t.length)
          return {
            status: "na",
            summary: "No devices are enrolled in Intune.",
          };
        let n = Date.now() - hS * 864e5,
          i = t.filter((r) => (Date.parse(oe(r.lastSyncDateTime)) || 0) < n);
        return {
          status: i.length ? "fail" : "pass",
          summary: i.length
            ? `${i.length} devices haven't synced in ${hS}+ days.`
            : `All ${t.length} devices synced recently.`,
          findings: Q(
            i.map((r) => ({
              resource: oe(r.deviceName),
              detail: `last sync ${oe(r.lastSyncDateTime).slice(0, 10) || "never"}`,
            })),
          ),
          evidence: { devices: t.length, stale: i.length },
        };
      }),
    },
    {
      id: "compliance-policies",
      title: "Compliance policies exist for every platform in use",
      controls: ["END-01"],
      references: ["CIS Controls 4.1", "ISO 27001 A.8.9", "NIST 800-53 CM-2"],
      severity: "Medium",
      team: "Systems",
      remediation:
        "Create an Intune compliance policy for each listed platform (minimum OS, encryption, Defender, password) and assign it to all users.",
      run: ne(async (e) => {
        let t = await e.all(
            "/deviceManagement/deviceCompliancePolicies?$select=id,displayName",
          ),
          n = new Set(
            (await e.devices())
              .map((o) => oe(o.operatingSystem).toLowerCase())
              .filter(Boolean),
          ),
          i = new Set(
            t
              .map((o) => oe(o["@odata.type"]).toLowerCase())
              .flatMap((o) =>
                [
                  o.includes("windows") && "windows",
                  o.includes("macos") && "macos",
                  o.includes("ios") && "ios",
                  o.includes("android") && "android",
                ].filter(Boolean),
              ),
          ),
          r = [...n].filter(
            (o) =>
              ["windows", "macos", "ios", "android"].includes(o) && !i.has(o),
          );
        return t.length
          ? {
              status: r.length ? "fail" : "pass",
              summary: `${t.length} compliance policies; platforms in use: ${[...n].join(", ") || "none"}.`,
              findings: r.map((o) => ({
                resource: o,
                detail:
                  "devices enrolled but no compliance policy for this platform",
              })),
              evidence: { policies: t.length, platforms: [...n] },
            }
          : {
              status: "fail",
              summary: "No device compliance policies are configured.",
              findings: [
                { resource: "Intune", detail: "no compliance policies" },
              ],
            };
      }),
    },
    {
      id: "secure-score",
      title: "Microsoft Secure Score is at least 60%",
      controls: ["VUL-01", "LOG-01"],
      references: ["CIS Controls 4.1", "ISO 27001 A.5.36", "NIST CSF ID.RA-01"],
      severity: "Medium",
      team: "SecOps",
      remediation:
        "Work through the top Secure Score recommendations in the Defender portal (identity and device actions usually give the biggest gains).",
      run: ne(async (e) => {
        let t = (await e.get("/security/secureScores?$top=1")).value?.[0];
        if (!t) return { status: "na", summary: "No Secure Score data yet." };
        let n = Math.round(
          (Number(t.currentScore) / Math.max(1, Number(t.maxScore))) * 100,
        );
        return {
          status: n >= 60 ? "pass" : "fail",
          summary: `Secure Score ${n}% (${Math.round(Number(t.currentScore))} of ${Math.round(Number(t.maxScore))}).`,
          findings:
            n >= 60
              ? []
              : [
                  {
                    resource: "Microsoft Secure Score",
                    detail: `${n}%, below the 60% target`,
                  },
                ],
          evidence: { percent: n },
        };
      }),
    },
    {
      id: "open-high-alerts",
      title: "No unresolved high-severity security alerts",
      controls: ["IR-01", "LOG-01"],
      references: [
        "CIS Controls 13.1",
        "ISO 27001 A.5.25",
        "SOC 2 CC7.3",
        "NIST 800-53 IR-4",
      ],
      severity: "Critical",
      team: "SecOps",
      remediation:
        "Triage each listed alert in the Microsoft Defender portal: investigate, contain, then resolve with a classification.",
      run: ne(async (e) => {
        let t = await e.all(
          "/security/alerts_v2?$filter=severity eq 'high' and status ne 'resolved'&$top=100",
        );
        return {
          status: t.length ? "fail" : "pass",
          summary: t.length
            ? `${t.length} unresolved high-severity alerts.`
            : "No unresolved high-severity alerts.",
          findings: Q(
            t.map((n) => ({
              resource: oe(n.title),
              detail: `${oe(n.serviceSource)} \xB7 since ${oe(n.createdDateTime).slice(0, 10)}`,
            })),
          ),
          evidence: { open: t.length },
        };
      }),
    },
    {
      id: "jailbroken-devices",
      title: "No jailbroken or rooted devices",
      controls: ["END-01"],
      references: ["CIS Controls 4.1", "ISO 27001 A.8.1", "NIST 800-53 CM-7"],
      severity: "High",
      team: "Systems",
      remediation:
        "Mark jailbroken/rooted devices non-compliant in the iOS and Android compliance policies, block their access with Conditional Access, and wipe company data from them.",
      run: ne(async (e) => {
        let t = (await e.devices()).filter((i) =>
          ["ios", "android"].includes(oe(i.operatingSystem).toLowerCase()),
        );
        if (!t.length)
          return { status: "na", summary: "No mobile devices enrolled." };
        let n = t.filter((i) => oe(i.jailBroken).toLowerCase() === "true");
        return {
          status: n.length ? "fail" : "pass",
          summary: n.length
            ? `${n.length} jailbroken or rooted devices.`
            : `None of ${t.length} mobile devices are jailbroken or rooted.`,
          findings: Q(
            n.map((i) => ({
              resource: oe(i.deviceName),
              detail: `${oe(i.operatingSystem)} jailbroken/rooted \xB7 ${oe(i.userPrincipalName)}`,
            })),
          ),
        };
      }),
    },
    {
      id: "secure-score-actions",
      title: "High-impact Secure Score actions are implemented",
      controls: ["VUL-01"],
      references: [
        "Microsoft Secure Score",
        "CIS Controls 4.1",
        "NIST CSF PR.PS-01",
      ],
      severity: "Medium",
      team: "SecOps",
      remediation:
        "Work through the listed improvement actions in the Microsoft Defender portal \u2192 Secure Score; each shows the exact setting to change.",
      run: ne(async (e) => {
        let t = (await e.get("/security/secureScores?$top=1")).value?.[0];
        if (!t) return { status: "na", summary: "No Secure Score data yet." };
        let n = new Map(
            (t.controlScores ?? []).map((o) => [
              oe(o.controlName),
              Number(o.score) || 0,
            ]),
          ),
          r = (await e.all("/security/secureScoreControlProfiles?$top=200"))
            .filter((o) => !o.deprecated && Number(o.maxScore) >= 5)
            .map((o) => ({
              title: oe(o.title),
              gap: Number(o.maxScore) - (n.get(oe(o.id)) ?? 0),
              cost: oe(o.implementationCost),
            }))
            .filter((o) => o.gap >= 5)
            .sort((o, a) => a.gap - o.gap);
        return {
          status: r.length ? "fail" : "pass",
          summary: r.length
            ? `${r.length} high-impact improvement actions open (top ${Math.min(10, r.length)} listed).`
            : "All high-impact Secure Score actions are done.",
          findings: r
            .slice(0, 10)
            .map((o) => ({
              resource: o.title,
              detail: `+${Math.round(o.gap)} points${o.cost ? ` \xB7 ${o.cost.toLowerCase()} effort` : ""}`,
            })),
        };
      }),
    },
  ],
  QE = {
    id: "intune",
    name: "Microsoft Intune & Defender",
    category: "Endpoint",
    description:
      "Device compliance, disk encryption, supported OS versions, device inventory, Secure Score and open high-severity alerts.",
    reads: [
      "Managed device inventory and compliance state",
      "Compliance policy names",
      "Microsoft Secure Score and alert titles",
    ],
    neverReads: [
      "Files, email or browsing on devices",
      "Device location or personal data on personal devices",
      "Anything outside your own tenant",
    ],
    setup: [
      "Uses the same Entra app registration; it reads your own tenant only.",
      "A Global Administrator grants read-only application permissions once: DeviceManagementManagedDevices.Read.All, DeviceManagementConfiguration.Read.All, SecurityEvents.Read.All and SecurityAlert.Read.All.",
      "Needs Intune licences for device checks and Defender for Secure Score and alerts; without them those checks show N/A.",
    ],
    fields: [],
    available: !0,
    context: z2,
    checks: O2,
  };
var D2 = 8,
  M2 = "https://cloudflare-dns.com/dns-query";
async function eP(e, t) {
  let n = await fetch(`${M2}?name=${encodeURIComponent(e)}&type=${t}`, {
    headers: { accept: "application/dns-json" },
  });
  if (!n.ok) throw new Error(`DNS lookup failed for ${e}`);
  let i = await n.json(),
    r = t === "TXT" ? 16 : 5;
  return (i.Answer ?? [])
    .filter((o) => o.type === r)
    .map((o) =>
      t === "TXT"
        ? o.data.replace(/^"|"$/g, "").replace(/"\s*"/g, "")
        : o.data.replace(/\.$/, ""),
    );
}

export { C2, D2, M2, N2, O2, QE, eP };
