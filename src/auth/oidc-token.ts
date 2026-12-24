const JWKS_TTL_MS = 10 * 60 * 1000;
const ASYMMETRIC = new Set(["RS256", "ES256"]);

export interface Jwk {
  kty?: string;
  kid?: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
  crv?: string;
  x?: string;
  y?: string;
}

interface JwksCacheEntry {
  fetchedAt: number;
  keys: Jwk[];
}

const jwksCache = new Map<string, JwksCacheEntry>();

export function oidcTestMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.POLICREST_TEST === "1";
}

/** HTTPS everywhere, except loopback HTTP during explicit test mode. */
export function oidcUrlAllowed(raw: string, testMode = oidcTestMode()): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol === "https:") return true;
  if (url.protocol !== "http:" || !testMode) return false;
  return url.hostname === "127.0.0.1" || url.hostname === "localhost";
}

export function clearJwksCache(): void {
  jwksCache.clear();
}

async function fetchJwks(jwksUri: string, force = false): Promise<Jwk[]> {
  const cached = jwksCache.get(jwksUri);
  if (!force && cached && Date.now() - cached.fetchedAt < JWKS_TTL_MS) return cached.keys;
  const response = await fetch(jwksUri);
  if (!response.ok) throw new Error("JWKS request failed");
  const body = (await response.json()) as { keys?: Jwk[] };
  const keys = Array.isArray(body.keys) ? body.keys : [];
  jwksCache.set(jwksUri, { fetchedAt: Date.now(), keys });
  return keys;
}

function decodePart(part: string): Uint8Array {
  return new Uint8Array(Buffer.from(part, "base64url"));
}

function parseJson(part: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, unknown>;
}

async function importVerifyKey(jwk: Jwk, alg: string): Promise<CryptoKey> {
  if (alg === "RS256") {
    return crypto.subtle.importKey(
      "jwk",
      { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
  }
  return crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, alg: "ES256", ext: true },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
}

async function signatureOk(alg: string, key: CryptoKey, signature: BufferSource, data: BufferSource): Promise<boolean> {
  if (alg === "RS256") {
    return crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, data);
  }
  return crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, signature, data);
}

export interface IdTokenClaims {
  iss?: string;
  aud?: string | string[];
  nonce?: string;
  exp?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  sub?: string;
}

export async function verifyIdToken(
  token: string,
  expected: { issuer: string; audience: string; nonce: string; jwksUri: string },
): Promise<IdTokenClaims | null> {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  let header: Record<string, unknown>;
  let claims: IdTokenClaims;
  try {
    header = parseJson(parts[0]);
    claims = parseJson(parts[1]) as IdTokenClaims;
  } catch {
    return null;
  }
  const alg = typeof header.alg === "string" ? header.alg : "";
  if (!ASYMMETRIC.has(alg)) return null;
  const kid = typeof header.kid === "string" ? header.kid : "";
  if (!kid) return null;

  const findKey = (keys: Jwk[]) => keys.find((key) => key.kid === kid && (!key.alg || key.alg === alg) && (!key.use || key.use === "sig"));
  let keys = await fetchJwks(expected.jwksUri);
  let jwk = findKey(keys);
  if (!jwk) {
    keys = await fetchJwks(expected.jwksUri, true);
    jwk = findKey(keys);
  }
  if (!jwk) return null;

  const data = Uint8Array.from(new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  const signature = Uint8Array.from(decodePart(parts[2]));
  let ok = false;
  try {
    ok = await signatureOk(alg, await importVerifyKey(jwk, alg), signature, data);
  } catch {
    return null;
  }
  if (!ok) return null;

  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (claims.nonce !== expected.nonce) return null;
  if (claims.iss !== expected.issuer) return null;
  if (!aud.includes(expected.audience)) return null;
  if ((claims.exp ?? 0) < Date.now() / 1000 - 60) return null;
  if (claims.email && claims.email_verified !== true) return null;
  return claims;
}
