// Sample workspace for the public demo. "Northwind Analytics" and every person in it are fictional.
// Dates are relative to today so the demo never goes stale.
const DAY = 86400000;
export const d = (offset) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);

export const ORG = {
  name: "Northwind Analytics",
  context: "Fictional 120-person B2B SaaS analytics company. Hosts customer data in AWS, uses Microsoft 365 and Okta, sells to mid-market healthcare and retail customers, pursuing SOC 2 Type II and ISO 27001.",
};

export const USERS = [
  { id: "u1", name: "Priya Shah", role: "CISO" },
  { id: "u2", name: "Marcus Lee", role: "IT Manager" },
  { id: "u3", name: "Elena Ruiz", role: "Platform Lead" },
  { id: "u4", name: "Sam Okafor", role: "GRC Lead" },
  { id: "u5", name: "Jordan Kim", role: "Engineering Manager" },
  { id: "u6", name: "Taylor Brooks", role: "People Ops" },
  { id: "u7", name: "Alex Chen", role: "Security Engineer" },
];

export const FRAMEWORKS = [
  { id: "soc2", name: "SOC 2", full: "SOC 2 Type II (2017 TSC)" },
  { id: "iso", name: "ISO 27001", full: "ISO/IEC 27001:2022 Annex A" },
  { id: "csf", name: "NIST CSF 2.0", full: "NIST Cybersecurity Framework 2.0" },
  { id: "n53", name: "NIST 800-53", full: "NIST SP 800-53 Rev. 5" },
];

const t = (offset, result, tester, note = "") => ({ date: d(offset), result, tester, note });

