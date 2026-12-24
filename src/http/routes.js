/** HTTP routing, CSRF, and Worker fetch/scheduled entry. */
import { sa } from "../runtime/shared.js";
import { $P, AP, EP, IP, PP, TP, _P, bP, gU, kP, vP, wP, xP, yP } from "../ai/handlers.js";
import { cP, sP, wS } from "../assessments/api.js";
import { $E, Ja, SE, ai } from "../auth/entra.js";
import { fP, mP, pP } from "../connectors/api.js";
import { ZE } from "../connectors/aws-sigv4.js";
import { NE } from "../portal/training.js";
import { Su, __cookieSecure, aE, cE, dE, fE, hE, iE, lE, mE, nE, oE, pE, rE, s, uE } from "../runtime/shared.js";
import { LE } from "../scim/api.js";
import { EE } from "../trust/api.js";
import { lP } from "../workspace/api.js";
import { AE } from "../workspace/sharepoint.js";
import { readLimitedText } from "./body-limit.js";

var _U = 96 * 1024,
  Xe = s(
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
  );
async function RP(e, t) {
  let n = await readLimitedText(e, _U);
  if (n instanceof Response) return n;
  let i;
  try {
    i = JSON.parse(n);
  } catch {
    return Xe({ error: "Invalid JSON" }, 400);
  }
  let r = t.safeParse(i);
  return r.success
    ? r.data
    : Xe({ error: "Invalid request", issues: r.error.issues.slice(0, 5) }, 400);
}
s(RP, "readBody");
var yU = {
  "/api/ai/assess-control": {
    schema: rE,
    ai: s((e, t) => e.assessControl(t), "ai"),
    offline: _P,
  },
  "/api/ai/analyze-risk": {
    schema: nE,
    ai: s((e, t) => e.analyzeRisk(t), "ai"),
    offline: yP,
  },
  "/api/ai/draft-policy": {
    schema: iE,
    ai: s((e, t) => e.draftPolicy(t), "ai"),
    offline: vP,
  },
  "/api/ai/review-vendor": {
    schema: oE,
    ai: s((e, t) => e.reviewVendor(t), "ai"),
    offline: bP,
  },
  "/api/ai/gap-assessment": {
    schema: cE,
    ai: s((e, t) => e.gapAssessment(t), "ai"),
    offline: kP,
  },
  "/api/ai/map-evidence": {
    schema: uE,
    ai: s((e, t) => e.mapEvidence(t), "ai"),
    offline: $P,
  },
  "/api/ai/policy-metadata": {
    schema: mE,
    ai: s((e, t) => e.policyMetadata(t), "ai"),
    offline: TP,
  },
  "/api/ai/map-policy": {
    schema: dE,
    ai: s((e, t) => e.mapPolicy(t), "ai"),
    offline: IP,
  },
  "/api/ai/cloud-review": {
    schema: pE,
    ai: s((e, t) => e.cloudReview(t), "ai"),
    offline: AP,
  },
  "/api/ai/draft-audit-response": {
    schema: lE,
    ai: s((e, t) => e.draftAuditResponse(t), "ai"),
    offline: xP,
  },
  "/api/ai/assessment-summary": {
    schema: hE,
    ai: s((e, t) => e.summarizeAssessment(t), "ai"),
    offline: PP,
  },
  "/api/ai/answer-questionnaire": {
    schema: fE,
    ai: s((e, t) => e.answerQuestionnaire(t), "ai"),
    offline: EP,
  },
};
async function vU(e, t, n) {
  let i = await SE(e, t),
    r = gU(t, !!i);
  if (n === "/api/status")
    return Xe({
      ai: r.mode,
      model: r.model,
      auth: {
        enabled: Ja(t),
        user: i ? { name: i.name, email: i.email } : null,
      },
      sharedWorkspace: !!t.DB && !!i,
      liveAiNeedsSignin: r.claudeNeedsSignin,
    });
  if (e.method !== "GET" && e.method !== "HEAD") {
    let c = e.headers.get("origin"),
      u = e.headers.get("sec-fetch-site");
    if (
      (c && c !== new URL(e.url).origin) ||
      (u && u !== "same-origin" && u !== "none")
    )
      return (
        console.warn(
          JSON.stringify({
            event: "csrf.rejected",
            path: n,
            origin: c,
            site: u,
          }),
        ),
        Xe({ error: "Cross-origin request rejected" }, 403)
      );
  }
  if (n === "/api/workspace" || n.startsWith("/api/workspace/"))
    return lP(e, t, n, i);
  if (n === "/api/connectors" || n.startsWith("/api/connectors/"))
    return fP(e, t, n, i);
  if (n.startsWith("/api/trust/")) return EE(e, t, n);
  if (n.startsWith("/api/assess/")) return wS(e, t, n);
  if (n === "/api/portal" || n.startsWith("/api/portal/"))
    return NE(e, t, n, i);
  if (n.startsWith("/api/storage/sharepoint/"))
    return Ja(t)
      ? AE(e, t, n, i)
      : Xe({ error: "Microsoft sign-in is not configured" }, 501);
  if (e.method !== "POST")
    return Xe({ error: "Method not allowed" }, 405, { allow: "POST" });
  if ((t.AI_PROVIDER && t.AI_PROVIDER !== "offline") && t.AI_REQUIRES_SIGNIN !== "false" && !Ja(t))
    return Xe({ error: "Live AI is unavailable because sign-in is not configured" }, 503);
  if (r.claudeNeedsSignin)
    return Xe({ error: "Sign in required" }, 401);
  if (r.ai && t.AI_LIMITER) {
    // Entra oid when this request has a session. Otherwise the ingress client IP.
    let c = i
        ? `user:${i.oid}`
        : `ip:${e.headers.get("cf-connecting-ip") ?? "unknown"}`,
      { success: u } = await t.AI_LIMITER.limit({ key: c });
    if (!u)
      return Xe({ error: "Rate limit reached. Try again in a minute." }, 429, {
        "retry-after": "60",
      });
  }
  if (n === "/api/ai/copilot") {
    let c = await RP(e, aE);
    if (c instanceof Response) return c;
    let u = r.ai ? r.ai.copilot(c) : wP();
    return new Response(u, {
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
        "x-ai-mode": r.mode,
      },
    });
  }
  let o = yU[n];
  if (!o) return Xe({ error: "Not found" }, 404);
  let a = await RP(e, o.schema);
  if (a instanceof Response) return a;
  if (!r.ai) return Xe({ mode: "offline", result: o.offline(a) });
  try {
    return Xe({ mode: r.mode, model: r.model, result: await o.ai(r.ai, a) });
  } catch (c) {
    return r.mode === "workers-ai" || r.mode === "azure-openai"
      ? (console.error("AI provider failed, using offline rules", c.message),
        Xe({
          mode: "offline",
          result: o.offline(a),
          notice:
            "The configured AI provider was unavailable, so this is a rule-based result.",
        }))
      : c instanceof Su
        ? Xe({ error: c.message }, 422)
        : c instanceof sa.RateLimitError
          ? Xe({ error: "AI provider is busy. Try again shortly." }, 503)
          : c instanceof sa.APIError
            ? (console.error("Claude API error", c.status, c.message),
              Xe({ error: "AI service error" }, 502))
            : (console.error("AI handler failed", c),
              Xe({ error: "AI analysis failed" }, 500));
  }
}
s(vU, "handleApi");
var bU = {
    "content-security-policy":
      "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://login.microsoftonline.com; upgrade-insecure-requests",
    "strict-transport-security": "max-age=31536000; includeSubDomains",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "strict-origin-when-cross-origin",
    "permissions-policy":
      "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-resource-policy": "same-origin",
  },
  zP = s(
    (e) => ({
      ...e,
      ENTRA_CLIENT_SECRET: e.ENTRA_CLIENT_SECRET ?? e["GRC-Azure"],
    }),
    "withSecret",
  ),
  que = {
    async scheduled(e, t, n) {
      let i = zP(t);
      n.waitUntil(Promise.all([pP(i), sP(i)]));
    },
    async fetch(e, t) {
      let n = zP(t),
        i = new URL(e.url),
        r = i.pathname.startsWith("/api/")
          ? await vU(e, n, i.pathname)
          : i.pathname.startsWith("/auth/")
            ? await $E(e, n, i.pathname)
            : i.pathname === "/.well-known/security.txt"
              ? await n.ASSETS.fetch(e)
            : i.pathname.startsWith("/.well-known/")
              ? ZE(n, i.pathname)
              : /^\/assess\/(callback|[A-Za-z0-9_-]{20,64}\/consent)$/.test(
                    i.pathname,
                  )
                ? await wS(e, n, i.pathname)
                : /^\/assess\/([A-Za-z0-9_-]{20,64}|expired)\/?$/.test(
                      i.pathname,
                    )
                  ? await n.ASSETS.fetch(new Request(new URL("/assess", i), e))
                  : i.pathname === "/scim/v2" ||
                      i.pathname.startsWith("/scim/v2/")
                    ? await LE(e, n, i.pathname)
                    : i.pathname === "/internal/run-assessment"
                      ? await cP(e, n)
                      : i.pathname === "/internal/run-connector"
                        ? await mP(e, n)
                        : /^\/trust\/[a-z0-9-]{1,40}\/?$/.test(i.pathname)
                          ? await n.ASSETS.fetch(
                              new Request(new URL("/trust", i), e),
                            )
                          : await n.ASSETS.fetch(e),
        o = new Response(r.body, r);
      for (let [a, c] of Object.entries(bU)) {
        if (!__cookieSecure() && a === "strict-transport-security") continue;
        if (!__cookieSecure() && a === "content-security-policy")
          c = c.replace("; upgrade-insecure-requests", "");
        o.headers.set(a, c);
      }
      return o;
    },
  };


export { RP, Xe, _U, bU, que, vU, yU, zP };
