/**
 * Managed-identity tokens for Key Vault and Azure OpenAI.
 * Container Apps sets IDENTITY_ENDPOINT and IDENTITY_HEADER.
 * Falls back to the instance metadata service.
 */
const cache = new Map<string, { token: string; expires: number }>();

export async function getAzureToken(resource: string): Promise<string> {
  const hit = cache.get(resource);
  if (hit && hit.expires > Date.now() + 60_000) return hit.token;
  const token = await requestToken(resource);
  return token;
}

async function requestToken(resource: string): Promise<string> {
  const endpoint = process.env.IDENTITY_ENDPOINT || process.env.MSI_ENDPOINT;
  const header = process.env.IDENTITY_HEADER || process.env.MSI_SECRET;
  const clientId = process.env.AZURE_CLIENT_ID;
  let res: Response;
  if (endpoint && header) {
    const url = new URL(endpoint);
    url.searchParams.set("resource", resource);
    url.searchParams.set("api-version", "2019-08-01");
    if (clientId) url.searchParams.set("client_id", clientId);
    res = await fetch(url, {
      headers: { "X-IDENTITY-HEADER": header, Metadata: "true" },
      signal: AbortSignal.timeout(4_000),
    });
  } else {
    const url = new URL("http://169.254.169.254/metadata/identity/oauth2/token");
    url.searchParams.set("api-version", "2018-02-01");
    url.searchParams.set("resource", resource);
    if (clientId) url.searchParams.set("client_id", clientId);
    res = await fetch(url, { headers: { Metadata: "true" }, signal: AbortSignal.timeout(2_000) });
  }
  if (!res.ok) throw new Error(`Managed identity token failed (${res.status}) for ${resource}`);
  const json = (await res.json()) as { access_token?: string; expires_on?: string; expires_in?: string };
  if (!json.access_token) throw new Error("Managed identity response had no access_token");
  const expires = json.expires_on
    ? Number(json.expires_on) * 1000
    : Date.now() + Number(json.expires_in || 3600) * 1000;
  cache.set(resource, { token: json.access_token, expires });
  return json.access_token;
}
