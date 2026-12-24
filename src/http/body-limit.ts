export const MAX_BODY_BYTES = 96 * 1024;
export const WORKSPACE_BODY_BYTES = 2 * 1024 * 1024;

export function bodyLimitFor(pathname: string, method: string): number {
  if (pathname === "/api/workspace" && (method === "PUT" || method === "POST")) return WORKSPACE_BODY_BYTES;
  return MAX_BODY_BYTES;
}

export function contentLengthExceeds(headers: Headers | { get(name: string): string | null }, limit = MAX_BODY_BYTES): boolean {
  const raw = headers.get("content-length");
  if (!raw) return false;
  const length = Number(raw);
  return Number.isFinite(length) && length > limit;
}

export async function readLimitedText(request: Request, limit = MAX_BODY_BYTES): Promise<string | Response> {
  if (contentLengthExceeds(request.headers, limit)) {
    return Response.json({ error: "Request too large" }, { status: 413 });
  }
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return Response.json({ error: "Request too large" }, { status: 413 });
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}