export const CONTROLS = [
  { id: "GOV-01", domain: "Governance", title: "Information security policy set", description: "A management-approved security policy set is published, acknowledged by staff and reviewed annually.", owner: "u1", frequency: "Annual", status: "Implemented", implementation: "Policy set approved by the CEO. Staff acknowledge in the HR system at onboarding and annually. Owner: CISO.", tests: [t(-40, "Pass", "u4")], map: { n53: ["PL-1", "PM-1"], csf: ["GV.PO-01", "GV.PO-02"], soc2: ["CC1.1", "CC5.3"], iso: ["A.5.1"], cis: [] } },
  { id: "GOV-02", domain: "Governance", title: "Security roles and responsibilities", description: "Security roles, a named security owner and escalation paths are defined and communicated.", owner: "u1", frequency: "Annual", status: "Implemented", implementation: "RACI documented in the ISMS handbook; security team listed on the intranet.", tests: [t(-60, "Pass", "u4")], map: { n53: ["PM-2", "PS-9"], csf: ["GV.RR-02"], soc2: ["CC1.3"], iso: ["A.5.2"], cis: [] } },
  { id: "GOV-03", domain: "Governance", title: "Risk assessment program", description: "Risks are identified, scored and treated at least annually and on significant change.", owner: "u4", frequency: "Annual", status: "Partially implemented", implementation: "Risk register exists but the last full assessment was 14 months ago.", tests: [t(-420, "Pass", "u4")], map: { n53: ["RA-3", "PM-9"], csf: ["ID.RA-01", "GV.RM-01"], soc2: ["CC3.1", "CC3.2"], iso: ["6.1.2"], cis: [] } },
  { id: "IAM-01", domain: "Identity", title: "Single sign-on with MFA", description: "All workforce access to business applications goes through SSO with phishing-resistant MFA.", owner: "u2", frequency: "Continuous", status: "Implemented", implementation: "Okta SSO with FIDO2 keys enforced for all staff. Three legacy apps still use local accounts.", tests: [t(-20, "Pass", "u7"), t(-110, "Pass", "u7")], map: { n53: ["IA-2", "IA-2(1)"], csf: ["PR.AA-01", "PR.AA-03"], soc2: ["CC6.1"], iso: ["A.5.17", "A.8.5"], cis: ["6.3", "6.5"] } },
  { id: "IAM-02", domain: "Identity", title: "Quarterly access reviews", description: "Managers review user access to in-scope systems every quarter and revoke what is not needed.", owner: "u2", frequency: "Quarterly", status: "Partially implemented", implementation: "Reviews done for AWS and Okta last quarter. Not done for Salesforce or the data warehouse.", tests: [t(-35, "Exception", "u4", "Salesforce and warehouse not reviewed")], map: { n53: ["AC-2", "AC-6(7)"], csf: ["PR.AA-05"], soc2: ["CC6.2", "CC6.3"], iso: ["A.5.18"], cis: ["6.1", "6.2"] } },
  { id: "IAM-03", domain: "Identity", title: "Privileged access management", description: "Admin access is separate from daily accounts, time-bound and logged.", owner: "u3", frequency: "Continuous", status: "Not implemented", implementation: "", tests: [], map: { n53: ["AC-6", "AC-6(5)"], csf: ["PR.AA-05"], soc2: ["CC6.1"], iso: ["A.8.2"], cis: ["5.4", "6.8"] } },
  { id: "AST-01", domain: "Assets", title: "Hardware and software inventory", description: "An automated inventory of endpoints, cloud assets and software is maintained.", owner: "u2", frequency: "Continuous", status: "Partially implemented", implementation: "Intune covers laptops. AWS assets tracked in Config but no software inventory.", tests: [t(-50, "Exception", "u7", "No software inventory")], map: { n53: ["CM-8"], csf: ["ID.AM-01", "ID.AM-02"], soc2: ["CC6.1"], iso: ["A.5.9"], cis: ["1.1", "2.1"] } },
  { id: "DAT-01", domain: "Data", title: "Data classification", description: "Data is classified and handling rules exist for each level.", owner: "u4", frequency: "Annual", status: "Partially implemented", implementation: "Classification standard written; sensitivity labels not yet applied in Microsoft 365.", tests: [], map: { n53: ["RA-2"], csf: ["ID.AM-07"], soc2: ["C1.1"], iso: ["A.5.12", "A.5.13"], cis: ["3.7"] } },
  { id: "DAT-02", domain: "Data", title: "Encryption at rest and in transit", description: "Customer data is encrypted at rest with managed keys and in transit with TLS 1.2+.", owner: "u3", frequency: "Continuous", status: "Implemented", implementation: "RDS and S3 encrypted with KMS; TLS 1.2+ enforced at the load balancer; checked continuously by AWS Config rules.", tests: [t(-15, "Pass", "u7"), t(-105, "Pass", "u7")], map: { n53: ["SC-8", "SC-28"], csf: ["PR.DS-01", "PR.DS-02"], soc2: ["CC6.1", "CC6.7"], iso: ["A.8.24"], cis: ["3.10", "3.11"] } },
  { id: "DAT-03", domain: "Data", title: "Backups and restore testing", description: "Critical data is backed up, immutable copies exist and restores are tested quarterly.", owner: "u3", frequency: "Quarterly", status: "Partially implemented", implementation: "Daily automated snapshots. No restore test on record this year.", tests: [t(-200, "Fail", "u3", "Restore exceeded 8h target")], map: { n53: ["CP-9", "CP-10"], csf: ["PR.DS-11", "RC.RP-03"], soc2: ["A1.2", "A1.3"], iso: ["A.8.13"], cis: ["11.2", "11.5"] } },
  { id: "VUL-01", domain: "Operations", title: "Vulnerability scanning and patching", description: "Systems are scanned at least weekly and critical vulnerabilities are fixed within 14 days.", owner: "u3", frequency: "Weekly", status: "Partially implemented", implementation: "Inspector scans containers weekly. Patch SLA not tracked; 11 criticals older than 30 days.", tests: [t(-12, "Fail", "u7", "11 critical CVEs past SLA")], map: { n53: ["RA-5", "SI-2"], csf: ["ID.RA-01", "PR.PS-02"], soc2: ["CC7.1"], iso: ["A.8.8"], cis: ["7.1", "7.3", "7.4"] } },
  { id: "LOG-01", domain: "Operations", title: "Centralized logging and alerting", description: "Security logs are centralized, retained 12 months and monitored with alerting.", owner: "u7", frequency: "Continuous", status: "Implemented", implementation: "CloudTrail, Okta and endpoint logs ship to the SIEM; 400-day retention; on-call alerting via PagerDuty.", tests: [t(-25, "Pass", "u4")], map: { n53: ["AU-2", "AU-6", "AU-11"], csf: ["DE.CM-01", "DE.CM-09"], soc2: ["CC7.2"], iso: ["A.8.15", "A.8.16"], cis: ["8.2", "8.9", "8.11"] } },
  { id: "END-01", domain: "Operations", title: "Endpoint protection (EDR)", description: "All endpoints run EDR with centralized policy and alerting.", owner: "u2", frequency: "Continuous", status: "Implemented", implementation: "EDR deployed to 100% of managed laptops via Intune; alerts go to the SIEM.", tests: [t(-30, "Pass", "u7")], map: { n53: ["SI-3", "SI-4"], csf: ["DE.CM-09"], soc2: ["CC6.8"], iso: ["A.8.7"], cis: ["10.1"] } },
  { id: "CHG-01", domain: "Operations", title: "Change management", description: "Production changes are peer-reviewed, tested and traceable to a ticket.", owner: "u5", frequency: "Continuous", status: "Implemented", implementation: "GitHub branch protection requires one approval and passing CI; deploys only via pipeline.", tests: [t(-45, "Exception", "u4", "2 emergency hotfixes bypassed review")], map: { n53: ["CM-3"], csf: ["PR.PS-01"], soc2: ["CC8.1"], iso: ["A.8.32"], cis: ["16.1"] } },
  { id: "SDL-01", domain: "Operations", title: "Secure development", description: "Code is scanned for vulnerabilities and secrets before merge.", owner: "u5", frequency: "Continuous", status: "Partially implemented", implementation: "Dependabot enabled. No SAST or secret scanning in CI.", tests: [], map: { n53: ["SA-11", "SA-15"], csf: ["PR.PS-06"], soc2: ["CC8.1"], iso: ["A.8.25", "A.8.28"], cis: ["16.12"] } },
  { id: "IR-01", domain: "Response", title: "Incident response plan", description: "An incident response plan exists, is tested by tabletop annually and defines notification duties.", owner: "u1", frequency: "Annual", status: "Partially implemented", implementation: "Plan drafted last year. No tabletop exercise held.", tests: [], map: { n53: ["IR-4", "IR-8"], csf: ["RS.MA-01", "RS.CO-02"], soc2: ["CC7.3", "CC7.4"], iso: ["A.5.24", "A.5.26"], cis: ["17.1", "17.4"] } },
  { id: "BCP-01", domain: "Response", title: "Business continuity and DR", description: "BC/DR plans define RTO/RPO for critical services and are tested annually.", owner: "u1", frequency: "Annual", status: "Not implemented", implementation: "", tests: [], map: { n53: ["CP-2", "CP-4"], csf: ["RC.RP-01"], soc2: ["A1.2", "A1.3"], iso: ["A.5.29", "A.5.30"], cis: [] } },
  { id: "TPR-01", domain: "Third parties", title: "Vendor risk management", description: "Vendors are tiered by risk and assessed before onboarding and annually.", owner: "u4", frequency: "Annual", status: "Partially implemented", implementation: "Questionnaires sent to new vendors; no annual reassessment.", tests: [t(-90, "Exception", "u4", "No annual reassessment")], map: { n53: ["SA-9", "SR-6"], csf: ["GV.SC-04", "GV.SC-07"], soc2: ["CC9.2"], iso: ["A.5.19", "A.5.21"], cis: ["15.1", "15.4"] } },
  { id: "NET-01", domain: "Network", title: "Network security and restricted management access", description: "Inbound access is limited to required services, administrative ports (RDP/SSH) are never exposed to the internet, and networks are segmented.", owner: "u3", frequency: "Continuous", status: "Partially implemented", implementation: "Cloud security groups reviewed ad hoc; no automated check yet.", tests: [], map: { n53: ["SC-7", "AC-17"], csf: ["PR.IR-01"], soc2: ["CC6.6"], iso: ["A.8.20", "A.8.22"], cis: ["12.2", "13.4"] } },
  { id: "HR-01", domain: "People", title: "Security awareness training", description: "Staff complete security training at hire and annually, plus phishing simulations.", owner: "u6", frequency: "Annual", status: "Implemented", implementation: "Annual training 97% complete; monthly phishing simulations with 3.1% click rate.", tests: [t(-10, "Pass", "u4")], map: { n53: ["AT-2"], csf: ["PR.AT-01"], soc2: ["CC2.2"], iso: ["A.6.3"], cis: ["14.1"] } },
  { id: "HR-02", domain: "People", title: "Background checks and offboarding", description: "Background checks before hire; access removed within 24 hours of termination.", owner: "u6", frequency: "Continuous", status: "Implemented", implementation: "Pre-hire screening; HRIS termination triggers Okta deprovisioning automatically.", tests: [t(-55, "Pass", "u4")], map: { n53: ["PS-3", "PS-4"], csf: ["GV.RR-04"], soc2: ["CC1.4", "CC6.2"], iso: ["A.6.1", "A.6.5"], cis: ["5.3"] } },
];

