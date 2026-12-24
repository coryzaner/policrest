/** Microsoft 365 and Entra ID connector checks. */
import { Q } from "./aws-sigv4.js";
import { s } from "../runtime/shared.js";

var x2 = "https://graph.microsoft.com/v1.0",
  I2 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  fS = "62e90394-69f5-4237-9190-012177145e10",
  Sf = {
    [fS]: "Global Administrator",
    "e8611ab8-c189-46e8-94e1-60213ab1f814": "Privileged Role Administrator",
    "194ae4cb-b126-40b2-bd5b-6091b380977d": "Security Administrator",
    "29232cdf-9323-42fd-ade2-1d097af3e4de": "Exchange Administrator",
    "f28a1f50-f6e7-4571-818b-6a12f2af6b6c": "SharePoint Administrator",
    "fe930be7-5e62-47db-91af-98c3a49a38b1": "User Administrator",
  },
  A2 = {
    "2af84b1e-32c8-42b7-82bc-daa82404023b": "most restricted",
    "10dae51f-b6af-4016-8d66-8c2a99b929b3": "limited",
    "a0b1b346-4d3e-4e8b-98f8-753987be4970": "same as members",
  },
  di = 90,
  T2 = 20,
  $f = class extends Error {
    static {
      s(this, "Unavailable");
    }
  };
