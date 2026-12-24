/** Employee portal policies and training. */
import { y } from "../runtime/shared.js";
import { me } from "../connectors/m365.js";
import { s } from "../runtime/shared.js";
import { Iu } from "../workspace/api.js";

var RE = [
    {
      id: "phishing",
      version: "2026.1",
      title: "Spotting phishing",
      minutes: 6,
      summary:
        "Recognize suspicious email, texts and calls, and report them quickly.",
      lessons: [
        {
          heading: "Why it matters",
          body: "Most breaches start with a message that tricks someone into clicking a link, opening a file or sharing a code. Attackers copy real brands, colleagues and suppliers.",
        },
        {
          heading: "Warning signs",
          body: "Urgency or threats, a sender address that doesn't match the name, unexpected attachments, requests for passwords or MFA codes, links whose real address (hover to see it) differs from the text, and changes to payment details.",
        },
        {
          heading: "What to do",
          body: "Don't click or reply. Use the Report button in Outlook, or forward to the security team. If you already clicked or entered a password, report it immediately: speed limits the damage, and you won't be blamed.",
        },
      ],
      quiz: [
        {
          q: "An email from your CEO asks you to buy gift cards urgently and keep it quiet. What do you do?",
          options: [
            "Buy them, it's the CEO",
            "Reply asking for details",
            "Report it and verify with the CEO another way",
            "Forward it to colleagues",
          ],
          answer: 2,
        },
        {
          q: "Where can you see a link's real destination before clicking?",
          options: [
            "The link text",
            "By hovering over the link",
            "The email subject",
            "You can't",
          ],
          answer: 1,
        },
        {
          q: "You entered your password on a page that now looks fake. What first?",
          options: [
            "Wait and see",
            "Report it to security right away",
            "Delete the email",
            "Clear your browser history",
          ],
          answer: 1,
        },
        {
          q: "A supplier emails new bank details for their invoices. You should:",
          options: [
            "Update them right away",
            "Verify by calling a number you already have",
            "Reply to confirm",
            "Ignore all supplier email",
          ],
          answer: 1,
        },
        {
          q: 'Someone calls from "IT" asking for the MFA code you just received. You:',
          options: [
            "Read it out",
            "Never share it and report the call",
            "Text it to them",
            "Share only the first digits",
          ],
          answer: 1,
        },
      ],
    },
    {
      id: "passwords-mfa",
      version: "2026.1",
      title: "Passwords and MFA",
      minutes: 5,
      summary:
        "Use strong, unique passwords and keep multi-factor authentication safe.",
      lessons: [
        {
          heading: "Strong and unique",
          body: "Use a long passphrase and a different password for every account. A password manager makes this easy. Reused passwords let one breached website unlock your work accounts.",
        },
        {
          heading: "Multi-factor authentication",
          body: "MFA blocks most account takeovers. Approve sign-in prompts only when you started the sign-in yourself. Unexpected prompts mean someone has your password: deny it and report it.",
        },
        {
          heading: "Sharing",
          body: "Never share passwords or codes, even with IT. Shared accounts hide who did what and break audit trails.",
        },
      ],
      quiz: [
        {
          q: "Your phone shows an MFA approval request you didn't start. You:",
          options: [
            "Approve it to make it stop",
            "Deny it and report it",
            "Ignore it",
            "Turn off MFA",
          ],
          answer: 1,
        },
        {
          q: "Which is the best password practice?",
          options: [
            "One strong password everywhere",
            "Unique passphrases kept in a password manager",
            "Short passwords changed weekly",
            "Writing them on a sticky note",
          ],
          answer: 1,
        },
        {
          q: "IT asks for your password to fix your laptop. You:",
          options: [
            "Give it",
            "Refuse; IT never needs your password",
            "Email it",
            "Give an old one",
          ],
          answer: 1,
        },
      ],
    },
    {
      id: "data-handling",
      version: "2026.1",
      title: "Handling data safely",
      minutes: 6,
      summary:
        "Classify information, share it through approved tools and avoid leaks.",
      lessons: [
        {
          heading: "Know what you hold",
          body: "Customer data, personal data, credentials and financials are confidential. Store them only in approved company systems, never on personal devices or personal cloud accounts.",
        },
        {
          heading: "Share deliberately",
          body: 'Share with named people rather than "anyone with the link", give the least access needed, and remove access when the work is done. Double-check recipients before sending.',
        },
        {
          heading: "AI tools",
          body: "Only use company-approved AI tools for work data. Don't paste confidential or customer information into personal or unapproved AI services.",
        },
      ],
      quiz: [
        {
          q: "Where should customer data be stored?",
          options: [
            "Personal Dropbox",
            "Approved company systems",
            "USB drive at home",
            "Personal email",
          ],
          answer: 1,
        },
        {
          q: "The safest way to share a confidential file with a colleague is:",
          options: [
            "An 'anyone with the link' link",
            "Sharing with that person by name",
            "A public folder",
            "Posting it in a public channel",
          ],
          answer: 1,
        },
        {
          q: "Can you paste customer records into a free public AI chatbot?",
          options: [
            "Yes, if it saves time",
            "Only small amounts",
            "No, use approved AI tools only",
            "Yes, after removing names",
          ],
          answer: 2,
        },
      ],
    },
    {
      id: "incident-reporting",
      version: "2026.1",
      title: "Reporting incidents",
      minutes: 4,
      summary:
        "Know what counts as a security incident and how to report it fast.",
      lessons: [
        {
          heading: "What to report",
          body: "Lost or stolen devices, suspicious messages you interacted with, data sent to the wrong person, strange account activity, or anything that feels off.",
        },
        {
          heading: "How to report",
          body: "Contact the security team right away using the report button or the security contact. Include what happened and when. Don't try to investigate or clean up yourself.",
        },
        {
          heading: "No blame",
          body: "Fast reporting matters more than anything else. People who report promptly are never penalized for honest mistakes.",
        },
      ],
      quiz: [
        {
          q: "You left your work laptop on a train. When should you report it?",
          options: [
            "After looking for a week",
            "Immediately",
            "At your next review",
            "Only if it had customer data",
          ],
          answer: 1,
        },
        {
          q: "You sent a spreadsheet to the wrong external person. You:",
          options: [
            "Hope they don't open it",
            "Report it to security now",
            "Send a second email asking them to delete it and say nothing",
            "Wait for them to reply",
          ],
          answer: 1,
        },
        {
          q: "Should you try to remove malware you suspect on your laptop yourself?",
          options: [
            "Yes",
            "No, report it and stop using the device",
            "Only with free tools",
            "Only on weekends",
          ],
          answer: 1,
        },
      ],
    },
  ],
  _f = s(
    () =>
      RE.map(({ quiz: e, ...t }) => ({
        ...t,
        quiz: e.map(({ q: n, options: i }) => ({ q: n, options: i })),
      })),
    "publicModules",
  );
