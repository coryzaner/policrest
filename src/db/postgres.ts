import pg from "pg";
import { getAzureToken } from "../azure/token.js";

const ENTRA_DATABASE_RESOURCE = "https://ossrdbms-aad.database.windows.net";

const { Pool, types } = pg;

types.setTypeParser(20, (value) => {
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : value;
});
// D1 returns 0/1 for boolean expressions. Keep that shape for the recovered SQL.
types.setTypeParser(16, (value) => (value === "t" || value === "true" ? 1 : 0));

export function translateSql(sql: string): string {
  let s = sql.replaceAll(
    "datetime('now')",
    "to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')",
  );
  s = s.replaceAll(
    "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')",
    `to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
  );
  let n = 0;
  let out = "";
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'") {
      if (quoted && s[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      quoted = !quoted;
      out += c;
      continue;
    }
    if (c === "?" && !quoted) {
      n += 1;
      out += `$${n}`;
    } else out += c;
  }
  return out;
}

export interface D1Meta {
  changes: number;
  last_row_id: number;
}

export interface D1RunResult {
  success: boolean;
  meta: D1Meta;
  results: Record<string, unknown>[];
}

type Queryable = {
  query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
};

function normalize(params: unknown[]): unknown[] {
  return params.map((value) => (value === undefined ? null : value));
}

export class Statement {
  constructor(
    private db: D1Database,
    readonly sql: string,
    readonly params: unknown[] = [],
  ) {}

  bind(...params: unknown[]) {
    return new Statement(this.db, this.sql, params);
  }

  first<T = Record<string, unknown>>(): Promise<T | null> {
    return this.db.first<T>(this);
  }

  all(): Promise<D1RunResult> {
    return this.db.all(this);
  }

  run(): Promise<D1RunResult> {
    return this.db.run(this);
  }
}

export class D1Database {
  constructor(private pool: pg.Pool) {}

  prepare(sql: string) {
    return new Statement(this, sql, []);
  }

  async execOn(client: Queryable, statement: Statement, mode: "all" | "first" | "run"): Promise<D1RunResult | Record<string, unknown> | null> {
    const text = translateSql(statement.sql);
    const result = await client.query(text, normalize(statement.params));
    const changes = result.rowCount ?? 0;
    if (mode === "first") return (result.rows[0] as Record<string, unknown>) ?? null;
    return {
      success: true,
      meta: { changes, last_row_id: 0 },
      results: mode === "all" ? result.rows : [],
    };
  }

  first<T>(statement: Statement): Promise<T | null> {
    return this.execOn(this.pool, statement, "first") as Promise<T | null>;
  }

  all(statement: Statement): Promise<D1RunResult> {
    return this.execOn(this.pool, statement, "all") as Promise<D1RunResult>;
  }

  run(statement: Statement): Promise<D1RunResult> {
    return this.execOn(this.pool, statement, "run") as Promise<D1RunResult>;
  }

  async batch(statements: Statement[]): Promise<D1RunResult[]> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const results: D1RunResult[] = [];
      for (const statement of statements) {
        results.push((await this.execOn(client, statement, "run")) as D1RunResult);
      }
      await client.query("COMMIT");
      return results;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async ping(): Promise<void> {
    await this.pool.query("SELECT 1");
  }

  /** Multiple statements, no parameters. Used by migrations. */
  async execScript(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export type DatabaseAuth = "password" | "entra";

export function createPool(connectionString: string, auth: DatabaseAuth = "password") {
  if (auth !== "entra") return new Pool({ connectionString, max: 10 });
  const url = new URL(connectionString);
  const user = decodeURIComponent(url.username);
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!url.hostname || !user || !database) {
    throw new Error("Entra DATABASE_URL needs a role name, host, and database");
  }
  // A fresh token per connection. sslmode=require in the URL is not passed through;
  // rejectUnauthorized keeps the certificate check the password path gets from pg.
  return new Pool({
    host: url.hostname,
    port: Number(url.port || 5432),
    database,
    user,
    max: 10,
    ssl: { rejectUnauthorized: true },
    password: () => getAzureToken(ENTRA_DATABASE_RESOURCE),
  });
}

export function createDatabase(connectionString: string, auth: DatabaseAuth = "password") {
  return new D1Database(createPool(connectionString, auth));
}