async function pi(e, t) {
  let n = t?.tenantId || e.ENTRA_TENANT_ID || "";
  if (!I2.test(n))
    throw new Error("This workspace isn't linked to a Microsoft Entra tenant");
  if (!e.ENTRA_CLIENT_ID || !e.ENTRA_CLIENT_SECRET)
    throw new Error(
      "The Entra app registration isn't configured on this deployment",
    );
  let i = await fetch(
      `https://login.microsoftonline.com/${n}/oauth2/v2.0/token`,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: e.ENTRA_CLIENT_ID,
          client_secret: e.ENTRA_CLIENT_SECRET,
          grant_type: "client_credentials",
          scope: "https://graph.microsoft.com/.default",
        }),
      },
    ),
    r = await i.json();
  if (!r.access_token)
    throw new Error(
      `Microsoft sign-in failed: ${
        r.error_description?.split(`
`)[0] ?? i.status
      }`,
    );
  let o = {
      authorization: `Bearer ${r.access_token}`,
      ConsistencyLevel: "eventual",
    },
    a = s(async (u) => {
      let l = await fetch(u.startsWith("https://") ? u : `${x2}${u}`, {
          headers: o,
        }),
        d = await l.json().catch(() => ({}));
      if (l.status === 403 || l.status === 401) {
        let p = String(d.error?.message ?? "");
        throw new $f(
          /licen|premium|P1|P2/i.test(p)
            ? "Needs Microsoft Entra ID P1 or P2"
            : "Permission not granted (check admin consent)",
        );
      }
      if (!l.ok)
        throw new Error(
          `Microsoft Graph ${l.status}: ${d.error?.message ?? u}`,
        );
      return d;
    }, "get");
  return {
    get: a,
    all: s(async (u) => {
      let l = [],
        d = u;
      for (let p = 0; d && p < T2; p++) {
        let f = await a(d);
        (l.push(...(f.value ?? [])), (d = f["@odata.nextLink"]));
      }
      return l;
    }, "all"),
  };
}
s(pi, "graphClient");
async function E2(e, t, n) {
  let { get: i, all: r } = await pi(e, n),
    o = null,
    a = null,
    c = null,
    u = null,
    l = null;
  return {
    get: i,
    all: r,
    users: s(
      () =>
        (u ??= r(
          "/users?$select=id,userPrincipalName,accountEnabled,userType,createdDateTime,signInActivity&$top=999",
        )),
      "users",
    ),
    authorization: s(
      () => (l ??= i("/policies/authorizationPolicy")),
      "authorization",
    ),
    registration: s(
      () =>
        (o ??= r(
          "/reports/authenticationMethods/userRegistrationDetails?$top=999",
        )),
      "registration",
    ),
    caPolicies: s(
      () => (a ??= r("/identity/conditionalAccess/policies")),
      "caPolicies",
    ),
    securityDefaults: s(
      () =>
        (c ??= i("/policies/identitySecurityDefaultsEnforcementPolicy")
          .then((d) => !!d.isEnabled)
          .catch(() => !1)),
      "securityDefaults",
    ),
  };
}
s(E2, "m365Context");
var me = s((e) => String(e ?? ""), "s"),
  fr = s((e) => (Array.isArray(e) ? e.map(String) : []), "arr"),
  ne = s(
    (e) => async (t) => {
      try {
        return await e(t);
      } catch (n) {
        if (n instanceof $f) return { status: "na", summary: n.message };
        throw n;
      }
    },
    "guard",
  ),
  Pu = s((e) => e.state === "enabled", "enabled"),
  mS = s(
    (e) => fr(e.conditions?.users?.includeUsers).includes("All"),
    "allUsers",
  ),
  P2 = s(
    (e) => fr(e.conditions?.applications?.includeApplications).includes("All"),
    "allApps",
  ),
  R2 = [
    {
      id: "mfa-registered",
      title: "Every member account is registered for MFA",
      controls: ["IAM-01"],
      references: [
        "CIS M365 5.2.3",
        "ISO 27001 A.5.17",
        "SOC 2 CC6.1",
        "NIST 800-53 IA-2(1)",
      ],
      severity: "Critical",
      team: "Identity & M365",
      remediation:
        "Have each listed user register an MFA method (Authenticator or a passkey); for service accounts, replace with managed identities or exclude via a scoped policy with compensating controls.",
      run: ne(async (e) => {
        let t = (await e.registration()).filter(
          (i) => me(i.userType).toLowerCase() !== "guest",
        );
        if (!t.length)
          return { status: "na", summary: "No member accounts found." };
        let n = t.filter((i) => i.isMfaRegistered !== !0);
        return {
          status: n.length ? "fail" : "pass",
          summary: `${t.length - n.length} of ${t.length} users registered for MFA.`,
          findings: Q(
            n.map((i) => ({
              resource: me(i.userPrincipalName),
              detail: "no MFA method registered",
            })),
          ),
          evidence: { users: t.length, notRegistered: n.length },
        };
      }),
    },
    {
      id: "ca-requires-mfa",
      title:
        "Conditional Access (or security defaults) requires MFA for all users",
      controls: ["IAM-01"],
      references: [
        "CIS M365 5.2.2.2",
        "ISO 27001 A.8.5",
        "SOC 2 CC6.1",
        "NIST 800-53 IA-2",
      ],
      severity: "Critical",
      team: "Identity & M365",
      remediation:
        "Create an enabled Conditional Access policy for All users and All cloud apps that grants access only with MFA (exclude two break-glass accounts), or turn on security defaults.",
      run: ne(async (e) => {
        if (await e.securityDefaults())
          return {
            status: "pass",
            summary: "Security defaults are on, which require MFA.",
            evidence: { securityDefaults: !0 },
          };
        let t = await e.caPolicies(),
          n = t.filter(
            (i) =>
              Pu(i) &&
              mS(i) &&
              P2(i) &&
              (fr(i.grantControls?.builtInControls).includes("mfa") ||
                i.grantControls?.authenticationStrength),
          );
        return n.length
          ? {
              status: "pass",
              summary: `Conditional Access policy '${me(n[0].displayName)}' requires MFA for all users.`,
              evidence: { policies: n.map((i) => i.displayName) },
            }
          : {
              status: "fail",
              summary: `No enabled policy requires MFA for all users and apps (${t.length} policies checked).`,
              findings: [
                {
                  resource: "Conditional Access",
                  detail: "no all-users MFA policy",
                },
              ],
              evidence: { policies: t.length },
            };
      }),
    },
    {
      id: "legacy-auth-blocked",
      title: "Legacy authentication is blocked",
      controls: ["IAM-01"],
      references: [
        "CIS M365 5.2.2.3",
        "ISO 27001 A.8.5",
        "NIST 800-53 IA-2(8)",
      ],
      severity: "High",
      team: "Identity & M365",
      remediation:
        "Add an enabled Conditional Access policy for All users with client apps 'Exchange ActiveSync' and 'Other clients' and grant control Block.",
      run: ne(async (e) => {
        if (await e.securityDefaults())
          return {
            status: "pass",
            summary:
              "Security defaults are on, which block legacy authentication.",
          };
        let n = (await e.caPolicies()).filter(
          (i) =>
            Pu(i) &&
            mS(i) &&
            fr(i.grantControls?.builtInControls).includes("block") &&
            ["exchangeActiveSync", "other"].every((r) =>
              fr(i.conditions?.clientAppTypes).includes(r),
            ),
        );
        return n.length
          ? {
              status: "pass",
              summary: `Legacy authentication blocked by '${me(n[0].displayName)}'.`,
            }
          : {
              status: "fail",
              summary:
                "No enabled policy blocks legacy authentication for all users.",
              findings: [
                {
                  resource: "Conditional Access",
                  detail: "legacy protocols allowed",
                },
              ],
            };
      }),
    },
    {
      id: "inactive-accounts",
      title: `No enabled accounts inactive for ${di}+ days`,
      controls: ["IAM-02", "HR-02"],
      references: [
        "CIS M365 1.1.4",
        "ISO 27001 A.5.18",
        "SOC 2 CC6.2",
        "NIST 800-53 AC-2(3)",
      ],
      severity: "High",
      team: "Identity & M365",
      remediation:
        "Disable or remove each listed account after confirming with its manager; for shared or service accounts, document an owner and exception.",
      run: ne(async (e) => {
        let t = await e.users(),
          n = Date.now() - di * 864e5,
          i = t.filter(
            (a) =>
              a.accountEnabled === !0 &&
              me(a.userType).toLowerCase() !== "guest",
          ),
          r = s((a) => {
            let c = a.signInActivity;
            return (
              Date.parse(
                c?.lastSuccessfulSignInDateTime || c?.lastSignInDateTime || "",
              ) || 0
            );
          }, "last"),
          o = i.filter((a) =>
            r(a) ? r(a) < n : Date.parse(me(a.createdDateTime)) < n,
          );
        return {
          status: o.length ? "fail" : "pass",
          summary: o.length
            ? `${o.length} enabled accounts inactive for ${di}+ days.`
            : `All ${i.length} enabled accounts signed in within ${di} days.`,
          findings: Q(
            o.map((a) => ({
              resource: me(a.userPrincipalName),
              detail: r(a)
                ? `last sign-in ${new Date(r(a)).toISOString().slice(0, 10)}`
                : "never signed in",
            })),
          ),
          evidence: { enabled: i.length, inactive: o.length },
        };
      }),
    },
    {
      id: "admin-roles",
      title: "2 to 4 Global Administrators, all with MFA",
      controls: ["IAM-03"],
      references: [
        "CIS M365 1.1.3",
        "ISO 27001 A.8.2",
        "SOC 2 CC6.3",
        "NIST 800-53 AC-6(5)",
      ],
      severity: "High",
      team: "Identity & M365",
      remediation:
        "Keep between two and four Global Administrators (including break-glass accounts), move day-to-day admins to narrower roles, and require phishing-resistant MFA for every admin.",
      run: ne(async (e) => {
        let t = Object.keys(Sf)
            .map((c) => `'${c}'`)
            .join(","),
          n = await e.all(
            `/roleManagement/directory/roleAssignments?$filter=roleDefinitionId in (${t})&$expand=principal`,
          ),
          i = n.filter((c) => c.roleDefinitionId === fS),
          r = new Map(
            (await e.registration().catch(() => [])).map((c) => [
              me(c.id),
              c.isMfaRegistered === !0,
            ]),
          ),
          o = s(
            (c) =>
              me(
                c.principal?.userPrincipalName ||
                  c.principal?.displayName ||
                  c.principalId,
              ),
            "name",
          ),
          a = [
            ...(i.length < 2
              ? [
                  {
                    resource: "Global Administrator",
                    detail: `only ${i.length} assigned; keep a second break-glass admin`,
                  },
                ]
              : []),
            ...(i.length > 4
              ? [
                  {
                    resource: "Global Administrator",
                    detail: `${i.length} assigned; reduce to 4 or fewer`,
                  },
                ]
              : []),
            ...n
              .filter((c) => r.size && r.get(me(c.principalId)) === !1)
              .map((c) => ({
                resource: o(c),
                detail: `${Sf[me(c.roleDefinitionId)]} without MFA registered`,
              })),
          ];
        return {
          status: a.length ? "fail" : "pass",
          summary: `${i.length} Global Administrators; ${n.length} privileged role assignments.`,
          findings: Q(a),
          evidence: Object.fromEntries(
            Object.entries(Sf).map(([c, u]) => [
              u,
              n.filter((l) => l.roleDefinitionId === c).length,
            ]),
          ),
        };
      }),
    },
    {
      id: "guest-access",
      title: "Guest access to the directory is restricted",
      controls: ["IAM-02"],
      references: ["CIS M365 5.1.6.2", "ISO 27001 A.5.15", "NIST 800-53 AC-3"],
      severity: "Medium",
      team: "Identity & M365",
      remediation:
        "In External collaboration settings, set guest user access to 'restricted to properties and memberships of their own directory objects' and limit who can invite guests.",
      run: ne(async (e) => {
        let t = await e.authorization(),
          n = A2[me(t.guestUserRoleId)] ?? "custom",
          i = me(t.allowInvitesFrom),
          r = [
            ...(n === "same as members"
              ? [
                  {
                    resource: "Guest user access",
                    detail: "guests have the same access as members",
                  },
                ]
              : []),
            ...(i === "everyone"
              ? [
                  {
                    resource: "Guest invitations",
                    detail: "anyone, including guests, can invite",
                  },
                ]
              : []),
          ];
        return {
          status: r.length ? "fail" : "pass",
          summary: `Guest access: ${n}; invitations: ${i || "default"}.`,
          findings: r,
          evidence: { guestUserRole: n, allowInvitesFrom: i },
        };
      }),
    },
    {
      id: "app-consent",
      title: "Users can't consent to risky third-party apps",
      controls: ["IAM-03"],
      references: [
        "CIS M365 5.1.5.1",
        "ISO 27001 A.5.23",
        "SOC 2 CC9.2",
        "NIST 800-53 CM-11",
      ],
      severity: "Medium",
      team: "Identity & M365",
      remediation:
        "In Enterprise applications \u2192 Consent and permissions, allow user consent only for verified publishers' low-risk permissions (or none) and turn on the admin consent workflow.",
      run: ne(async (e) => {
        let t = await e.authorization(),
          n = fr(t.defaultUserRolePermissions?.permissionGrantPoliciesAssigned);
        return n.some((r) => r.includes("microsoft-user-default-legacy"))
          ? {
              status: "fail",
              summary: "Users can consent to any app's permissions.",
              findings: [
                {
                  resource: "User consent settings",
                  detail: "consent allowed for all apps",
                },
              ],
              evidence: { grants: n },
            }
          : {
              status: "pass",
              summary: n.length
                ? "User consent limited to low-risk permissions or verified publishers."
                : "User consent to apps is turned off.",
              evidence: { grants: n },
            };
      }),
    },
    {
      id: "sspr-registered",
      title: "Users are registered for self-service password reset",
      controls: ["IAM-01"],
      references: ["CIS M365 5.2.4", "ISO 27001 A.5.17", "NIST 800-53 IA-5"],
      severity: "Low",
      team: "Identity & M365",
      remediation:
        "Enable combined MFA and SSPR registration and have the listed users register, so password resets don't go through the help desk.",
      run: ne(async (e) => {
        let t = (await e.registration()).filter(
          (i) => me(i.userType).toLowerCase() !== "guest",
        );
        if (!t.length)
          return { status: "na", summary: "No member accounts found." };
        let n = t.filter((i) => i.isSsprRegistered !== !0);
        return {
          status: n.length / t.length > 0.1 ? "fail" : "pass",
          summary: `${t.length - n.length} of ${t.length} users registered for self-service password reset.`,
          findings: Q(
            n.map((i) => ({
              resource: me(i.userPrincipalName),
              detail: "not registered for SSPR",
            })),
          ),
          evidence: { users: t.length, notRegistered: n.length },
        };
      }),
    },
    {
      id: "admin-phish-resistant",
      title: "Admins must use phishing-resistant MFA",
      controls: ["IAM-03", "IAM-01"],
      references: [
        "CIS M365 5.2.2.5",
        "NIST 800-63B AAL3",
        "ISO 27001 A.8.5",
        "CISA SCuBA MS.AAD.3.6",
      ],
      severity: "High",
      team: "Identity & M365",
      remediation:
        "Create a Conditional Access policy for directory admin roles that requires the built-in 'Phishing-resistant MFA' authentication strength (passkeys, FIDO2 keys or Windows Hello).",
      run: ne(async (e) => {
        let n = (await e.caPolicies()).filter(
          (i) =>
            Pu(i) &&
            (fr(i.conditions?.users?.includeRoles).includes(fS) || mS(i)) &&
            me(i.grantControls?.authenticationStrength?.id) ===
              "00000000-0000-0000-0000-000000000004",
        );
        return n.length
          ? {
              status: "pass",
              summary: `'${me(n[0].displayName)}' requires phishing-resistant MFA for admins.`,
            }
          : {
              status: "fail",
              summary:
                "No enabled policy requires phishing-resistant MFA for administrators.",
              findings: [
                {
                  resource: "Conditional Access",
                  detail:
                    "admins can sign in with phishable MFA (SMS, push, codes)",
                },
              ],
            };
      }),
    },
    {
      id: "ca-device-compliance",
      title: "Access requires a compliant or managed device",
      controls: ["END-01", "IAM-01"],
      references: [
        "CIS M365 5.2.2.9",
        "ISO 27001 A.8.1",
        "NIST 800-53 AC-19",
        "Zero Trust: device",
      ],
      severity: "Medium",
      team: "Identity & M365",
      remediation:
        "Add a Conditional Access policy that requires a compliant (Intune) or hybrid-joined device for Microsoft 365, starting in report-only mode.",
      run: ne(async (e) => {
        let n = (await e.caPolicies()).filter(
          (i) =>
            Pu(i) &&
            fr(i.grantControls?.builtInControls).some(
              (r) => r === "compliantDevice" || r === "domainJoinedDevice",
            ),
        );
        return n.length
          ? {
              status: "pass",
              summary: `'${me(n[0].displayName)}' requires a compliant or managed device.`,
            }
          : {
              status: "fail",
              summary:
                "No enabled policy requires a compliant or managed device; unmanaged personal devices can reach company data.",
              findings: [
                {
                  resource: "Conditional Access",
                  detail: "no device-based access policy",
                },
              ],
            };
      }),
    },
    {
      id: "ca-risk-policies",
      title: "Risky sign-ins and users are challenged or blocked",
      controls: ["IAM-01", "LOG-01"],
      references: ["CIS M365 5.2.2.6", "ISO 27001 A.8.16", "NIST 800-53 SI-4"],
      severity: "Medium",
      team: "Identity & M365",
      remediation:
        "With Entra ID P2, add Conditional Access policies that require MFA for medium/high sign-in risk and a secure password change for high user risk.",
      run: ne(async (e) => {
        let n = (await e.caPolicies()).filter(
          (i) =>
            Pu(i) &&
            (fr(i.conditions?.signInRiskLevels).length ||
              fr(i.conditions?.userRiskLevels).length),
        );
        return n.length
          ? {
              status: "pass",
              summary: `${n.length} risk-based Conditional Access ${n.length === 1 ? "policy" : "policies"} enabled.`,
            }
          : {
              status: "fail",
              summary:
                "No risk-based Conditional Access policies (needs Entra ID P2).",
              findings: [
                {
                  resource: "Identity Protection",
                  detail: "risky sign-ins aren't challenged automatically",
                },
              ],
            };
      }),
    },
    {
      id: "stale-guests",
      title: `Guest accounts unused for ${di}+ days are removed`,
      controls: ["IAM-02"],
      references: [
        "CIS M365 5.1.6.1",
        "ISO 27001 A.5.18",
        "NIST 800-53 AC-2(3)",
      ],
      severity: "Medium",
      team: "Identity & M365",
      remediation:
        "Review the listed guests with their sponsors and delete those no longer needed; consider an access review for guests every quarter.",
      run: ne(async (e) => {
        let t = (await e.users()).filter(
          (o) =>
            me(o.userType).toLowerCase() === "guest" && o.accountEnabled === !0,
        );
        if (!t.length)
          return { status: "pass", summary: "No enabled guest accounts." };
        let n = Date.now() - di * 864e5,
          i = s((o) => {
            let a = o.signInActivity;
            return (
              Date.parse(
                a?.lastSuccessfulSignInDateTime || a?.lastSignInDateTime || "",
              ) || 0
            );
          }, "last"),
          r = t.filter((o) =>
            i(o) ? i(o) < n : Date.parse(me(o.createdDateTime)) < n,
          );
        return {
          status: r.length ? "fail" : "pass",
          summary: `${r.length} of ${t.length} guests inactive for ${di}+ days.`,
          findings: Q(
            r.map((o) => ({
              resource: me(o.userPrincipalName),
              detail: i(o)
                ? `last sign-in ${new Date(i(o)).toISOString().slice(0, 10)}`
                : "never signed in",
            })),
          ),
          evidence: { guests: t.length, stale: r.length },
        };
      }),
    },
    {
      id: "user-creation-rights",
      title: "Regular users can't register apps or create tenants",
      controls: ["IAM-03"],
      references: [
        "CIS M365 5.1.2.2, 5.1.2.3",
        "ISO 27001 A.8.2",
        "NIST 800-53 AC-6",
      ],
      severity: "Medium",
      team: "Identity & M365",
      remediation:
        "In Entra ID \u2192 User settings, set 'Users can register applications' and 'Restrict non-admin users from creating tenants' so only admins can.",
      run: ne(async (e) => {
        let t = (await e.authorization()).defaultUserRolePermissions ?? {},
          n = [
            ...(t.allowedToCreateApps === !0
              ? [
                  {
                    resource: "User settings",
                    detail: "any user can register applications",
                  },
                ]
              : []),
            ...(t.allowedToCreateTenants === !0
              ? [
                  {
                    resource: "User settings",
                    detail: "any user can create new Entra tenants",
                  },
                ]
              : []),
          ];
        return {
          status: n.length ? "fail" : "pass",
          summary: n.length
            ? `${n.length} default user rights are broader than needed.`
            : "Users can't register apps or create tenants.",
          findings: n,
        };
      }),
    },
    {
      id: "cloud-only-admins",
      title: "Admin accounts are cloud-only (not synced from on-premises)",
      controls: ["IAM-03"],
      references: [
        "CIS M365 1.1.1",
        "Microsoft privileged access guidance",
        "NIST 800-53 AC-6(5)",
      ],
      severity: "High",
      team: "Identity & M365",
      remediation:
        "Create dedicated cloud-only admin accounts and remove admin roles from accounts synced from Active Directory, so an on-premises compromise can't take over Microsoft 365.",
      run: ne(async (e) => {
        let t = Object.keys(Sf)
            .map((o) => `'${o}'`)
            .join(","),
          n = [
            ...new Set(
              (
                await e.all(
                  `/roleManagement/directory/roleAssignments?$filter=roleDefinitionId in (${t})`,
                )
              ).map((o) => me(o.principalId)),
            ),
          ].slice(0, 25);
        if (!n.length)
          return {
            status: "na",
            summary: "No privileged role assignments found.",
          };
        let i = await Promise.all(
            n.map((o) =>
              e
                .get(
                  `/users/${o}?$select=userPrincipalName,onPremisesSyncEnabled`,
                )
                .catch(() => null),
            ),
          ),
          r = i.filter((o) => o && o.onPremisesSyncEnabled === !0);
        return {
          status: r.length ? "fail" : "pass",
          summary: r.length
            ? `${r.length} admin accounts are synced from on-premises.`
            : `All ${i.filter(Boolean).length} admin accounts are cloud-only.`,
          findings: Q(
            r.map((o) => ({
              resource: me(o.userPrincipalName),
              detail: "privileged role on an on-premises synced account",
            })),
          ),
        };
      }),
    },
    {
      id: "tenant-wide-consents",
      title: "No apps have tenant-wide access to mail or files",
      controls: ["IAM-03", "DAT-01"],
      references: ["CIS M365 5.1.5.2", "ISO 27001 A.5.23", "NIST 800-53 AC-6"],
      severity: "Medium",
      team: "Identity & M365",
      remediation:
        "Review each listed app in Enterprise applications \u2192 Permissions; revoke admin consent for apps that don't need organization-wide mail, file or directory access.",
      run: ne(async (e) => {
        let t =
            /^(Mail\.(Read|ReadWrite|Send)|Files\.ReadWrite\.All|Files\.Read\.All|Sites\.(Read|ReadWrite|FullControl)\.All|Directory\.ReadWrite\.All|User\.ReadWrite\.All|full_access_as_user|EWS\.AccessAsUser\.All|MailboxSettings\.ReadWrite)$/,
          n = await e.all(
            "/oauth2PermissionGrants?$filter=consentType eq 'AllPrincipals'&$top=999",
          ),
          i = n
            .map((o) => ({
              g: o,
              scopes: me(o.scope)
                .split(" ")
                .filter((a) => t.test(a)),
            }))
            .filter((o) => o.scopes.length)
            .slice(0, 20),
          r = await Promise.all(
            i.map((o) =>
              e
                .get(
                  `/servicePrincipals/${me(o.g.clientId)}?$select=displayName`,
                )
                .then((a) => me(a.displayName))
                .catch(() => me(o.g.clientId)),
            ),
          );
        return {
          status: i.length ? "fail" : "pass",
          summary: i.length
            ? `${i.length} apps have organization-wide access to sensitive data.`
            : `${n.length} tenant-wide consents reviewed; none grant broad mail or file access.`,
          findings: i.map((o, a) => ({
            resource: r[a],
            detail: o.scopes.join(", "),
          })),
        };
      }),
    },
    {
      id: "password-expiry",
      title: "Passwords don't expire on a schedule (NIST guidance)",
      controls: ["IAM-01"],
      references: [
        "NIST 800-63B 5.1.1.2",
        "CIS M365 1.3.1",
        "ISO 27001 A.5.17",
      ],
      severity: "Low",
      team: "Identity & M365",
      remediation:
        "With MFA in place, set the password expiration policy to 'never expire' (Microsoft 365 admin center \u2192 Settings \u2192 Org settings \u2192 Security & privacy); force changes only on suspected compromise.",
      run: ne(async (e) => {
        let n = (
          (
            await e.get(
              "/domains?$select=id,isVerified,passwordValidityPeriodInDays",
            )
          ).value ?? []
        ).filter(
          (i) =>
            i.isVerified === !0 &&
            Number(i.passwordValidityPeriodInDays) > 0 &&
            Number(i.passwordValidityPeriodInDays) < 2147483647,
        );
        return {
          status: n.length ? "fail" : "pass",
          summary: n.length
            ? `${n.length} domains force periodic password changes.`
            : "Passwords don't expire on a schedule.",
          findings: n.map((i) => ({
            resource: me(i.id),
            detail: `expires every ${i.passwordValidityPeriodInDays} days`,
          })),
        };
      }),
    },
    {
      id: "sharepoint-sharing",
      title: "SharePoint and OneDrive don't allow 'Anyone' links",
      controls: ["DAT-01"],
      references: [
        "CIS M365 7.2.3",
        "ISO 27001 A.5.14",
        "SOC 2 CC6.7",
        "NIST 800-53 AC-21",
      ],
      severity: "High",
      team: "Identity & M365",
      remediation:
        "In the SharePoint admin center \u2192 Sharing, set external sharing to 'New and existing guests' (or stricter) so files can't be shared through anonymous links, and set default links to 'Specific people'.",
      run: ne(async (e) => {
        let t = await e.get("/admin/sharepoint/settings"),
          n = me(t.sharingCapability),
          i = [
            ...(n === "externalUserAndGuestSharing"
              ? [
                  {
                    resource: "External sharing",
                    detail: "anonymous 'Anyone' links are allowed",
                  },
                ]
              : []),
            ...(t.isResharingByExternalUsersEnabled === !0
              ? [
                  {
                    resource: "Guest resharing",
                    detail: "guests can reshare items they don't own",
                  },
                ]
              : []),
          ];
        return {
          status: i.length ? "fail" : "pass",
          summary: `External sharing: ${n || "unknown"}.`,
          findings: i,
          evidence: { sharingCapability: n },
        };
      }),
    },
  ];