function tS(e, t, n) {
  let i = RE.find((a) => a.id === e && a.version === t);
  if (!i || n.length !== i.quiz.length) return null;
  let r = i.quiz.filter((a, c) => n[c] === a.answer).length,
    o = Math.round((r / i.quiz.length) * 100);
  return { module: i, score: o, passed: r / i.quiz.length >= 0.8 };
}
s(tS, "grade");
var ct = s(
    (e, t = 200, n = {}) =>
      new Response(JSON.stringify(e), {
        status: t,
        headers: {
          "content-type": "application/json",
          "cache-control": "no-store",
          ...n,
        },
      }),
    "json",
  ),
  t2 = s((e) => e.lastReview || "v1", "policyVersion");
function zE(e) {
  return (e?.policies ?? [])
    .filter((t) => t.status === "Approved")
    .slice(0, 50)
    .map((t) => {
      let n =
          t.text ||
          [
            t.content?.purpose,
            t.content?.scope,
            ...(t.content?.policy_statements ?? []).map(
              (r) => `${r.heading}: ${r.statement}`,
            ),
          ].filter(Boolean).join(`

`),
        i =
          t.doc?.webUrl &&
          /^https:\/\/[^/]+\.sharepoint\.com\//.test(t.doc.webUrl)
            ? t.doc.webUrl
            : "";
      return {
        id: t.id,
        title: t.title,
        summary: (t.summary ?? "").slice(0, 600),
        version: t2(t),
        url: i,
        text: n.slice(0, 2e4),
      };
    });
}
s(zE, "portalPolicies");
var r2 = y.object({
    kind: y.enum(["policy", "training"]),
    id: y.string().min(1).max(40),
    version: y.string().min(1).max(40),
    answers: y.array(y.number().int().min(0).max(9)).max(20).optional(),
  }),
  n2 = y.object({
    id: y.string().max(40),
    version: y.string().max(40),
    answers: y.array(y.number().int().min(0).max(9)).max(20),
  });