export const EVIDENCE = [
  { id: "E-001", name: "Policy approval minutes", type: "Report", source: "Manual", automated: false, owner: "u1", collected: d(-70), expires: d(295), controls: ["GOV-01"] },
  { id: "E-002", name: "HRIS policy acknowledgment report", type: "Report", source: "HRIS", automated: true, owner: "u6", collected: d(-3), expires: d(87), controls: ["GOV-01", "HR-01"] },
  { id: "E-003", name: "ISMS RACI matrix", type: "Policy", source: "Manual", automated: false, owner: "u1", collected: d(-120), expires: d(245), controls: ["GOV-02"] },
  { id: "E-004", name: "Risk register export", type: "Report", source: "Manual", automated: false, owner: "u4", collected: d(-420), expires: d(-55), controls: ["GOV-03"] },
  { id: "E-005", name: "Okta MFA policy export", type: "Configuration export", source: "Okta", automated: true, owner: "u2", collected: d(-1), expires: d(89), controls: ["IAM-01"] },
  { id: "E-006", name: "Okta app integration list", type: "Configuration export", source: "Okta", automated: true, owner: "u2", collected: d(-1), expires: d(89), controls: ["IAM-01", "AST-01"] },
  { id: "E-007", name: "AWS quarterly access review", type: "Ticket", source: "Jira", automated: false, owner: "u2", collected: d(-35), expires: d(55), controls: ["IAM-02"] },
  { id: "E-008", name: "Intune device inventory", type: "Configuration export", source: "Intune", automated: true, owner: "u2", collected: d(-2), expires: d(28), controls: ["AST-01", "END-01"] },
  { id: "E-009", name: "AWS Config conformance pack report", type: "Report", source: "AWS", automated: true, owner: "u3", collected: d(-1), expires: d(29), controls: ["DAT-02"] },
  { id: "E-010", name: "TLS configuration scan", type: "Report", source: "Manual", automated: false, owner: "u7", collected: d(-80), expires: d(10), controls: ["DAT-02"] },
  { id: "E-011", name: "Backup job dashboard", type: "Screenshot", source: "AWS", automated: false, owner: "u3", collected: d(-130), expires: d(-40), controls: ["DAT-03"] },
  { id: "E-012", name: "Inspector findings export", type: "Report", source: "AWS", automated: true, owner: "u3", collected: d(-2), expires: d(5), controls: ["VUL-01"] },
  { id: "E-013", name: "SIEM log source inventory", type: "Configuration export", source: "SIEM", automated: true, owner: "u7", collected: d(-4), expires: d(86), controls: ["LOG-01"] },
  { id: "E-014", name: "EDR coverage report", type: "Report", source: "EDR", automated: true, owner: "u2", collected: d(-6), expires: d(24), controls: ["END-01"] },
  { id: "E-015", name: "GitHub branch protection settings", type: "Configuration export", source: "GitHub", automated: true, owner: "u5", collected: d(-1), expires: d(89), controls: ["CHG-01", "SDL-01"] },
  { id: "E-016", name: "Incident response plan v0.9", type: "Policy", source: "Manual", automated: false, owner: "u1", collected: d(-300), expires: d(65), controls: ["IR-01"] },
  { id: "E-017", name: "Vendor inventory", type: "Report", source: "Manual", automated: false, owner: "u4", collected: d(-95), expires: d(-5), controls: ["TPR-01"] },
  { id: "E-018", name: "Security training completion report", type: "Training record", source: "LMS", automated: true, owner: "u6", collected: d(-5), expires: d(85), controls: ["HR-01"] },
  { id: "E-019", name: "Okta deprovisioning lifecycle rule", type: "Configuration export", source: "Okta", automated: true, owner: "u6", collected: d(-1), expires: d(89), controls: ["HR-02"] },
];

