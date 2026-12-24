/** Read-only AWS connector checks. */
import { Ka, Q, VE, bf, cS } from "./aws-sigv4.js";
import { s } from "../runtime/shared.js";

var f2 = s(
  (e) =>
    e
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, "&"),
  "decode",
);
function wf(e) {
  let t = { name: "#root", children: [], text: "" },
    n = [t],
    i = /<(\/?)([A-Za-z_][\w.:-]*)[^>]*?(\/?)>|([^<]+)/g;
  for (let r of e.replace(/<\?[^>]*\?>|<!--[\s\S]*?-->/g, "").matchAll(i)) {
    let [, o, a, c, u] = r,
      l = n[n.length - 1];
    if (u !== void 0) {
      u.trim() && (l.text += f2(u));
      continue;
    }
    if (o) {
      n.length > 1 && n.pop();
      continue;
    }
    let d = { name: a.replace(/^.*:/, ""), children: [], text: "" };
    (l.children.push(d), c || n.push(d));
  }
  return t;
}
s(wf, "parseXml");
function Tu(e, t) {
  let n = [],
    i = s((r) => {
      for (let o of r.children) (o.name === t && n.push(o), i(o));
    }, "walk");
  return (i(e), n);
}
s(Tu, "all");
var $e = s((e, t) => Tu(e, t)[0]?.text ?? "", "text"),
  kf = s((e, t) => e.children.find((n) => n.name === t), "child");
var h2 = /^arn:aws:iam::\d{12}:role\/[\w+=,.@\/-]{1,512}$/,
  g2 = /^[a-z]{2}(-gov)?-[a-z]+-\d$/,
  _2 = 6,
  GE = "us-east-1,us-east-2,us-west-2",
  y2 = [
    "iam:GetAccountSummary",
    "iam:GetAccountPasswordPolicy",
    "iam:GenerateCredentialReport",
    "iam:GetCredentialReport",
    "cloudtrail:DescribeTrails",
    "cloudtrail:GetTrailStatus",
    "s3:GetAccountPublicAccessBlock",
    "ec2:DescribeSecurityGroups",
    "ec2:GetEbsEncryptionByDefault",
    "guardduty:ListDetectors",
    "guardduty:GetDetector",
    "securityhub:GetFindings",
  ];