var YE = {
  id: "microsoft365",
  name: "Microsoft 365 / Entra ID",
  category: "Identity",
  description:
    "MFA and SSPR registration, Conditional Access (MFA, phishing-resistant admins, devices, risk), legacy auth, admin roles, inactive users and guests, app consent and rights, SharePoint sharing, password policy.",
  reads: [
    "MFA registration report and Conditional Access policies",
    "Directory role assignments and user sign-in dates",
    "Authorization (guest and consent) settings",
  ],
  neverReads: [
    "Email, files, chats or calendar content",
    "Passwords or authentication secrets",
    "Anything outside your own tenant",
  ],
  setup: [
    "Uses the same Entra app registration as sign-in; it reads your own tenant only.",
    "A Global Administrator grants read-only application permissions once: Policy.Read.All, Directory.Read.All, RoleManagement.Read.Directory, AuditLog.Read.All and SharePointTenantSettings.Read.All (Cloud Shell command below, or Entra admin center \u2192 App registrations \u2192 API permissions \u2192 Grant admin consent).",
    "Sign-in dates and the MFA registration report need Entra ID P1 or P2; without it those checks show N/A.",
  ],
  fields: [],
  available: !0,
  context: E2,
  checks: R2,
};
var hS = 30,
  oe = s((e) => String(e ?? ""), "s");
async function z2(e, t, n) {
  let i = await pi(e, n),
    r = null;
  return {
    ...i,
    devices: s(
      () =>
        (r ??= i.all(
          "/deviceManagement/managedDevices?$select=deviceName,operatingSystem,osVersion,complianceState,isEncrypted,lastSyncDateTime,userPrincipalName,managedDeviceOwnerType,jailBroken&$top=999",
        )),
      "devices",
    ),
  };
}
s(z2, "intuneContext");

export { $f, A2, E2, I2, P2, Pu, R2, Sf, T2, YE, di, fS, fr, hS, mS, me, ne, oe, pi, x2, z2 };