export const RISKS = [
  { id: "R-001", title: "Ransomware encrypts production and backups", description: "Attacker gains admin access to AWS and deletes or encrypts snapshots, causing a multi-day outage.", owner: "u3", likelihood: 3, impact: 5, residual: 12, treatment: "Mitigate", status: "Open", controls: ["DAT-03", "IAM-03", "END-01"] },
  { id: "R-002", title: "Stale access in Salesforce and warehouse", description: "Former role holders keep access to customer data because reviews skip these systems.", owner: "u2", likelihood: 4, impact: 3, residual: 8, treatment: "Mitigate", status: "Open", controls: ["IAM-02"] },
  { id: "R-003", title: "Unpatched critical vulnerabilities", description: "Eleven critical CVEs older than 30 days on internet-facing containers.", owner: "u3", likelihood: 4, impact: 4, residual: 12, treatment: "Mitigate", status: "Open", controls: ["VUL-01"] },
  { id: "R-004", title: "Analytics vendor breach exposes customer PII", description: "A sub-processor with read access to customer datasets suffers a breach.", owner: "u4", likelihood: 2, impact: 4, residual: 6, treatment: "Transfer", status: "Open", controls: ["TPR-01"] },
  { id: "R-005", title: "SOC 2 exception on change management", description: "Emergency hotfixes bypassed review twice last quarter.", owner: "u5", likelihood: 2, impact: 2, residual: 4, treatment: "Accept", status: "Accepted", controls: ["CHG-01"] },
  { id: "R-006", title: "No tested disaster recovery", description: "A region outage would exceed customer SLAs because RTO/RPO are undefined and untested.", owner: "u1", likelihood: 2, impact: 5, residual: 10, treatment: "Mitigate", status: "Open", controls: ["BCP-01", "DAT-03"] },
  { id: "R-007", title: "Leaked secrets in source code", description: "API keys committed to repositories go undetected without secret scanning.", owner: "u5", likelihood: 3, impact: 4, residual: 9, treatment: "Mitigate", status: "Open", controls: ["SDL-01"] },
];

export const AUDITS = [
  {
    id: "A-01", name: "SOC 2 Type II", framework: "soc2", auditor: "Independent CPA firm (sample)",
    periodStart: d(-150), periodEnd: d(30), fieldworkStart: d(45), reportDue: d(90),
    phases: ["Scoping", "Readiness", "Observation period", "Fieldwork", "Report"], phase: 2,
    requests: [
      { id: "PBC-01", title: "Population of new hires and terminations", description: "Provide the list of all hires and terminations during the period, with dates and access removal timestamps.", controls: ["HR-02"], status: "Accepted", due: d(-10), assignee: "u6", response: "Attached HRIS export and Okta deprovisioning log." },
      { id: "PBC-02", title: "Quarterly user access reviews", description: "Provide evidence of user access reviews for all in-scope systems for each quarter in the period.", controls: ["IAM-02"], status: "Needs info", due: d(4), assignee: "u2", response: "" },
      { id: "PBC-03", title: "MFA enforcement configuration", description: "Provide configuration showing MFA is enforced for all workforce users of in-scope systems.", controls: ["IAM-01"], status: "Submitted", due: d(6), assignee: "u2", response: "Okta global session policy requires FIDO2 for all users. Export attached." },
      { id: "PBC-04", title: "Change tickets sample", description: "For the sample of 25 production changes provided, show peer review, testing and approval.", controls: ["CHG-01"], status: "Open", due: d(12), assignee: "u5", response: "" },
      { id: "PBC-05", title: "Vulnerability remediation evidence", description: "Provide scan results and remediation evidence demonstrating critical vulnerabilities are fixed within SLA.", controls: ["VUL-01"], status: "Open", due: d(14), assignee: "u3", response: "" },
      { id: "PBC-06", title: "Backup restore test results", description: "Provide evidence of backup restore testing performed during the period.", controls: ["DAT-03"], status: "Open", due: d(18), assignee: "u3", response: "" },
      { id: "PBC-07", title: "Incident response tabletop", description: "Provide the incident response plan and evidence of an annual test.", controls: ["IR-01"], status: "Open", due: d(21), assignee: "u1", response: "" },
      { id: "PBC-08", title: "Vendor risk assessments", description: "Provide risk assessments for critical vendors, including review of their SOC reports.", controls: ["TPR-01"], status: "Open", due: d(25), assignee: "u4", response: "" },
    ],
  },
];

