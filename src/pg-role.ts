/**
 * One-shot grant for the Container Apps job `pgjob-<name>`.
 * Uses the `pg` package already locked in package-lock.json (8.23.1). Nothing is installed at runtime.
 * The job identity is the Entra administrator, not the app. The role it creates is not an administrator.
 */
import pg from "pg";
import { getAzureToken } from "./azure/token.js";

const IDENT = /^[a-z_][a-z0-9_]{0,62}$/;
const GUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const SERVER = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const ENTRA_DATABASE_RESOURCE = "https://ossrdbms-aad.database.windows.net";
const ARM_RESOURCE = "https://management.azure.com/";

/** isAdmin is the fourth argument and stays false. object type is service. */
export const CREATE_ROLE_SQL =
  "SELECT pg_catalog.pgaadauth_create_principal_with_oid($1, $2, 'service', false, false)";

export interface GrantConfig {
  role: string;
  oid: string;
  database: string;
  host: string;
  server: string;
  adminName: string;
  adminId: string;
  subscriptionId: string;
  resourceGroup: string;
  tenantId: string;
}

export class AdminRoleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AdminRoleError";
  }
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim() ?? "";
  if (!value) throw new Error(`${name} is required`);
  return value;
}

export function readGrantConfig(env: NodeJS.ProcessEnv = process.env): GrantConfig {
  const role = required(env, "APP_ROLE");
  const database = required(env, "PGDATABASE");
  const oid = required(env, "APP_PRINCIPAL_ID");
  const adminId = required(env, "ADMIN_PRINCIPAL_ID");
  const subscriptionId = required(env, "AZURE_SUBSCRIPTION_ID");
  const tenantId = required(env, "AZURE_TENANT_ID");
  const server = required(env, "PGSERVER");
  const host = required(env, "PGHOST");
  const adminName = required(env, "ADMIN_NAME");
  const resourceGroup = required(env, "AZURE_RESOURCE_GROUP");
  if (!IDENT.test(role) || !IDENT.test(database)) {
    throw new Error("APP_ROLE or PGDATABASE is not a safe identifier");
  }
  if (!GUID.test(oid) || !GUID.test(adminId) || !GUID.test(subscriptionId) || !GUID.test(tenantId)) {
    throw new Error("a principal, subscription, or tenant id is not a guid");
  }
  if (!SERVER.test(server)) throw new Error("PGSERVER is not a safe server name");
  if (host.length > 253 || /[\s/\\]/.test(host)) throw new Error("PGHOST is not a safe host");
  if (adminName.length > 120 || /[\r\n]/.test(adminName)) throw new Error("ADMIN_NAME is not a safe name");
  if (resourceGroup.length > 90 || resourceGroup.includes("/")) throw new Error("AZURE_RESOURCE_GROUP is not a safe name");
  return { role, oid, database, host, server, adminName, adminId, subscriptionId, resourceGroup, tenantId };
}

export function isTrueFlag(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  const text = String(value ?? "").toLowerCase();
  return text === "t" || text === "true" || text === "1";
}

/** True when the role is superuser, can create databases or roles, or is an Azure admin. */
export function hasAdminPower(flags: readonly unknown[], member: unknown): boolean {
  return flags.some(isTrueFlag) || isTrueFlag(member);
}

export function safeMessage(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  return text.replace(/Bearer\s+\S+/gi, "Bearer [redacted]").slice(0, 300);
}

async function ensureAdmin(config: GrantConfig): Promise<void> {
  const token = await getAzureToken(ARM_RESOURCE);
  const url =
    `https://management.azure.com/subscriptions/${config.subscriptionId}` +
    `/resourceGroups/${encodeURIComponent(config.resourceGroup)}` +
    `/providers/Microsoft.DBforPostgreSQL/flexibleServers/${config.server}` +
    `/administrators/${config.adminId}?api-version=2024-08-01`;
  const res = await fetch(url, {
    method: "PUT",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      properties: {
        principalType: "ServicePrincipal",
        principalName: config.adminName,
        tenantId: config.tenantId,
      },
    }),
  });
  const detail = (await res.text()).slice(0, 300);
  if (res.status !== 200 && res.status !== 201 && res.status !== 202) {
    throw new Error(`entra admin create failed (${res.status}): ${detail}`);
  }
}

async function withClient<T>(config: GrantConfig, database: string, fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({
    host: config.host,
    port: 5432,
    database,
    user: config.adminName,
    ssl: { rejectUnauthorized: true },
    password: () => getAzureToken(ENTRA_DATABASE_RESOURCE),
  });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function ensureRole(config: GrantConfig): Promise<void> {
  await withClient(config, "postgres", async (client) => {
    const existing = await client.query("SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = $1", [config.role]);
    if (existing.rows.length === 0) {
      try {
        await client.query(CREATE_ROLE_SQL, [config.role, config.oid]);
      } catch (err) {
        if (!/already exists/i.test(safeMessage(err))) throw err;
      }
    }
    const flags = await client.query(
      "SELECT rolsuper, rolcreatedb, rolcreaterole FROM pg_catalog.pg_roles WHERE rolname = $1",
      [config.role],
    );
    const member = await client.query("SELECT pg_has_role($1, 'azure_pg_admin', 'member') AS member", [config.role]);
    const row = flags.rows[0] as Record<string, unknown> | undefined;
    const membership = (member.rows[0] as Record<string, unknown> | undefined)?.member;
    if (!row || member.rows.length === 0) throw new Error("role row not visible yet");
    if (hasAdminPower([row.rolsuper, row.rolcreatedb, row.rolcreaterole], membership)) {
      throw new AdminRoleError(`${config.role} is not a least-privilege role`);
    }
    await client.query(`GRANT CONNECT ON DATABASE ${config.database} TO ${config.role}`);
  });

  await withClient(config, config.database, async (client) => {
    const { role } = config;
    await client.query(`GRANT USAGE, CREATE ON SCHEMA public TO ${role}`);
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${role}`);
    await client.query(`GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO ${role}`);
    await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${role}`);
    await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO ${role}`);
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function grantAppRole(config: GrantConfig, attempts = 40, waitMs = 10_000): Promise<void> {
  let last = "not attempted";
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      await ensureAdmin(config);
      await ensureRole(config);
      console.log(`granted ${config.role} on ${config.database}`);
      return;
    } catch (err) {
      if (err instanceof AdminRoleError) throw err;
      last = safeMessage(err);
      console.log(`postgres role not ready (${attempt}): ${last}`);
      if (attempt < attempts) await delay(waitMs);
    }
  }
  throw new Error(`could not grant ${config.role}: ${last}`);
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("pg-role.js") || entry.endsWith("pg-role.ts")) {
  grantAppRole(readGrantConfig()).catch((err) => {
    console.error(safeMessage(err));
    process.exit(1);
  });
}