async function NE(e, t, n, i) {
  if (n === "/api/portal/modules" && e.method === "GET")
    return ct({ modules: _f() }, 200, {
      "cache-control": "public, max-age=300",
    });
  if (n === "/api/portal/grade" && e.method === "POST") {
    if (t.AI_LIMITER) {
      let { success: p } = await t.AI_LIMITER.limit({
        key: `grade:${e.headers.get("cf-connecting-ip") ?? "unknown"}`,
      });
      if (!p)
        return ct({ error: "Too many attempts. Try again in a minute." }, 429);
    }
    let l;
    try {
      l = n2.parse(await e.json());
    } catch {
      return ct({ error: "Invalid request" }, 400);
    }
    let d = tS(l.id, l.version, l.answers);
    return d
      ? ct({ score: d.score, passed: d.passed })
      : ct({ error: "Unknown module" }, 404);
  }
  if (!t.DB) return ct({ error: "Not available" }, 501);
  if (!i) return ct({ error: "Sign in with Microsoft" }, 401);
  let r = await Iu(t.DB, t, i);
  if (!r) return ct({ error: "No workspace for your organization" }, 404);
  let { ws: o } = r,
    a = t.DB,
    c = await a
      .prepare("SELECT data FROM workspace_state WHERE workspace_id = ?")
      .bind(o.id)
      .first(),
    u = zE(c ? JSON.parse(c.data) : null);
  if (n === "/api/portal" && e.method === "GET") {
    let l = await a
      .prepare(
        "SELECT kind, item_id, item_version, score, completed_at FROM portal_records WHERE workspace_id = ? AND oid = ? ORDER BY completed_at DESC",
      )
      .bind(o.id, i.oid)
      .all();
    return ct({
      me: { name: i.name, email: i.email, role: r.member.role },
      workspace: o.name,
      policies: u,
      modules: _f(),
      records: l.results,
    });
  }
  if (n === "/api/portal/complete" && e.method === "POST") {
    let l;
    try {
      l = r2.parse(await e.json());
    } catch {
      return ct({ error: "Invalid request" }, 400);
    }
    let d = "",
      p = null;
    if (l.kind === "policy") {
      let f = u.find((h) => h.id === l.id && h.version === l.version);
      if (!f)
        return ct(
          {
            error: "This policy changed. Reload and read the current version.",
          },
          409,
        );
      d = f.title;
    } else {
      let f = tS(l.id, l.version, l.answers ?? []);
      if (!f) return ct({ error: "Unknown training module" }, 404);
      if (!f.passed) return ct({ passed: !1, score: f.score });
      ((d = f.module.title), (p = f.score));
    }
    return (
      await a
        .prepare(
          `INSERT INTO portal_records (workspace_id, oid, email, name, kind, item_id, item_version, title, score) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (workspace_id, oid, kind, item_id, item_version) DO UPDATE SET score = excluded.score, completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
        )
        .bind(o.id, i.oid, i.email, i.name, l.kind, l.id, l.version, d, p)
        .run(),
      ct({ ok: !0, passed: !0, score: p })
    );
  }
  return ct({ error: "Not found" }, 404);
}
s(NE, "handlePortal");
async function CE(e, t) {
  let [n, i, r] = await Promise.all([
    e
      .prepare(
        "SELECT oid, email, name, role, active FROM members WHERE workspace_id = ? ORDER BY name",
      )
      .bind(t)
      .all(),
    e
      .prepare(
        "SELECT oid, kind, item_id, item_version, title, score, completed_at FROM portal_records WHERE workspace_id = ?",
      )
      .bind(t)
      .all(),
    e
      .prepare("SELECT data FROM workspace_state WHERE workspace_id = ?")
      .bind(t)
      .first(),
  ]);
  return {
    members: n.results,
    records: i.results,
    policies: zE(r ? JSON.parse(r.data) : null).map(
      ({ id: o, title: a, version: c }) => ({ id: o, title: a, version: c }),
    ),
    modules: _f().map(({ id: o, title: a, version: c }) => ({
      id: o,
      title: a,
      version: c,
    })),
  };
}
s(CE, "portalSummary");

export { CE, NE, RE, _f, ct, n2, r2, t2, tS, zE };