export const TASKS = [
  { id: "T-001", title: "Run access review for Salesforce and data warehouse", controls: ["IAM-02"], assignee: "u2", due: d(5), priority: "High", status: "In progress", source: "Manual" },
  { id: "T-002", title: "Patch 11 critical CVEs on public containers", controls: ["VUL-01"], assignee: "u3", due: d(-2), priority: "High", status: "In progress", source: "Manual" },
  { id: "T-003", title: "Schedule incident response tabletop", controls: ["IR-01"], assignee: "u1", due: d(20), priority: "Medium", status: "To do", source: "Manual" },
  { id: "T-004", title: "Enable secret scanning in CI", controls: ["SDL-01"], assignee: "u5", due: d(9), priority: "Medium", status: "To do", source: "Manual" },
  { id: "T-005", title: "Refresh vendor inventory", controls: ["TPR-01"], assignee: "u4", due: d(-6), priority: "Low", status: "To do", source: "Manual" },
  { id: "T-006", title: "Apply sensitivity labels in Microsoft 365", controls: ["DAT-01"], assignee: "u4", due: d(30), priority: "Low", status: "To do", source: "Manual" },
  { id: "T-007", title: "Roll out FIDO2 keys to contractors", controls: ["IAM-01"], assignee: "u2", due: d(-14), priority: "Medium", status: "Done", source: "Manual" },
];

// Policy -> framework requirement mappings (see catalog.js). coverage: Full | Partial.
const m = (framework, requirement_id, coverage = "Full") => ({ framework, requirement_id, coverage });

export const POLICIES = [
  { id: "POL-01", title: "Information Security Policy", owner: "u1", status: "Approved", lastReview: d(-260), next: d(105), acknowledged: 116, total: 120,
    summary: "Establishes the information security program, management commitment, roles and responsibilities, risk management approach, annual policy review and disciplinary consequences for violations.",
    mappings: [m("csf", "GV.PO-01"), m("csf", "GV.PO-02"), m("csf", "GV.RR-02"), m("csf", "GV.RM-01", "Partial"), m("n53", "PL-1"), m("n53", "PM-1"), m("iso", "A.5.1"), m("iso", "A.5.2"), m("soc2", "CC1.1"), m("soc2", "CC5.3"), m("soc2", "CC3.1", "Partial")] },
  { id: "POL-02", title: "Access Control Policy", owner: "u2", status: "Approved", lastReview: d(-380), next: d(-15), acknowledged: 109, total: 120,
    summary: "Requires unique accounts, SSO with MFA, least privilege, role-based access, quarterly access reviews, removal of access within 24 hours of termination and separate privileged accounts.",
    mappings: [m("csf", "PR.AA-01"), m("csf", "PR.AA-05"), m("n53", "AC-1"), m("n53", "IA-1"), m("iso", "A.5.15"), m("iso", "A.5.18"), m("iso", "A.8.2", "Partial"), m("soc2", "CC6.1"), m("soc2", "CC6.2"), m("soc2", "CC6.3"), m("cis", "6.1"), m("cis", "6.2")] },
  { id: "POL-03", title: "Incident Response Policy", owner: "u1", status: "Draft", lastReview: "", next: "", acknowledged: 0, total: 120,
    summary: "Defines incident severity levels, the response team, escalation and communication steps. Draft does not yet cover customer and regulatory notification timelines or annual testing.",
    mappings: [m("csf", "RS.MA-01"), m("csf", "RS.CO-02", "Partial"), m("n53", "IR-1"), m("iso", "A.5.24"), m("iso", "A.5.26", "Partial"), m("soc2", "CC7.3"), m("soc2", "CC7.4", "Partial"), m("cis", "17.4", "Partial")] },
  { id: "POL-04", title: "Acceptable Use Policy", owner: "u6", status: "Approved", lastReview: d(-200), next: d(165), acknowledged: 120, total: 120,
    summary: "Sets rules for acceptable use of company devices, email, internet, cloud services and generative AI tools, and requires annual acknowledgment and security awareness training.",
    mappings: [m("iso", "A.5.10"), m("iso", "A.6.3", "Partial"), m("soc2", "CC2.2", "Partial"), m("n53", "PL-4"), m("n53", "AT-1", "Partial"), m("csf", "PR.AT-01", "Partial"), m("cis", "14.1", "Partial")] },
  { id: "POL-05", title: "Vendor Management Policy", owner: "u4", status: "Approved", lastReview: d(-400), next: d(-35), acknowledged: 98, total: 120,
    summary: "Requires vendors to be risk-tiered and assessed before onboarding, with security terms in contracts. Annual reassessment and cloud-service-specific requirements are not yet defined.",
    mappings: [m("csf", "GV.SC-04"), m("csf", "GV.SC-07", "Partial"), m("n53", "SR-1"), m("n53", "SA-9", "Partial"), m("iso", "A.5.19"), m("iso", "A.5.20"), m("soc2", "CC9.2"), m("cis", "15.2")] },
  { id: "POL-06", title: "Data Classification Policy", owner: "u4", status: "In review", lastReview: "", next: "", acknowledged: 0, total: 120,
    summary: "Defines Public, Internal, Confidential and Restricted classifications with labeling and handling rules for each level, including encryption and sharing restrictions.",
    mappings: [m("csf", "ID.AM-07"), m("n53", "RA-2"), m("n53", "MP-1", "Partial"), m("iso", "A.5.12"), m("iso", "A.5.13"), m("soc2", "C1.1"), m("cis", "3.1", "Partial")] },
];

