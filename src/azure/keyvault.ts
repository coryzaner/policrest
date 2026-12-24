import { getAzureToken } from "./token.js";

const SECRET_MAP: Record<string, string> = {
  "session-secret": "SESSION_SECRET",
  "entra-client-secret": "ENTRA_CLIENT_SECRET",
  "aws-oidc-key": "AWS_OIDC_KEY",
  "database-url": "DATABASE_URL",
  "anthropic-api-key": "ANTHROPIC_API_KEY",
  "azure-openai-api-key": "AZURE_OPENAI_API_KEY",
  "redis-url": "REDIS_URL",
};

const OPTIONAL = new Set([
  "ANTHROPIC_API_KEY",
  "AZURE_OPENAI_API_KEY",
  "REDIS_URL",
  "AWS_OIDC_KEY",
]);

/** Fill empty env vars from Key Vault. Existing env vars win. */
export async function hydrateSecretsFromKeyVault(): Promise<void> {
  const vault = process.env.AZURE_KEY_VAULT_URI || process.env.KEY_VAULT_URI;
  if (!vault) return;
  const base = vault.replace(/\/$/, "");
  let token: string;
  try {
    token = await getAzureToken("https://vault.azure.net");
  } catch (err) {
    console.error("Key Vault identity token failed", err instanceof Error ? err.message : err);
    return;
  }
  for (const [name, envName] of Object.entries(SECRET_MAP)) {
    if (process.env[envName]) continue;
    const url = `${base}/secrets/${name}?api-version=7.4`;
    const res = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
    if (res.status === 404) {
      if (!OPTIONAL.has(envName)) console.warn(`Key Vault secret ${name} was not found`);
      continue;
    }
    if (!res.ok) {
      console.error(`Key Vault read ${name} failed (${res.status})`);
      continue;
    }
    const json = (await res.json()) as { value?: string };
    if (json.value) process.env[envName] = json.value;
  }
}
