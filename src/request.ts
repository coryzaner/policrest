import net from "node:net";

/** Node lowercases incoming header names. Tests may pass either. */
export interface HeaderSource {
  [name: string]: string | string[] | undefined;
}

export interface RequestTrust {
  /** When set, this origin is used for every absolute URL. Forwarded headers cannot override it. */
  publicUrl?: string;
  /** Honor the last X-Forwarded-* hop. Set only when the peer is the Container Apps ingress. */
  trustProxy: boolean;
}

const HOST_RE =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*|\[[0-9a-f:.]+])(?::[0-9]{1,5})?$/i;

export function headerValues(headers: HeaderSource, name: string): string[] {
  const value = headers[name.toLowerCase()] ?? headers[name];
  if (value == null) return [];
  const raw = Array.isArray(value) ? value.join(",") : value;
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

export function normalizeIp(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  let value = raw.trim();
  if (value.startsWith("[")) {
    const end = value.indexOf("]");
    if (end < 2) return undefined;
    value = value.slice(1, end);
  } else {
    const colon = value.lastIndexOf(":");
    // IPv4:port. An IPv6 address has more than one colon and is handled above.
    if (colon > 0 && value.indexOf(":") === colon) {
      const host = value.slice(0, colon);
      if (net.isIP(host) === 4) value = host;
    }
  }
  if (value.toLowerCase().startsWith("::ffff:")) {
    const mapped = value.slice("::ffff:".length);
    if (net.isIP(mapped) === 4) value = mapped;
  }
  return net.isIP(value) ? value : undefined;
}

function validHost(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const host = value.trim();
  if (!HOST_RE.test(host)) return undefined;
  const portText = host.startsWith("[") ? /\]:(\d+)$/.exec(host)?.[1] : host.includes(":") ? host.slice(host.lastIndexOf(":") + 1) : undefined;
  if (portText !== undefined) {
    const port = Number(portText);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return undefined;
  }
  return host;
}

function directHost(headers: HeaderSource): string {
  return validHost(headerValues(headers, "host")[0]) ?? "127.0.0.1";
}

/** The ingress appends its own value. Earlier hops are whatever the client sent. */
function lastHop(headers: HeaderSource, name: string): string | undefined {
  const values = headerValues(headers, name);
  return values.length ? values[values.length - 1] : undefined;
}

function forwardedProto(headers: HeaderSource): "http" | "https" {
  const proto = lastHop(headers, "x-forwarded-proto")?.toLowerCase();
  return proto === "https" || proto === "http" ? proto : "http";
}

export function requestOrigin(headers: HeaderSource, trust: RequestTrust): string {
  if (trust.publicUrl) {
    try {
      const url = new URL(trust.publicUrl);
      if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    } catch {
      // A bad PUBLIC_URL must not throw on the request path. Fall through.
    }
  }
  const proto = trust.trustProxy ? forwardedProto(headers) : "http";
  const forwarded = trust.trustProxy ? validHost(lastHop(headers, "x-forwarded-host")) : undefined;
  const host = forwarded ?? directHost(headers);
  return `${proto}://${host}`;
}

export function absoluteRequestUrl(url: string | undefined, headers: HeaderSource, trust: RequestTrust): string {
  const path = url && url.startsWith("/") && !url.startsWith("//") ? url : "/";
  return `${requestOrigin(headers, trust)}${path}`;
}

/**
 * Client address for rate limits.
 * Behind Container Apps, the real client is the last X-Forwarded-For hop (the one ingress appended).
 * A direct connection ignores forwarded headers, including a client-supplied cf-connecting-ip.
 */
export function clientIp(headers: HeaderSource, remoteAddress: string | undefined, trustProxy: boolean): string {
  if (trustProxy) {
    const ip = normalizeIp(lastHop(headers, "x-forwarded-for"));
    if (ip) return ip;
  }
  return normalizeIp(remoteAddress) ?? "unknown";
}