async function v2(e, t, n) {
  if (!cS(e))
    throw new Error(
      "The AWS connector isn't configured on this deployment (missing signing key)",
    );
  let i = (t.roleArn ?? "").trim();
  if (!h2.test(i))
    throw new Error(
      "Role ARN must look like arn:aws:iam::123456789012:role/PolicrestReadOnly",
    );
  let r = [...new Set((t.regions || GE).split(/[\s,]+/).filter(Boolean))].slice(
    0,
    _2,
  );
  if (!r.every((k) => g2.test(k)))
    throw new Error("Regions must be AWS region codes such as us-east-1");
  let o = r[0],
    a = await VE(e, `workspace:${n.workspaceId}`),
    c = await fetch(
      `https://sts.amazonaws.com/?${new URLSearchParams({ Action: "AssumeRoleWithWebIdentity", Version: "2011-06-15", RoleArn: i, RoleSessionName: "policrest", DurationSeconds: "900", WebIdentityToken: a })}`,
    ),
    u = wf(await c.text());
  if (!c.ok)
    throw new Error(
      `AWS refused the role: ${$e(u, "Message") || c.status}. Check the CloudFormation stack and that the role trusts ${Ka(e)}.`,
    );
  let l = {
      accessKeyId: $e(u, "AccessKeyId"),
      secretAccessKey: $e(u, "SecretAccessKey"),
      sessionToken: $e(u, "SessionToken"),
    },
    d = $e(u, "Arn").split(":")[4] ?? "",
    p = s(
      (k, A, $, P = {}) =>
        new bf({ ...l, service: k, region: A, retries: 1 }).fetch($, P),
      "call",
    ),
    f = s(async (k, A, $, P) => {
      let E = await p(k, A, `https://${$}/`, {
          method: "POST",
          headers: {
            "content-type": "application/x-www-form-urlencoded; charset=utf-8",
          },
          body: new URLSearchParams(P).toString(),
        }),
        z = wf(await E.text());
      if (!E.ok)
        throw Object.assign(
          new Error(`${P.Action}: ${$e(z, "Message") || E.status}`),
          { code: $e(z, "Code"), status: E.status },
        );
      return z;
    }, "query"),
    h = null,
    _ = s(() => (h ??= w()), "credentialReport"),
    w = s(async () => {
      for (let P = 0; P < 4; P++) {
        let E = await f("iam", "us-east-1", "iam.amazonaws.com", {
          Action: "GenerateCredentialReport",
          Version: "2010-05-08",
        });
        if ($e(E, "State") === "COMPLETE") break;
        await new Promise((z) => setTimeout(z, 1500));
      }
      let k = await f("iam", "us-east-1", "iam.amazonaws.com", {
          Action: "GetCredentialReport",
          Version: "2010-05-08",
        }),
        [A, ...$] = atob($e(k, "Content"))
          .trim()
          .split(
            `
`,
          )
          .map((P) => P.split(","));
      return $.map((P) => Object.fromEntries(A.map((E, z) => [E, P[z] ?? ""])));
    }, "fetchCredentialReport");
  return {
    account: d,
    regions: r,
    home: o,
    call: p,
    query: f,
    credentialReport: _,
  };
}
s(v2, "awsContext");
var b2 = 864e5,
  uS = s(
    (e, t) =>
      !!(
        e &&
        e !== "N/A" &&
        e !== "no_information" &&
        Date.now() - Date.parse(e) > t * b2
      ),
    "olderThan",
  ),
  lS = s(
    async (e, t) =>
      Promise.all(
        e.regions.map(async (n) => ({ region: n, value: await t(n) })),
      ),
    "perRegion",
  ),
  Eu = s(async (e) => await e.json().catch(() => ({})), "json"),
  dS = s((e) => e.credentialReport(), "report"),
  w2 = [
    {
      id: "root-account",
      title: "Root account has MFA and no access keys",
      controls: ["IAM-03", "IAM-01"],
      references: [
        "CIS AWS 1.4, 1.5",
        "NIST 800-53 IA-2(1), AC-6(5)",
        "SOC 2 CC6.1",
      ],
      severity: "Critical",
      team: "Cloud Architect",
      remediation:
        "Enable MFA on the root user (hardware key preferred) and delete any root access keys.",
      async run(e) {
        let t = await e.query("iam", "us-east-1", "iam.amazonaws.com", {
            Action: "GetAccountSummary",
            Version: "2010-05-08",
          }),
          n = Object.fromEntries(
            Tu(t, "entry").map((r) => [$e(r, "key"), Number($e(r, "value"))]),
          ),
          i = [];
        return (
          n.AccountMFAEnabled !== 1 &&
            i.push({
              resource: `root (${e.account})`,
              detail: "MFA not enabled",
            }),
          n.AccountAccessKeysPresent &&
            i.push({
              resource: `root (${e.account})`,
              detail: "root access keys exist",
            }),
          {
            status: i.length ? "fail" : "pass",
            summary: i.length
              ? i.map((r) => r.detail).join("; ")
              : "Root MFA on, no root access keys.",
            findings: i,
            evidence: {
              AccountMFAEnabled: n.AccountMFAEnabled,
              AccountAccessKeysPresent: n.AccountAccessKeysPresent,
            },
          }
        );
      },
    },
    {
      id: "password-policy",
      title: "IAM password policy: 14+ characters and reuse prevention",
      controls: ["IAM-01"],
      references: ["CIS AWS 1.8, 1.9", "NIST 800-53 IA-5(1)"],
      severity: "Medium",
      team: "Identity & M365",
      remediation:
        "Set an account password policy with minimum length 14 and password reuse prevention of 24.",
      async run(e) {
        try {
          let t = await e.query("iam", "us-east-1", "iam.amazonaws.com", {
              Action: "GetAccountPasswordPolicy",
              Version: "2010-05-08",
            }),
            n = Number($e(t, "MinimumPasswordLength")),
            i = Number($e(t, "PasswordReusePrevention") || 0),
            r = [
              n < 14 && `minimum length ${n}`,
              i < 24 && `reuse prevention ${i}`,
            ].filter(Boolean);
          return {
            status: r.length ? "fail" : "pass",
            summary: r.length
              ? r.join("; ")
              : `Length ${n}, reuse prevention ${i}.`,
            findings: r.map((o) => ({
              resource: "Account password policy",
              detail: o,
            })),
            evidence: { len: n, reuse: i },
          };
        } catch (t) {
          if (t.code === "NoSuchEntity")
            return {
              status: "fail",
              summary: "No account password policy set.",
              findings: [
                {
                  resource: "Account password policy",
                  detail: "not configured (AWS defaults apply)",
                },
              ],
            };
          throw t;
        }
      },
    },
    {
      id: "iam-users-mfa",
      title: "IAM users with console access have MFA",
      controls: ["IAM-01"],
      references: ["CIS AWS 1.10", "NIST 800-53 IA-2(1)", "SOC 2 CC6.1"],
      severity: "High",
      team: "Identity & M365",
      remediation:
        "Enforce MFA for every IAM user with a console password, or move them to IAM Identity Center with SSO.",
      async run(e) {
        let t = (await dS(e)).filter(
            (i) => i.user !== "<root_account>" && i.password_enabled === "true",
          ),
          n = t.filter((i) => i.mfa_active !== "true");
        return {
          status: n.length ? "fail" : t.length ? "pass" : "na",
          summary: t.length
            ? `${t.length - n.length} of ${t.length} console users have MFA.`
            : "No IAM users with console passwords.",
          findings: Q(
            n.map((i) => ({
              resource: i.user,
              detail: "console password without MFA",
            })),
          ),
          evidence: { consoleUsers: t.length, withoutMfa: n.length },
        };
      },
    },
    {
      id: "inactive-users",
      title: "No IAM credentials unused for 90+ days",
      controls: ["IAM-02", "HR-02"],
      references: ["CIS AWS 1.12", "NIST 800-53 AC-2(3)"],
      severity: "High",
      team: "Identity & M365",
      remediation:
        "Disable or delete passwords and access keys not used in 90 days.",
      async run(e) {
        let t = (await dS(e)).filter((i) => i.user !== "<root_account>"),
          n = [];
        for (let i of t) {
          i.password_enabled === "true" &&
            uS(
              i.password_last_used !== "no_information"
                ? i.password_last_used
                : i.user_creation_time,
              90,
            ) &&
            n.push({
              resource: i.user,
              detail: "console password unused 90+ days",
            });
          for (let r of ["1", "2"])
            i[`access_key_${r}_active`] === "true" &&
              uS(
                i[`access_key_${r}_last_used_date`] !== "N/A"
                  ? i[`access_key_${r}_last_used_date`]
                  : i[`access_key_${r}_last_rotated`],
                90,
              ) &&
              n.push({
                resource: i.user,
                detail: `access key ${r} unused 90+ days`,
              });
        }
        return {
          status: n.length ? "fail" : t.length ? "pass" : "na",
          summary: n.length
            ? `${n.length} unused credential(s).`
            : "No stale IAM credentials.",
          findings: Q(n),
          evidence: { users: t.length, stale: n.length },
        };
      },
    },
    {
      id: "access-key-age",
      title: "Active access keys rotated within 90 days",
      controls: ["IAM-01"],
      references: ["CIS AWS 1.14", "NIST 800-53 IA-5(1)"],
      severity: "Medium",
      team: "Identity & M365",
      remediation:
        "Rotate access keys older than 90 days, or replace them with roles.",
      async run(e) {
        let t = (await dS(e)).filter((r) => r.user !== "<root_account>"),
          n = t.flatMap((r) =>
            ["1", "2"]
              .filter(
                (o) =>
                  r[`access_key_${o}_active`] === "true" &&
                  uS(r[`access_key_${o}_last_rotated`], 90),
              )
              .map((o) => ({
                resource: r.user,
                detail: `access key ${o} last rotated ${r[`access_key_${o}_last_rotated`].slice(0, 10)}`,
              })),
          ),
          i = t.reduce(
            (r, o) =>
              r +
              ["1", "2"].filter((a) => o[`access_key_${a}_active`] === "true")
                .length,
            0,
          );
        return {
          status: n.length ? "fail" : i ? "pass" : "na",
          summary: i
            ? `${i - n.length} of ${i} active keys rotated within 90 days.`
            : "No active IAM access keys.",
          findings: Q(n),
          evidence: { activeKeys: i, old: n.length },
        };
      },
    },
    {
      id: "cloudtrail",
      title: "Multi-region CloudTrail is logging with log file validation",
      controls: ["LOG-01"],
      references: [
        "CIS AWS 3.1, 3.2",
        "NIST 800-53 AU-2, AU-12",
        "SOC 2 CC7.2",
      ],
      severity: "High",
      team: "SecOps",
      remediation:
        "Create a multi-region trail with log file validation enabled and confirm it is logging.",
      async run(e) {
        let t = await e.call(
            "cloudtrail",
            e.home,
            `https://cloudtrail.${e.home}.amazonaws.com/`,
            {
              method: "POST",
              headers: {
                "content-type": "application/x-amz-json-1.1",
                "x-amz-target":
                  "com.amazonaws.cloudtrail.v20131101.CloudTrail_20131101.DescribeTrails",
              },
              body: JSON.stringify({ includeShadowTrails: !0 }),
            },
          ),
          n = (await Eu(t)).trailList ?? [],
          i = [];
        for (let r of n.filter((o) => o.IsMultiRegionTrail).slice(0, 3))
          (
            await Eu(
              await e.call(
                "cloudtrail",
                r.HomeRegion,
                `https://cloudtrail.${r.HomeRegion}.amazonaws.com/`,
                {
                  method: "POST",
                  headers: {
                    "content-type": "application/x-amz-json-1.1",
                    "x-amz-target":
                      "com.amazonaws.cloudtrail.v20131101.CloudTrail_20131101.GetTrailStatus",
                  },
                  body: JSON.stringify({ Name: r.TrailARN }),
                },
              ),
            )
          ).IsLogging &&
            r.LogFileValidationEnabled &&
            i.push(r.Name);
        return {
          status: i.length ? "pass" : "fail",
          summary: i.length
            ? `Logging: ${i.join(", ")}.`
            : n.length
              ? "No multi-region trail that is logging with log file validation."
              : "No CloudTrail trails found.",
          findings: i.length
            ? []
            : [
                {
                  resource: `Account ${e.account}`,
                  detail: "no compliant multi-region trail",
                },
              ],
          evidence: n.map((r) => ({
            name: r.Name,
            multiRegion: r.IsMultiRegionTrail,
            validation: r.LogFileValidationEnabled,
          })),
        };
      },
    },
    {
      id: "s3-public-access",
      title: "S3 Block Public Access is on at the account level",
      controls: ["DAT-02"],
      references: ["CIS AWS 2.1.4", "NIST 800-53 AC-3, SC-7", "SOC 2 CC6.1"],
      severity: "Critical",
      team: "Cloud Architect",
      remediation:
        "Turn on all four account-level S3 Block Public Access settings.",
      async run(e) {
        let t = await e.call(
            "s3",
            "us-east-1",
            `https://${e.account}.s3-control.us-east-1.amazonaws.com/v20180820/configuration/publicAccessBlock`,
            { headers: { "x-amz-account-id": e.account } },
          ),
          n = wf(await t.text());
        if (t.status === 404)
          return {
            status: "fail",
            summary: "Account-level Block Public Access is not configured.",
            findings: [
              {
                resource: `Account ${e.account}`,
                detail: "no account-level public access block",
              },
            ],
          };
        if (!t.ok)
          throw new Error(
            `GetPublicAccessBlock: ${$e(n, "Message") || t.status}`,
          );
        let i = [
            "BlockPublicAcls",
            "IgnorePublicAcls",
            "BlockPublicPolicy",
            "RestrictPublicBuckets",
          ],
          r = i.filter((o) => $e(n, o) !== "true");
        return {
          status: r.length ? "fail" : "pass",
          summary: r.length ? `Off: ${r.join(", ")}.` : "All four settings on.",
          findings: r.map((o) => ({
            resource: `Account ${e.account}`,
            detail: `${o} is off`,
          })),
          evidence: Object.fromEntries(i.map((o) => [o, $e(n, o)])),
        };
      },
    },
    {
      id: "ebs-encryption",
      title: "EBS encryption by default enabled in monitored regions",
      controls: ["DAT-02"],
      references: ["CIS AWS 2.2.1", "NIST 800-53 SC-28"],
      severity: "High",
      team: "Cloud Architect",
      remediation:
        "Enable 'Always encrypt new EBS volumes' in each region (EC2 \u2192 Settings \u2192 Data protection).",
      async run(e) {
        let t = await lS(
            e,
            async (i) =>
              $e(
                await e.query("ec2", i, `ec2.${i}.amazonaws.com`, {
                  Action: "GetEbsEncryptionByDefault",
                  Version: "2016-11-15",
                }),
                "ebsEncryptionByDefault",
              ) === "true",
          ),
          n = t.filter((i) => !i.value);
        return {
          status: n.length ? "fail" : "pass",
          summary: `${t.length - n.length} of ${t.length} regions encrypt new volumes by default.`,
          findings: n.map((i) => ({
            resource: i.region,
            detail: "EBS encryption by default off",
          })),
          evidence: t,
        };
      },
    },
    {
      id: "sg-mgmt-ports",
      title:
        "No security groups allow SSH (22) or RDP (3389) from the internet",
      controls: ["NET-01"],
      references: [
        "CIS AWS 5.2, 5.3",
        "NIST 800-53 SC-7, AC-17",
        "SOC 2 CC6.6",
      ],
      severity: "Critical",
      team: "Cloud Architect",
      remediation:
        "Remove 0.0.0.0/0 and ::/0 ingress on ports 22 and 3389; use SSM Session Manager or a VPN.",
      async run(e) {
        let t = [],
          n = 0;
        return (
          await lS(e, async (i) => {
            let r = await e.query("ec2", i, `ec2.${i}.amazonaws.com`, {
                Action: "DescribeSecurityGroups",
                Version: "2016-11-15",
                MaxResults: "1000",
              }),
              o =
                kf(
                  kf(r, "DescribeSecurityGroupsResponse") ?? r,
                  "securityGroupInfo",
                )?.children ?? [];
            n += o.length;
            for (let a of o)
              for (let c of kf(a, "ipPermissions")?.children ?? []) {
                let u = $e(c, "ipProtocol"),
                  l = Number($e(c, "fromPort") || 0),
                  d = Number($e(c, "toPort") || 65535),
                  p = [...Tu(c, "cidrIp"), ...Tu(c, "cidrIpv6")].some(
                    (h) => h.text === "0.0.0.0/0" || h.text === "::/0",
                  ),
                  f = [22, 3389].filter(
                    (h) =>
                      u === "-1" ||
                      (["tcp", "6"].includes(u) && l <= h && d >= h),
                  );
                p &&
                  f.length &&
                  t.push({
                    resource: `${i} / ${$e(a, "groupName")} (${$e(a, "groupId")})`,
                    detail: `ports ${f.join(", ")} open to the internet`,
                  });
              }
          }),
          {
            status: t.length ? "fail" : "pass",
            summary: t.length
              ? `${t.length} security group rule(s) expose management ports.`
              : `No internet-facing SSH/RDP in ${n} security groups.`,
            findings: Q(t),
            evidence: { regions: e.regions, groups: n, exposing: t.length },
          }
        );
      },
    },
    {
      id: "guardduty",
      title: "GuardDuty is enabled in monitored regions",
      controls: ["END-01", "LOG-01"],
      references: ["CIS AWS 4.x", "NIST 800-53 SI-4", "SOC 2 CC7.2"],
      severity: "High",
      team: "SecOps",
      remediation:
        "Enable GuardDuty in every region in use (ideally organization-wide).",
      async run(e) {
        let t = await lS(e, async (i) => {
            let o = ((
              await Eu(
                await e.call(
                  "guardduty",
                  i,
                  `https://guardduty.${i}.amazonaws.com/detector`,
                ),
              )
            ).detectorIds ?? [])[0];
            return o
              ? (
                  await Eu(
                    await e.call(
                      "guardduty",
                      i,
                      `https://guardduty.${i}.amazonaws.com/detector/${o}`,
                    ),
                  )
                ).status === "ENABLED"
              : !1;
          }),
          n = t.filter((i) => !i.value);
        return {
          status: n.length ? "fail" : "pass",
          summary: `${t.length - n.length} of ${t.length} regions have GuardDuty enabled.`,
          findings: n.map((i) => ({
            resource: i.region,
            detail: "GuardDuty not enabled",
          })),
          evidence: t,
        };
      },
    },
    {
      id: "security-hub",
      title: "No critical or high Security Hub findings failing",
      controls: ["VUL-01", "GOV-03"],
      references: ["NIST 800-53 RA-5, CA-7, CM-6", "SOC 2 CC7.1"],
      severity: "High",
      team: "Cloud Architect",
      remediation:
        "Work through failed critical/high Security Hub controls, starting with the AWS Foundational and CIS standards.",
      async run(e) {
        let t = await e.call(
            "securityhub",
            e.home,
            `https://securityhub.${e.home}.amazonaws.com/findings`,
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                MaxResults: 100,
                Filters: {
                  ComplianceStatus: [{ Value: "FAILED", Comparison: "EQUALS" }],
                  RecordState: [{ Value: "ACTIVE", Comparison: "EQUALS" }],
                  WorkflowStatus: [
                    { Value: "NEW", Comparison: "EQUALS" },
                    { Value: "NOTIFIED", Comparison: "EQUALS" },
                  ],
                  SeverityLabel: [
                    { Value: "CRITICAL", Comparison: "EQUALS" },
                    { Value: "HIGH", Comparison: "EQUALS" },
                  ],
                },
              }),
            },
          ),
          n = await Eu(t);
        if (!t.ok) {
          if (
            String(n.Message ?? n.message ?? "")
              .toLowerCase()
              .includes("not subscribed")
          )
            return {
              status: "na",
              summary: `Security Hub is not enabled in ${e.home}.`,
            };
          throw new Error(
            `Security Hub: ${n.Message ?? n.message ?? t.status}`,
          );
        }
        let i = n.Findings ?? [];
        return {
          status: i.length ? "fail" : "pass",
          summary: i.length
            ? `${i.length}${n.NextToken ? "+" : ""} failed critical/high findings in ${e.home}.`
            : `No failed critical/high findings in ${e.home}.`,
          findings: Q(
            i.map((r) => ({
              resource:
                (r.Resources?.[0]?.Id ?? "").split(":").slice(-1)[0] || r.Title,
              detail: `${r.Severity?.Label}: ${r.Title}`,
            })),
          ),
          evidence: { failedCriticalHigh: i.length, truncated: !!n.NextToken },
        };
      },
    },
  ],
  JE = {
    id: "aws",
    name: "Amazon Web Services",
    category: "Cloud",
    description:
      "Root account, IAM users and keys, CloudTrail, S3 public access, EBS encryption, security groups, GuardDuty and Security Hub, via a read-only role. No AWS keys are stored.",
    reads: [
      "IAM account summary, password policy and credential report (who has MFA, key ages, last use)",
      "CloudTrail trail settings, S3 account public-access block, EBS default encryption",
      "EC2 security group rules, GuardDuty status, failed critical/high Security Hub findings",
    ],
    neverReads: [
      "Data in S3, EBS, databases or logs",
      "Secrets, parameters or KMS keys",
      "Anything beyond the 12 read actions in the role's policy",
    ],
    setup: [
      "Download the CloudFormation template below and deploy it in the AWS account to monitor (CloudFormation \u2192 Create stack \u2192 Upload a template file).",
      "It creates an identity provider that trusts this app's sign-in tokens for your workspace only, and a role allowed to perform 12 read-only actions.",
      "Copy the RoleArn from the stack's Outputs tab into the field below. Delete the stack at any time to revoke access.",
    ],
    fields: [
      {
        key: "roleArn",
        label: "Role ARN",
        placeholder: "arn:aws:iam::123456789012:role/PolicrestReadOnly",
      },
      {
        key: "regions",
        label: "Regions to check (max 6, first is home)",
        placeholder: GE,
        optional: !0,
      },
    ],
    available: !0,
    context: v2,
    checks: w2,
  };
