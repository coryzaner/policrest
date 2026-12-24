/** AWS SigV4 signer (aws4fetch) and workspace OIDC issuer. */
import { He } from "../auth/entra.js";
import { s } from "../runtime/shared.js";

var oS = new TextEncoder(),
  l2 = {
    appstream2: "appstream",
    cloudhsmv2: "cloudhsm",
    email: "ses",
    marketplace: "aws-marketplace",
    mobile: "AWSMobileHubService",
    pinpoint: "mobiletargeting",
    queue: "sqs",
    "git-codecommit": "codecommit",
    "mturk-requester-sandbox": "mturk-requester",
    "personalize-runtime": "personalize",
  },
  d2 = new Set([
    "authorization",
    "content-type",
    "content-length",
    "user-agent",
    "presigned-expires",
    "expect",
    "x-amzn-trace-id",
    "range",
    "connection",
  ]),
  bf = class {
    static {
      s(this, "AwsClient");
    }
    constructor({
      accessKeyId: t,
      secretAccessKey: n,
      sessionToken: i,
      service: r,
      region: o,
      cache: a,
      retries: c,
      initRetryMs: u,
    }) {
      if (t == null) throw new TypeError("accessKeyId is a required option");
      if (n == null)
        throw new TypeError("secretAccessKey is a required option");
      ((this.accessKeyId = t),
        (this.secretAccessKey = n),
        (this.sessionToken = i),
        (this.service = r),
        (this.region = o),
        (this.cache = a || new Map()),
        (this.retries = c ?? 10),
        (this.initRetryMs = u || 50));
    }
    async sign(t, n) {
      if (t instanceof Request) {
        let { method: o, url: a, headers: c, body: u } = t;
        ((n = Object.assign({ method: o, url: a, headers: c }, n)),
          n.body == null &&
            c.has("Content-Type") &&
            (n.body =
              u != null && c.has("X-Amz-Content-Sha256")
                ? u
                : await t.clone().arrayBuffer()),
          (t = a));
      }
      let i = new aS(Object.assign({ url: t.toString() }, n, this, n && n.aws)),
        r = Object.assign({}, n, await i.sign());
      delete r.aws;
      try {
        return new Request(r.url.toString(), r);
      } catch (o) {
        if (o instanceof TypeError)
          return new Request(
            r.url.toString(),
            Object.assign({ duplex: "half" }, r),
          );
        throw o;
      }
    }
    async fetch(t, n) {
      for (let i = 0; i <= this.retries; i++) {
        let r = fetch(await this.sign(t, n));
        if (i === this.retries) return r;
        let o = await r;
        if (o.status < 500 && o.status !== 429) return o;
        await new Promise((a) =>
          setTimeout(a, Math.random() * this.initRetryMs * Math.pow(2, i)),
        );
      }
      throw new Error(
        "An unknown error occurred, ensure retries is not negative",
      );
    }
  },
  aS = class {
    static {
      s(this, "AwsV4Signer");
    }
    constructor({
      method: t,
      url: n,
      headers: i,
      body: r,
      accessKeyId: o,
      secretAccessKey: a,
      sessionToken: c,
      service: u,
      region: l,
      cache: d,
      datetime: p,
      signQuery: f,
      appendSessionToken: h,
      allHeaders: _,
      singleEncode: w,
    }) {
      if (n == null) throw new TypeError("url is a required option");
      if (o == null) throw new TypeError("accessKeyId is a required option");
      if (a == null)
        throw new TypeError("secretAccessKey is a required option");
      ((this.method = t || (r ? "POST" : "GET")),
        (this.url = new URL(n)),
        (this.headers = new Headers(i || {})),
        (this.body = r),
        (this.accessKeyId = o),
        (this.secretAccessKey = a),
        (this.sessionToken = c));
      let k, A;
      ((!u || !l) && ([k, A] = p2(this.url, this.headers)),
        (this.service = u || k || ""),
        (this.region = l || A || "us-east-1"),
        (this.cache = d || new Map()),
        (this.datetime =
          p || new Date().toISOString().replace(/[:-]|\.\d{3}/g, "")),
        (this.signQuery = f),
        (this.appendSessionToken = h || this.service === "iotdevicegateway"),
        this.headers.delete("Host"),
        this.service === "s3" &&
          !this.signQuery &&
          !this.headers.has("X-Amz-Content-Sha256") &&
          this.headers.set("X-Amz-Content-Sha256", "UNSIGNED-PAYLOAD"));
      let $ = this.signQuery ? this.url.searchParams : this.headers;
      if (
        ($.set("X-Amz-Date", this.datetime),
        this.sessionToken &&
          !this.appendSessionToken &&
          $.set("X-Amz-Security-Token", this.sessionToken),
        (this.signableHeaders = ["host", ...this.headers.keys()]
          .filter((E) => _ || !d2.has(E))
          .sort()),
        (this.signedHeaders = this.signableHeaders.join(";")),
        (this.canonicalHeaders = this.signableHeaders.map(
          (E) =>
            E +
            ":" +
            (E === "host"
              ? this.url.host
              : (this.headers.get(E) || "").replace(/\s+/g, " ")),
        ).join(`
`)),
        (this.credentialString = [
          this.datetime.slice(0, 8),
          this.region,
          this.service,
          "aws4_request",
        ].join("/")),
        this.signQuery &&
          (this.service === "s3" &&
            !$.has("X-Amz-Expires") &&
            $.set("X-Amz-Expires", "86400"),
          $.set("X-Amz-Algorithm", "AWS4-HMAC-SHA256"),
          $.set(
            "X-Amz-Credential",
            this.accessKeyId + "/" + this.credentialString,
          ),
          $.set("X-Amz-SignedHeaders", this.signedHeaders)),
        this.service === "s3")
      )
        try {
          this.encodedPath = decodeURIComponent(
            this.url.pathname.replace(/\+/g, " "),
          );
        } catch {
          this.encodedPath = this.url.pathname;
        }
      else this.encodedPath = this.url.pathname.replace(/\/+/g, "/");
      (w ||
        (this.encodedPath = encodeURIComponent(this.encodedPath).replace(
          /%2F/g,
          "/",
        )),
        (this.encodedPath = WE(this.encodedPath)));
      let P = new Set();
      this.encodedSearch = [...this.url.searchParams]
        .filter(([E]) => {
          if (!E) return !1;
          if (this.service === "s3") {
            if (P.has(E)) return !1;
            P.add(E);
          }
          return !0;
        })
        .map((E) => E.map((z) => WE(encodeURIComponent(z))))
        .sort(([E, z], [j, F]) =>
          E < j ? -1 : E > j ? 1 : z < F ? -1 : z > F ? 1 : 0,
        )
        .map((E) => E.join("="))
        .join("&");
    }
    async sign() {
      return (
        this.signQuery
          ? (this.url.searchParams.set(
              "X-Amz-Signature",
              await this.signature(),
            ),
            this.sessionToken &&
              this.appendSessionToken &&
              this.url.searchParams.set(
                "X-Amz-Security-Token",
                this.sessionToken,
              ))
          : this.headers.set("Authorization", await this.authHeader()),
        {
          method: this.method,
          url: this.url,
          headers: this.headers,
          body: this.body,
        }
      );
    }
    async authHeader() {
      return [
        "AWS4-HMAC-SHA256 Credential=" +
          this.accessKeyId +
          "/" +
          this.credentialString,
        "SignedHeaders=" + this.signedHeaders,
        "Signature=" + (await this.signature()),
      ].join(", ");
    }
    async signature() {
      let t = this.datetime.slice(0, 8),
        n = [this.secretAccessKey, t, this.region, this.service].join(),
        i = this.cache.get(n);
      if (!i) {
        let r = await Au("AWS4" + this.secretAccessKey, t),
          o = await Au(r, this.region),
          a = await Au(o, this.service);
        ((i = await Au(a, "aws4_request")), this.cache.set(n, i));
      }
      return iS(await Au(i, await this.stringToSign()));
    }
    async stringToSign() {
      return [
        "AWS4-HMAC-SHA256",
        this.datetime,
        this.credentialString,
        iS(await qE(await this.canonicalString())),
      ].join(`
`);
    }
    async canonicalString() {
      return [
        this.method.toUpperCase(),
        this.encodedPath,
        this.encodedSearch,
        this.canonicalHeaders +
          `
`,
        this.signedHeaders,
        await this.hexBodyHash(),
      ].join(`
`);
    }
    async hexBodyHash() {
      let t =
        this.headers.get("X-Amz-Content-Sha256") ||
        (this.service === "s3" && this.signQuery ? "UNSIGNED-PAYLOAD" : null);
      if (t == null) {
        if (
          this.body &&
          typeof this.body != "string" &&
          !("byteLength" in this.body)
        )
          throw new Error(
            "body must be a string, ArrayBuffer or ArrayBufferView, unless you include the X-Amz-Content-Sha256 header",
          );
        t = iS(await qE(this.body || ""));
      }
      return t;
    }
  };