export const VENDORS = [
  {
    id: "V-01", name: "CloudMetrics (sample)", service: "Product analytics sub-processor", dataAccess: "Customer PII (names, emails) and usage events", tier: "Unreviewed", nextReview: d(-10),
    answers: [
      { question: "Do you hold a current SOC 2 Type II or ISO 27001 certification?", answer: "SOC 2 Type I completed, Type II planned." },
      { question: "Is customer data encrypted at rest and in transit?", answer: "Yes, AES-256." },
      { question: "Do you enforce MFA for all employees accessing production?", answer: "For most engineers." },
      { question: "What is your breach notification timeframe?", answer: "We notify as required by law." },
      { question: "Do you use sub-processors, and how are they assessed?", answer: "Yes, AWS and a support desk vendor." },
    ],
  },
  {
    id: "V-02", name: "PayrollPro (sample)", service: "Payroll and HR", dataAccess: "Employee PII and bank details", tier: "Low", nextReview: d(200),
    answers: [
      { question: "Do you hold a current SOC 2 Type II or ISO 27001 certification?", answer: "Yes, SOC 2 Type II, report dated this spring, available under NDA." },
      { question: "Is customer data encrypted at rest and in transit?", answer: "Yes, AES-256 with KMS-managed keys rotated annually; TLS 1.2+ in transit." },
      { question: "Do you enforce MFA for all employees accessing production?", answer: "Yes, hardware-key MFA enforced through our IdP for all staff." },
      { question: "What is your breach notification timeframe?", answer: "Within 48 hours of confirmation, contractually committed." },
    ],
  },
  {
    id: "V-03", name: "DeskHelp (sample)", service: "Customer support ticketing", dataAccess: "Customer contact details and ticket contents", tier: "Moderate", nextReview: d(60),
    answers: [
      { question: "Do you hold a current SOC 2 Type II or ISO 27001 certification?", answer: "ISO 27001 certified." },
      { question: "Do you enforce MFA for all employees accessing production?", answer: "Yes." },
      { question: "What is your breach notification timeframe?", answer: "72 hours." },
    ],
  },
  {
    id: "V-04", name: "SignFast (sample)", service: "E-signature", dataAccess: "Customer contracts", tier: "Low", nextReview: d(140),
    answers: [{ question: "Do you hold a current SOC 2 Type II or ISO 27001 certification?", answer: "SOC 2 Type II and ISO 27001, both current." }],
  },
];

// Monthly readiness history (oldest first); the current month is computed live.
export const HISTORY = [
  { month: -6, score: 38 }, { month: -5, score: 44 }, { month: -4, score: 49 },
  { month: -3, score: 53 }, { month: -2, score: 56 }, { month: -1, score: 59 },
];

export const ACTIVITY = [
  { at: Date.now() - 2 * 3600e3, who: "u2", text: "submitted PBC-03 MFA enforcement configuration" },
  { at: Date.now() - 5 * 3600e3, who: "u7", text: "recorded a passing test on DAT-02" },
  { at: Date.now() - 26 * 3600e3, who: "u4", text: "flagged evidence E-017 Vendor inventory as expired" },
  { at: Date.now() - 50 * 3600e3, who: "u3", text: "started task T-002 Patch 11 critical CVEs" },
];

// Cloud application review requests (user-submitted intake + AI risk review).
export const CLOUD_REVIEWS = [
  {
    id: "CR-001", status: "Approved", submitted: d(-21), decidedBy: "u4", requester: "Dana Whitfield (sample)", department: "Marketing",
    app: { name: "BrightBoard (sample)", vendor: "BrightBoard Inc.", url: "https://brightboard.example", category: "SaaS collaboration", purpose: "Whiteboarding for campaign planning with agencies.", users: "25", goLive: d(-5) },
    data: { types: ["Internal"], volume: "Low", hosting: "US (AWS)", aiTraining: "No", retention: "Deleted 30 days after termination" },
    identity: { sso: "SAML via Entra ID", mfa: "Enforced by IdP", scim: "Yes", adminAccess: "2 marketing admins" },
    integrations: { description: "None", oauthScopes: "" },
    vendor: { certifications: ["SOC 2 Type II", "ISO 27001"], dpa: "Signed", subprocessors: "AWS", breachHistory: "None disclosed", notes: "" },
    review: { mode: "offline", at: Date.now() - 20 * 86400000, result: { overall_rating: "Low", risk_score: 18, decision: "Approve", summary: "Low-sensitivity collaboration tool with SSO, SCIM and current SOC 2 Type II and ISO 27001 assurance.",
      domains: [{ domain: "Data sensitivity", rating: "Low", finding: "Internal planning content only." }, { domain: "Vendor assurance", rating: "Low", finding: "SOC 2 Type II and ISO 27001 current." }, { domain: "Identity & access", rating: "Low", finding: "SAML SSO through Entra ID with SCIM provisioning." }],
      conditions: [], vendor_questions: [], related_controls: ["TPR-01", "IAM-01"], framework_references: ["ISO 27001 A.5.23", "SOC 2 CC9.2"], review_frequency: "Biennial" } },
  },
  {
    id: "CR-002", status: "Submitted", submitted: d(-1), decidedBy: "", requester: "Raj Patel (sample)", department: "Customer Success",
    app: { name: "TranscribeAI (sample)", vendor: "TranscribeAI Labs", url: "https://transcribeai.example", category: "AI tool", purpose: "Record and summarize customer calls, push notes into Salesforce.", users: "40", goLive: d(14) },
    data: { types: ["Customer PII", "Confidential"], volume: "High", hosting: "Unknown", aiTraining: "Unknown", retention: "" },
    identity: { sso: "None (email + password)", mfa: "Optional", scim: "No", adminAccess: "Team lead" },
    integrations: { description: "Salesforce and Microsoft 365 calendar", oauthScopes: "Calendars.ReadWrite, Salesforce full access" },
    vendor: { certifications: ["None / unknown"], dpa: "Not yet", subprocessors: "Unknown", breachHistory: "Unknown", notes: "Startup, free trial in use by 3 reps already." },
    review: null,
  },
];