function KE(e, t) {
  let n = Ka(e).replace(/^https:\/\//, "");
  return `AWSTemplateFormatVersion: "2010-09-09"
Description: Policrest read-only access (no stored keys). Delete this stack to revoke access.
Resources:
  PolicrestIdentityProvider:
    Type: AWS::IAM::OIDCProvider
    Properties:
      Url: https://${n}
      ClientIdList: [sts.amazonaws.com]
  PolicrestReadOnlyRole:
    Type: AWS::IAM::Role
    Properties:
      RoleName: PolicrestReadOnly
      MaxSessionDuration: 3600
      AssumeRolePolicyDocument:
        Version: "2012-10-17"
        Statement:
          - Effect: Allow
            Principal:
              Federated: !GetAtt PolicrestIdentityProvider.Arn
            Action: sts:AssumeRoleWithWebIdentity
            Condition:
              StringEquals:
                "${n}:aud": sts.amazonaws.com
                "${n}:sub": "workspace:${t}"
      Policies:
        - PolicyName: PolicrestReadOnlyChecks
          PolicyDocument:
            Version: "2012-10-17"
            Statement:
              - Effect: Allow
                Resource: "*"
                Action:
${y2.map((i) => `                  - ${i}`).join(`
`)}
Outputs:
  RoleArn:
    Description: Paste this into Policrest \u2192 Connectors \u2192 Amazon Web Services
    Value: !GetAtt PolicrestReadOnlyRole.Arn
`;
}
s(KE, "awsTemplate");

export { $e, Eu, GE, JE, KE, Tu, _2, b2, dS, f2, g2, h2, kf, lS, uS, v2, w2, wf, y2 };