async function Au(e, t) {
  let n = await crypto.subtle.importKey(
    "raw",
    typeof e == "string" ? oS.encode(e) : e,
    { name: "HMAC", hash: { name: "SHA-256" } },
    !1,
    ["sign"],
  );
  return crypto.subtle.sign("HMAC", n, oS.encode(t));
}
s(Au, "hmac");
async function qE(e) {
  return crypto.subtle.digest(
    "SHA-256",
    typeof e == "string" ? oS.encode(e) : e,
  );
}
s(qE, "hash");
var BE = [
  "0",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "a",
  "b",
  "c",
  "d",
  "e",
  "f",
];
function iS(e) {
  let t = new Uint8Array(e),
    n = "";
  for (let i = 0; i < t.length; i++) {
    let r = t[i];
    ((n += BE[(r >>> 4) & 15]), (n += BE[r & 15]));
  }
  return n;
}
s(iS, "buf2hex");
function WE(e) {
  return e.replace(
    /[!'()*]/g,
    (t) => "%" + t.charCodeAt(0).toString(16).toUpperCase(),
  );
}
s(WE, "encodeRfc3986");
function p2(e, t) {
  let { hostname: n, pathname: i } = e;
  if (n.endsWith(".on.aws")) {
    let c = n.match(/^[^.]{1,63}\.lambda-url\.([^.]{1,63})\.on\.aws$/);
    return c != null ? ["lambda", c[1] || ""] : ["", ""];
  }
  if (n.endsWith(".r2.cloudflarestorage.com")) return ["s3", "auto"];
  if (n.endsWith(".backblazeb2.com")) {
    let c = n.match(/^(?:[^.]{1,63}\.)?s3\.([^.]{1,63})\.backblazeb2\.com$/);
    return c != null ? ["s3", c[1] || ""] : ["", ""];
  }
  let r = n
      .replace("dualstack.", "")
      .match(/([^.]{1,63})\.(?:([^.]{0,63})\.)?amazonaws\.com(?:\.cn)?$/),
    o = (r && r[1]) || "",
    a = r && r[2];
  if (a === "us-gov") a = "us-gov-west-1";
  else if (a === "s3" || a === "s3-accelerate") ((a = "us-east-1"), (o = "s3"));
  else if (o === "iot")
    n.startsWith("iot.")
      ? (o = "execute-api")
      : n.startsWith("data.jobs.iot.")
        ? (o = "iot-jobs-data")
        : (o = i === "/mqtt" ? "iotdevicegateway" : "iotdata");
  else if (o === "autoscaling") {
    let c = (t.get("X-Amz-Target") || "").split(".")[0];
    c === "AnyScaleFrontendService"
      ? (o = "application-autoscaling")
      : c === "AnyScaleScalingPlannerFrontendService" &&
        (o = "autoscaling-plans");
  } else
    a == null && o.startsWith("s3-")
      ? ((a = o.slice(3).replace(/^fips-|^external-1/, "")), (o = "s3"))
      : o.endsWith("-fips")
        ? (o = o.slice(0, -5))
        : a && /-\d$/.test(o) && !/-\d$/.test(a) && ([o, a] = [a, o]);
  return [l2[o] || o, a || ""];
}
s(p2, "guessServiceRegion");
var Q = s((e, t = 50) => e.slice(0, t), "cap");
var sS = new TextEncoder(),
  Ka = s((e) => (e.PUBLIC_URL ?? "").replace(/\/$/, ""), "issuer"),
  cS = s((e) => !!(e.PUBLIC_URL && e.AWS_OIDC_KEY), "oidcReady"),
  HE = s((e) => JSON.parse(e.AWS_OIDC_KEY), "privateJwk");
function m2(e) {
  let t = HE(e);
  return { kty: "RSA", n: t.n, e: t.e, kid: t.kid, alg: "RS256", use: "sig" };
}
s(m2, "publicJwk");
async function VE(e, t, n = "sts.amazonaws.com", i = 300) {
  let r = HE(e),
    o = await crypto.subtle.importKey(
      "jwk",
      { ...r, alg: "RS256", ext: !0 },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      !1,
      ["sign"],
    ),
    a = Math.floor(Date.now() / 1e3),
    c = He(sS.encode(JSON.stringify({ alg: "RS256", typ: "JWT", kid: r.kid }))),
    u = He(
      sS.encode(
        JSON.stringify({
          iss: Ka(e),
          sub: t,
          aud: n,
          iat: a,
          nbf: a - 30,
          exp: a + i,
          jti: crypto.randomUUID(),
        }),
      ),
    ),
    l = await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      o,
      sS.encode(`${c}.${u}`),
    );
  return `${c}.${u}.${He(l)}`;
}
s(VE, "mintToken");
function ZE(e, t) {
  if (!cS(e)) return new Response("Not found", { status: 404 });
  let n = {
    "content-type": "application/json",
    "cache-control": "public, max-age=3600",
  };
  return t === "/.well-known/openid-configuration"
    ? new Response(
        JSON.stringify({
          issuer: Ka(e),
          jwks_uri: `${Ka(e)}/.well-known/jwks.json`,
          response_types_supported: ["id_token"],
          subject_types_supported: ["public"],
          id_token_signing_alg_values_supported: ["RS256"],
          claims_supported: ["sub", "aud", "exp", "iat", "iss"],
        }),
        { headers: n },
      )
    : t === "/.well-known/jwks.json"
      ? new Response(JSON.stringify({ keys: [m2(e)] }), { headers: n })
      : new Response("Not found", { status: 404 });
}
s(ZE, "handleWellKnown");

export { Au, BE, HE, Ka, Q, VE, WE, ZE, aS, bf, cS, d2, iS, l2, m2, oS, p2, qE, sS };
