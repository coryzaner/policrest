import { configFromEnv } from "./env.js";
import { hydrateSecretsFromKeyVault } from "./azure/keyvault.js";
import { runScheduled } from "./server.js";

await hydrateSecretsFromKeyVault();
await runScheduled(configFromEnv());