// Sample connector results for the browser demo's Baseline page (fictional resources).
const ran = new Date(Date.now() - 5 * 3600e3).toISOString();
const r = (connector, check_id, status, summary, findings = []) => ({ connector, check_id, status, summary, findings, run_at: ran, previous_status: status === "fail" ? "pass" : status });
export const DEMO_AUTOMATION = {
  connections: [{ connector: "azure" }, { connector: "microsoft365" }, { connector: "intune" }, { connector: "email" }],
  runs: [],
  results: [
    r("azure", "storage-secure", "fail", "3 of 4 storage accounts compliant.", [{ resource: "nwanalyticsexports", detail: "anonymous blob access allowed" }]),
    r("azure", "nsg-mgmt-ports", "fail", "2 inbound rule(s) expose management ports to the internet.", [{ resource: "nsg-jumpbox / allow-rdp", detail: "from * to port 3389" }, { resource: "nsg-build / ssh-any", detail: "from Internet to port 22" }]),
    r("azure", "keyvault-protection", "pass", "2 of 2 vaults protected."),
    r("azure", "sql-tls", "pass", "1 of 1 SQL servers compliant."),
    r("azure", "defender-plans", "fail", "3 of 4 key Defender plans enabled.", [{ resource: "Northwind Production", detail: "SqlServers plan is Free" }]),
    r("azure", "secure-score", "pass", "Northwind Production: 74%"),
    r("azure", "activity-log-export", "pass", "All subscriptions export activity logs."),
    r("microsoft365", "mfa-registered", "fail", "117 of 120 users registered for MFA.", [{ resource: "svc-scanner@northwind.example", detail: "no MFA method registered" }, { resource: "j.doe@northwind.example", detail: "no MFA method registered" }, { resource: "temp.contractor@northwind.example", detail: "no MFA method registered" }]),
    r("microsoft365", "ca-requires-mfa", "pass", "Conditional Access policy 'Require MFA - all users' enabled."),
    r("microsoft365", "inactive-accounts", "fail", "4 enabled accounts inactive for 90+ days.", [{ resource: "old.intern@northwind.example", detail: "last sign-in 214 days ago" }, { resource: "a.former@northwind.example", detail: "last sign-in 131 days ago" }]),
    r("microsoft365", "admin-roles", "pass", "3 Global Administrators, all with phishing-resistant MFA."),
    r("microsoft365", "legacy-auth-blocked", "pass", "Legacy authentication blocked by Conditional Access."),
    r("microsoft365", "guest-access", "pass", "Guest access restricted to own directory objects."),
    r("microsoft365", "app-consent", "pass", "User consent limited to low-risk permissions from verified publishers."),
    r("microsoft365", "sspr-registered", "pass", "111 of 120 users registered for self-service password reset."),
    r("microsoft365", "admin-phish-resistant", "fail", "No enabled policy requires phishing-resistant MFA for administrators.", [{ resource: "Conditional Access", detail: "admins can sign in with phishable MFA (SMS, push, codes)" }]),
    r("microsoft365", "ca-device-compliance", "pass", "'Require compliant device - M365' requires a compliant or managed device."),
    r("microsoft365", "ca-risk-policies", "fail", "No risk-based Conditional Access policies (needs Entra ID P2).", [{ resource: "Identity Protection", detail: "risky sign-ins aren't challenged automatically" }]),
    r("microsoft365", "stale-guests", "fail", "6 of 41 guests inactive for 90+ days.", [{ resource: "jsmith_agency.example#EXT#", detail: "last sign-in 2026-03-02" }, { resource: "contractor_vendor.example#EXT#", detail: "never signed in" }]),
    r("microsoft365", "user-creation-rights", "fail", "1 default user rights are broader than needed.", [{ resource: "User settings", detail: "any user can register applications" }]),
    r("microsoft365", "cloud-only-admins", "pass", "All 5 admin accounts are cloud-only."),
    r("microsoft365", "tenant-wide-consents", "fail", "1 apps have organization-wide access to sensitive data.", [{ resource: "Legacy Mail Archiver (sample)", detail: "Mail.Read, Files.Read.All" }]),
    r("microsoft365", "password-expiry", "pass", "Passwords don't expire on a schedule."),
    r("microsoft365", "sharepoint-sharing", "fail", "External sharing: externalUserAndGuestSharing.", [{ resource: "External sharing", detail: "anonymous 'Anyone' links are allowed" }]),
    r("email", "spf", "pass", "2 of 2 domains have a valid SPF record."),
    r("email", "dmarc", "fail", "0 of 2 domains enforce DMARC.", [{ resource: "northwind.example", detail: "policy p=none only monitors; spoofed mail is still delivered" }, { resource: "northwindanalytics.example", detail: "no DMARC record: anyone can spoof this domain" }]),
    r("email", "dkim", "pass", "2 of 2 domains have DKIM selectors published."),
    r("email", "mta-sts", "fail", "0 of 2 domains publish MTA-STS.", [{ resource: "northwind.example", detail: "no MTA-STS record" }]),
    r("intune", "jailbroken-devices", "pass", "None of 22 mobile devices are jailbroken or rooted."),
    r("intune", "secure-score-actions", "fail", "6 high-impact improvement actions open (top 6 listed).", [{ resource: "Turn on Microsoft Defender for Office 365 Safe Links", detail: "+9 points · low effort" }, { resource: "Ensure all users can complete multifactor authentication", detail: "+9 points · moderate effort" }]),
    r("azure", "appservice-https", "pass", "3 of 3 web apps are HTTPS-only."),
    r("azure", "keyvault-network", "fail", "1 of 2 vaults restrict network access.", [{ resource: "kv-nw-legacy", detail: "reachable from all networks" }]),
    r("azure", "vm-public-ip", "fail", "1 network interfaces have public IPs.", [{ resource: "vm-jumpbox", detail: "public IP on vm-jumpbox-nic" }]),
    r("intune", "device-compliance", "fail", "112 of 118 devices compliant.", [{ resource: "NW-LT-0447", detail: "noncompliant · Windows · j.doe@northwind.example" }, { resource: "NW-MBP-0102", detail: "noncompliant · macOS · e.ruiz@northwind.example" }]),
    r("intune", "disk-encryption", "pass", "96 of 96 company computers encrypted."),
    r("intune", "os-supported", "fail", "5 of 118 devices on unsupported or outdated systems.", [{ resource: "NW-LT-0311", detail: "Windows 10 (end of support) · m.lee@northwind.example" }]),
    r("intune", "stale-devices", "fail", "3 devices haven't synced in 30+ days.", [{ resource: "NW-LT-0120", detail: "last sync 2026-08-14" }]),
    r("intune", "compliance-policies", "pass", "4 compliance policies; platforms in use: windows, macos, ios."),
    r("intune", "secure-score", "pass", "Secure Score 68% (412 of 606)."),
    r("intune", "open-high-alerts", "pass", "No unresolved high-severity alerts."),
  ],
};

