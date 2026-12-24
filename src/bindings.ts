import { AzureOpenAIBinding } from "./ai/azure-openai.js";
import { OpenAICompatibleBinding } from "./ai/openai-compatible.js";
import { createLimiter } from "./ai/limiter.js";
import { createAssets } from "./assets.js";
import type { D1Database } from "./db/postgres.js";
import type { AppConfig } from "./env.js";

export interface WorkerBindings {
  DB?: D1Database;
  ASSETS: ReturnType<typeof createAssets>;
  AI?: AzureOpenAIBinding | OpenAICompatibleBinding;
  AI_LIMITER: { limit(input: { key: string }): Promise<{ success: boolean }> };
  AI_PROVIDER?: string;
  AZURE_OPENAI_ENDPOINT?: string;
  AZURE_OPENAI_DEPLOYMENT?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_BASE_URL?: string;
  CLAUDE_MODEL?: string;
  WORKERS_AI_MODEL?: string;
  AI_REQUIRES_SIGNIN?: string;
  SESSION_SECRET?: string;
  ENTRA_TENANT_ID?: string;
  ENTRA_CLIENT_ID?: string;
  ENTRA_CLIENT_SECRET?: string;
  BOOTSTRAP_ADMINS?: string;
  PUBLIC_URL?: string;
  AWS_OIDC_KEY?: string;
  [key: string]: unknown;
}

export function buildBindings(config: AppConfig, db?: D1Database): WorkerBindings {
  const azureConfigured = Boolean(config.azureOpenAIEndpoint && config.azureOpenAIDeployment);
  const openaiCompat = Boolean(config.aiBaseUrl && config.aiModel && config.aiApiKey);
  const provider =
    config.aiProvider ||
    (openaiCompat ? "openai" : azureConfigured ? "azure-openai" : "offline");
  return {
    DB: db,
    ASSETS: createAssets(),
    AI:
      provider === "openai" && openaiCompat
        ? new OpenAICompatibleBinding(config.aiBaseUrl!, config.aiModel!, config.aiApiKey!)
        : provider !== "offline" && provider !== "claude" && azureConfigured
          ? new AzureOpenAIBinding({
              endpoint: config.azureOpenAIEndpoint!,
              deployment: config.azureOpenAIDeployment!,
              apiVersion: config.azureOpenAIApiVersion,
              apiKey: config.azureOpenAIApiKey,
            })
          : undefined,
    AI_LIMITER: createLimiter({
      redisUrl: config.redisUrl,
      limit: config.aiRateLimit,
      windowSeconds: config.aiRateWindowSeconds,
    }),
    AI_PROVIDER: provider,
    AZURE_OPENAI_ENDPOINT: config.azureOpenAIEndpoint,
    AZURE_OPENAI_DEPLOYMENT: config.azureOpenAIDeployment,
    ANTHROPIC_API_KEY: config.anthropicApiKey,
    ANTHROPIC_BASE_URL: config.anthropicBaseUrl,
    CLAUDE_MODEL: config.claudeModel,
    WORKERS_AI_MODEL: config.workersAiModel,
    AI_REQUIRES_SIGNIN: config.aiRequiresSignin,
    SESSION_SECRET: config.sessionSecret,
    ENTRA_TENANT_ID: config.entraTenantId,
    ENTRA_CLIENT_ID: config.entraClientId,
    ENTRA_CLIENT_SECRET: config.entraClientSecret,
    "GRC-Azure": config.entraClientSecret,
    BOOTSTRAP_ADMINS: config.bootstrapAdmins,
    PUBLIC_URL: config.publicUrl,
    AWS_OIDC_KEY: config.awsOidcKey,
    LOCAL_AUTH: config.localAuth ? "true" : "false",
    OIDC_ISSUER: config.oidcIssuer,
    OIDC_CLIENT_ID: config.oidcClientId,
    OIDC_CLIENT_SECRET: config.oidcClientSecret,
    AI_BASE_URL: config.aiBaseUrl,
    AI_MODEL: config.aiModel,
  };
}
