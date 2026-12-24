// Technical baselines: concrete, checkable rules mapped to NIST SP 800-53 Rev. 5 (and CIS v8),
// each implemented by one or more connector checks ("connector:check"). A rule with no
// connected source is "not monitored", never silently "compliant".

export const FAMILIES = {
  AC: "Access Control", IA: "Identification & Authentication", AU: "Audit & Accountability", SC: "System & Communications Protection",
  SI: "System & Information Integrity", RA: "Risk Assessment", CM: "Configuration Management", CP: "Contingency Planning",
};

export const RULES = [
  { id: "R-AC-01", family: "AC", statement: "Inactive accounts are disabled after 90 days", nist: ["AC-2(3)"], cis: ["5.3"], severity: "High", checks: ["microsoft365:inactive-accounts", "active-directory:stale-accounts", "aws:inactive-users"], baselines: ["nist-moderate", "cis-ig1", "nist-low"] },
  { id: "R-AC-02", family: "AC", statement: "Privileged roles are held by a small, named set of accounts", nist: ["AC-6(5)", "AC-6(7)"], cis: ["5.4"], severity: "High", checks: ["microsoft365:admin-roles", "active-directory:privileged-groups"], baselines: ["nist-moderate", "cis-ig1"] },
  { id: "R-AC-03", family: "AC", statement: "Administrative ports (RDP/SSH) are not exposed to the internet", nist: ["AC-17", "SC-7"], cis: ["12.2", "13.4"], severity: "Critical", checks: ["azure:nsg-mgmt-ports", "aws:sg-mgmt-ports"], baselines: ["nist-moderate", "cis-ig1", "nist-low"] },
  { id: "R-AC-04", family: "AC", statement: "Guest and external access to the directory is restricted", nist: ["AC-2", "AC-3"], cis: ["6.1"], severity: "Medium", checks: ["microsoft365:guest-access"], baselines: ["nist-moderate"] },
  { id: "R-IA-01", family: "IA", statement: "All users authenticate with MFA", nist: ["IA-2(1)", "IA-2(2)"], cis: ["6.3", "6.5"], severity: "Critical", checks: ["microsoft365:mfa-registered", "microsoft365:ca-requires-mfa", "aws:iam-users-mfa"], baselines: ["nist-moderate", "cis-ig1", "nist-low"] },
  { id: "R-IA-02", family: "IA", statement: "Cloud root/break-glass accounts use MFA and have no access keys", nist: ["IA-2(1)", "AC-6(5)"], cis: ["6.5"], severity: "Critical", checks: ["aws:root-account"], baselines: ["nist-moderate", "cis-ig1", "nist-low"] },
  { id: "R-IA-03", family: "IA", statement: "Password policy meets length and lockout requirements", nist: ["IA-5(1)", "AC-7"], cis: ["5.2"], severity: "Medium", checks: ["active-directory:password-policy", "aws:password-policy"], baselines: ["nist-moderate", "cis-ig1", "nist-low"] },
  { id: "R-IA-05", family: "IA", statement: "Long-lived access keys are rotated within 90 days", nist: ["IA-5(1)", "IA-5"], cis: ["5.2"], severity: "Medium", checks: ["aws:access-key-age"], baselines: ["nist-moderate", "nist-low"] },
  { id: "R-IA-04", family: "IA", statement: "Legacy authentication protocols are blocked", nist: ["IA-2(8)", "IA-2"], cis: ["6.3"], severity: "High", checks: ["microsoft365:legacy-auth-blocked"], baselines: ["nist-moderate"] },
  { id: "R-AU-01", family: "AU", statement: "Cloud control-plane activity is logged and exported", nist: ["AU-2", "AU-12"], cis: ["8.2"], severity: "High", checks: ["azure:activity-log-export", "aws:cloudtrail"], baselines: ["nist-moderate", "cis-ig1", "nist-low"] },
  { id: "R-AU-02", family: "AU", statement: "Security log sources are reporting to the SIEM", nist: ["AU-6", "SI-4"], cis: ["8.9", "8.11"], severity: "High", checks: ["splunk:sources-reporting"], baselines: ["nist-moderate"] },
  { id: "R-AU-03", family: "AU", statement: "Security logs are retained for at least 1 year", nist: ["AU-11"], cis: ["8.10"], severity: "Medium", checks: ["splunk:retention"], baselines: ["nist-moderate", "nist-low"] },
  { id: "R-SC-01", family: "SC", statement: "Data in transit requires TLS 1.2 or later", nist: ["SC-8", "SC-8(1)"], cis: ["3.10"], severity: "High", checks: ["azure:storage-secure", "azure:sql-tls"], baselines: ["nist-moderate", "nist-low"] },
  { id: "R-SC-02", family: "SC", statement: "Storage is not publicly accessible", nist: ["SC-7", "AC-3", "SC-28"], cis: ["3.3"], severity: "Critical", checks: ["azure:storage-secure", "aws:s3-public-access"], baselines: ["nist-moderate", "cis-ig1", "nist-low"] },
  { id: "R-SC-03", family: "SC", statement: "Encryption keys are protected from deletion", nist: ["SC-12", "SC-28"], cis: ["3.11"], severity: "Medium", checks: ["azure:keyvault-protection"], baselines: ["nist-moderate"] },
  { id: "R-SC-04", family: "SC", statement: "Data at rest is encrypted by default", nist: ["SC-28", "SC-28(1)"], cis: ["3.11"], severity: "High", checks: ["aws:ebs-encryption"], baselines: ["nist-moderate"] },
  { id: "R-SI-01", family: "SI", statement: "Threat protection is enabled for servers, storage, key vaults and databases", nist: ["SI-3", "SI-4"], cis: ["10.1", "13.1"], severity: "High", checks: ["azure:defender-plans", "aws:guardduty"], baselines: ["nist-moderate", "cis-ig1", "nist-low"] },
  { id: "R-SI-02", family: "SI", statement: "Endpoints are compliant and disk-encrypted", nist: ["SI-3", "SC-28", "CM-6"], cis: ["4.1", "10.1"], severity: "High", checks: ["intune:device-compliance", "intune:disk-encryption"], baselines: ["nist-moderate", "cis-ig1"] },
  { id: "R-SI-03", family: "SI", statement: "High-severity security alerts are resolved within 7 days", nist: ["SI-4", "IR-4"], cis: ["17.4"], severity: "High", checks: ["intune:open-high-alerts", "splunk:notable-events"], baselines: ["nist-moderate"] },
  { id: "R-RA-01", family: "RA", statement: "Cloud security posture score stays at or above target", nist: ["RA-5", "CA-7"], cis: ["7.1"], severity: "Medium", checks: ["azure:secure-score", "aws:security-hub"], baselines: ["nist-moderate", "cis-ig1"] },
  { id: "R-CM-01", family: "CM", statement: "Security configuration benchmarks are continuously evaluated", nist: ["CM-6", "CM-7", "CA-7"], cis: ["4.1"], severity: "Medium", checks: ["azure:defender-plans", "aws:security-hub"], baselines: ["nist-moderate"] },
  { id: "R-CP-01", family: "CP", statement: "Backup and key material is protected against deletion", nist: ["CP-9", "SC-12"], cis: ["11.3"], severity: "Medium", checks: ["azure:keyvault-protection"], baselines: ["nist-moderate"] },
];