// Trust Center for the fictional company. Everything here is sample data.
export const TRUST = {
  enabled: true, slug: "northwind-demo",
  headline: "Security at Northwind Analytics (sample)",
  intro: "Northwind protects customer data with controls aligned to SOC 2 and ISO 27001, monitored continuously across our cloud and Microsoft 365. Browse our program below and request audit reports under NDA.",
  contact: "security@northwind.example",
  showReadiness: false, showControls: true, showPolicies: true, showSubprocessors: true, showMonitoring: true,
  frameworks: { soc2: "In progress", iso: "Aligned", csf: "Aligned", cis: "Hidden", n53: "Hidden" },
  hiddenPolicies: [],
  documents: [
    { id: "D-1", title: "SOC 2 Type II report", description: "Independent auditor's report. Fieldwork in progress; the Type I report is available now.", access: "request", url: "" },
    { id: "D-2", title: "Penetration test summary (2026)", description: "Executive summary from our annual third-party test, with remediation status.", access: "request", url: "" },
    { id: "D-3", title: "Certificate of cyber insurance", description: "Current certificate of insurance.", access: "request", url: "" },
    { id: "D-4", title: "Security overview whitepaper", description: "How we build, host and protect the platform.", access: "link", url: "https://northwind.example/security-overview.pdf" },
  ],
  subprocessors: [
    { name: "Microsoft Azure", purpose: "Cloud hosting and storage", location: "United States" },
    { name: "Microsoft 365", purpose: "Email, files and collaboration", location: "United States" },
    { name: "CloudMetrics (sample)", purpose: "Product analytics", location: "European Union" },
    { name: "PayStream (sample)", purpose: "Payment processing", location: "United States" },
  ],
  published: null, publishedAt: null,
};
export const TRUST_REQUESTS = [
  { id: "TR-1", document_title: "SOC 2 Type II report", name: "Dana Whitfield", email: "dana@contoso-retail.example", company: "Contoso Retail (sample)", reason: "Vendor security review for a renewal.", status: "pending", created_at: new Date(Date.now() - 3 * 3600e3).toISOString() },
  { id: "TR-2", document_title: "Penetration test summary (2026)", name: "Raj Patel", email: "raj.patel@fabrikam.example", company: "Fabrikam Health (sample)", reason: "", status: "approved", created_at: new Date(Date.now() - 2 * 86400e3).toISOString(), decided_by: "Sam Okafor" },
];
