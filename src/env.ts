export interface AppConfig {
  port: number;
  databaseUrl?: string;
  publicUrl?: string;
  cookieSecure: boolean;
  sessionSecret?: string;
  entraTenantId?: string;
  entraClientId?: string;
  entraClientSecret?: string;
  bootstrapAdmins?: string;
  aiProvider?: string;
  aiRequiresSignin?: string;
  aiRateLimit: number;
  aiRateWindowSeconds: number;
  redisUrl?: string;
  azureOpenAIEndpoint?: string;
  azureOpenAIDeployment?: string;
  azureOpenAIApiVersion?: string;
  azureOpenAIApiKey?: string;
  anthropicApiKey?: string;
  anthropicBaseUrl?: string;
  claudeModel?: string;
  workersAiModel?: string;
  aiBaseUrl?: string;
  aiModel?: string;
  aiApiKey?: string;
  awsOidcKey?: string;
  localAuth?: boolean;
  bootstrapAdminEmail?: string;
  bootstrapAdminPassword?: string;
  oidcIssuer?: string;
  oidcClientId?: string;
  oidcClientSecret?: string;
  /** Trust the last X-Forwarded-For / X-Forwarded-Proto / X-Forwarded-Host hop. */
  trustProxy?: boolean;
  /** entra: password is a managed-identity token for Azure Database for PostgreSQL. */
  databaseAuth?: "password" | "entra";
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const provider = env.AI_PROVIDER?.trim();
  return {
    port: Number(env.PORT || 24731),
    databaseUrl: env.DATABASE_URL || undefined,
    publicUrl: env.PUBLIC_URL || undefined,
    cookieSecure: env.COOKIE_SECURE !== "false",
    sessionSecret: env.SESSION_SECRET || undefined,
    entraTenantId: env.ENTRA_TENANT_ID || undefined,
    entraClientId: env.ENTRA_CLIENT_ID || undefined,
    entraClientSecret: env.ENTRA_CLIENT_SECRET || env["GRC-Azure"] || undefined,
    bootstrapAdmins: env.BOOTSTRAP_ADMINS || undefined,
    aiProvider: provider || undefined,
    aiRequiresSignin: env.AI_REQUIRES_SIGNIN || undefined,
    aiRateLimit: Number(env.AI_RATE_LIMIT || 10),
    aiRateWindowSeconds: Number(env.AI_RATE_WINDOW_SECONDS || 60),
    redisUrl: env.REDIS_URL || undefined,
    azureOpenAIEndpoint: env.AZURE_OPENAI_ENDPOINT || undefined,
    azureOpenAIDeployment: env.AZURE_OPENAI_DEPLOYMENT || undefined,
    azureOpenAIApiVersion: env.AZURE_OPENAI_API_VERSION || "2024-10-21",
    azureOpenAIApiKey: env.AZURE_OPENAI_API_KEY || undefined,
    anthropicApiKey: env.ANTHROPIC_API_KEY || undefined,
    anthropicBaseUrl: env.ANTHROPIC_BASE_URL || undefined,
    claudeModel: env.CLAUDE_MODEL || undefined,
    workersAiModel: env.WORKERS_AI_MODEL || undefined,
    awsOidcKey: env.AWS_OIDC_KEY || undefined,
    aiBaseUrl: env.AI_BASE_URL || undefined,
    aiModel: env.AI_MODEL || undefined,
    aiApiKey: env.AI_API_KEY || undefined,
    localAuth: env.LOCAL_AUTH === "true",
    bootstrapAdminEmail: env.BOOTSTRAP_ADMIN_EMAIL || undefined,
    bootstrapAdminPassword: env.BOOTSTRAP_ADMIN_PASSWORD || undefined,
    oidcIssuer: env.OIDC_ISSUER || undefined,
    oidcClientId: env.OIDC_CLIENT_ID || undefined,
    oidcClientSecret: env.OIDC_CLIENT_SECRET || undefined,
    trustProxy: env.TRUST_PROXY === "true",
    databaseAuth: env.DATABASE_AUTH === "entra" ? "entra" : "password",
  };
}