/** Default owner team per NIST family; a connector check's own team wins. */
export const FAMILY_TEAM = { AC: "Identity & M365", IA: "Identity & M365", AU: "SecOps", SI: "SecOps", SC: "Cloud Architect", RA: "Cloud Architect", CM: "Cloud Architect", CP: "Systems" };

export const BASELINES = [
  { id: "nist-moderate", name: "NIST SP 800-53 Rev. 5 · Moderate", description: "Technical subset of the Moderate baseline that can be verified automatically." },
  { id: "nist-low", name: "NIST SP 800-53 Rev. 5 · Low", description: "Technical subset of the Low baseline." },
  { id: "custom", name: "Custom baseline", description: "Start from NIST Moderate and switch rules on or off." },
];

/** Rules in force for the workspace's chosen baseline (custom = Moderate minus disabled, plus enabled extras). */
export function activeRules(cfg) {
  const base = cfg?.base ?? "nist-moderate";
  if (base !== "custom") return RULES.filter((r) => r.baselines.includes(base));
  const disabled = new Set(cfg.disabled ?? []), enabled = new Set(cfg.enabled ?? []);
  return RULES.filter((r) => (r.baselines.includes("nist-moderate") && !disabled.has(r.id)) || enabled.has(r.id));
}

/**
 * Evaluates one rule against connector results and approved exceptions.
 * status: compliant | violations | not-monitored | error
 */
export function evaluate(rule, automation, exceptions = []) {
  const now = new Date().toISOString().slice(0, 10);
  const sources = rule.checks.map((ref) => {
    const [connector, check] = ref.split(":");
    const connected = automation.connections.some((c) => c.connector === connector);
    const result = automation.results.find((r) => r.connector === connector && r.check_id === check);
    const def = automation.catalog.find((c) => c.id === connector);
    return { ref, connector, check, connected, result, name: def?.name ?? connector, checkDef: def?.checks.find((c) => c.id === check) };
  });
  const live = sources.filter((s) => s.connected && s.result);
  const violations = live.filter((s) => s.result.status === "fail").flatMap((s) =>
    (s.result.findings?.length ? s.result.findings : [{ resource: s.name, detail: s.result.summary }]).map((f) => {
      const ex = exceptions.find((e) => e.ruleId === rule.id && e.resource === f.resource && e.expires >= now);
      return { ...f, source: s.name, connector: s.connector, team: s.checkDef?.team ?? FAMILY_TEAM[rule.family] ?? "", remediation: s.checkDef?.remediation ?? "", exception: ex ?? null, firstSeen: s.result.run_at };
    }));
  const open = violations.filter((v) => !v.exception);
  const status = !live.length ? "not-monitored" : open.length ? "violations" : live.some((s) => s.result.status === "error") ? "error" : "compliant";
  return { status, sources, violations, open };
}
