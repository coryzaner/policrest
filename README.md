# Policrest

Policrest is a governance, risk, and compliance (GRC) platform. It keeps controls, evidence, audits, risks, vendors, policies, and questionnaires in one workspace, runs read-only checks against Microsoft 365, Azure, AWS, Intune, and email DNS, and can draft gap assessments with Azure OpenAI or Anthropic Claude.

This repository is the Azure Container Apps port of the original Cloudflare Worker. The Node process serves the vanilla JavaScript UI, a Fetch-compatible API recovered from that Worker, and a PostgreSQL store that speaks the D1 `prepare` / `bind` / `batch` shape.

## Architecture

```mermaid
flowchart LR
  Browser["Browser"] --> Ingress["Container Apps ingress<br/>or local HTTP :24731"]
  Ingress --> App["Node server<br/>dist/server.js"]
  App --> UI["Static UI<br/>public/"]
  App --> API["Worker API<br/>src/app/worker.js"]
  API --> PG["PostgreSQL<br/>D1-compatible wrapper"]
  API --> AI["Azure OpenAI<br/>or Anthropic Claude"]
  API --> Limit["Rate limiter<br/>memory or Redis"]
  Job["Daily Container Apps Job<br/>dist/job.js"] --> App
  App --> KV["Azure Key Vault<br/>optional secret hydration"]
  App --> Entra["Microsoft Entra ID<br/>sign-in, Graph, ARM"]
  API --> AWS["AWS via OIDC<br/>read-only role"]
```

| Piece | Role |
| --- | --- |
| `src/server.ts` | HTTP server. Turns each request into a Fetch `Request`, calls the Worker entry, writes the `Response`. |
| `src/app/worker.js` | Worker entry. Domain modules under `src/` handle auth, workspace, trust, connectors, scoring, and AI. |
| `src/db/` | PostgreSQL session, D1-compatible queries, and schema migration. |
| `src/ai/` | Azure OpenAI adapter, Anthropic client, offline rules, and rate limiter. |
| `src/job.ts` | Daily job (`17 6 * * *` UTC). Re-runs connectors and due customer assessments. |
| `src/pg-role.ts` | One-shot Container Apps job that creates the non-admin Entra database role. |
| `public/` | Browser UI, trust center, and customer assessment pages. |
| `infra/main.bicep` | Container Apps, jobs, PostgreSQL Flexible Server, Key Vault, VNet, managed identities. |

The domain modules still use SQLite `datetime('now')` and `strftime(...)`. The database wrapper rewrites those to UTC `to_char` expressions. Cloudflare `_cf_KV` is not recreated. `src/recovered/platform.js` is only a compatibility re-export of the Worker entry.

## Features

- Shared workspaces with Microsoft Entra ID sign-in, roles (`admin`, `editor`, `auditor`, `employee`), and an audit log
- Controls mapped to SOC 2, ISO/IEC 27001:2022, NIST CSF 2.0, and NIST SP 800-53 Rev. 5. CIS Controls text is not bundled; import a licensed framework pack if you have one.
- Evidence, audits, risks, vendors, policies, tasks, and an employee portal
- Trust Center and security questionnaires
- Read-only connectors: Microsoft 365 / Entra ID, Azure, AWS (OIDC, no stored keys), Intune & Defender, email DNS (SPF, DMARC, DKIM, MTA-STS)
- Customer assessments: a time-limited consent link, automated checks, score, and report
- SCIM 2.0 user provisioning at `/scim/v2`
- AI copilot and gap assessment with Azure OpenAI, Claude, an OpenAI-compatible endpoint, or offline rules
- Local first-admin sign-in and generic OpenID Connect, in addition to Microsoft Entra ID
- Browser demo workspace with fictional Northwind Analytics sample data (no server required)

Active Directory (on-prem), Splunk, and GLPI are listed in the connector catalog and are not implemented. SCIM group provisioning returns an empty list and rejects writes. Billing is out of scope for this repository.

## Quickstart

The fastest local path is Docker Compose. It publishes the app on `127.0.0.1:24731` and Postgres on `127.0.0.1:54329`.

```bash
git clone https://github.com/<GITHUB_OWNER>/policrest-azure.git
cd policrest-azure
cp .env.example .env
# set POSTGRES_PASSWORD, SESSION_SECRET (>=32 chars), and BOOTSTRAP_ADMIN_PASSWORD (>=12 chars)
docker compose up --build
```

Open http://127.0.0.1:24731 and sign in at `/auth/login` with the bootstrap admin. Entra and a Cloudflare Tunnel are optional.

Requirements for a Node process: Node.js 22+, npm, and PostgreSQL 16 for tests and the shared workspace.

```bash
cp .env.example .env
npm ci
```

Offline UI and API, no database:

```bash
npm run build
npm start
```

Open http://127.0.0.1:24731. `/healthz` is liveness. `/readyz` stays 503 until `DATABASE_URL` is set.

Local development with reload:

```bash
npm run dev
```

### Tests and build

Tests need PostgreSQL. The default URL is `postgres://policrest:policrest-ci-password@127.0.0.1:5432/policrest_test`.

```bash
npm test
npm run typecheck
npm run build
```

There is no separate lint script. `npm run typecheck` is the TypeScript check. CI also builds the container image.

### Docker

```bash
docker build -t policrest:local .
docker run --rm -p 24731:24731 policrest:local
```

The image is about 176 MB and runs as uid 1001.

`docker compose up --build` is the local quick-start. The app listens on `127.0.0.1:24731` and Postgres on `127.0.0.1:54329`. Set `POSTGRES_PASSWORD`, `SESSION_SECRET`, and `BOOTSTRAP_ADMIN_PASSWORD` in `.env` first. The server refuses the default password `policrest`.

Run the daily job once:

```bash
docker compose run --rm web node dist/job.js
```

## Configuration

Copy `.env.example` for a local HTTP process. Do not commit `.env` or real secret values. Production values belong in Key Vault or Container Apps secrets.

Sign-in stays off until all four of these are set: `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`, and `SESSION_SECRET`. `SESSION_SECRET` must be at least 32 characters. Register the Entra redirect URI as `https://<PUBLIC_URL host>/auth/callback` and the assessment redirect as `https://<PUBLIC_URL host>/assess/callback`.

| Name | Kind | Placeholder / notes |
| --- | --- | --- |
| `SESSION_SECRET` | secret | Required for sign-in. At least 32 characters. |
| `ENTRA_TENANT_ID` | config | `<AZURE_TENANT_ID>` |
| `ENTRA_CLIENT_ID` | config | `<AZURE_CLIENT_ID>` |
| `ENTRA_CLIENT_SECRET` | secret | Entra application secret. Also accepts `GRC-Azure`, the original Worker binding name. |
| `BOOTSTRAP_ADMINS` | config | Comma-separated emails, for example `admin@example.com` |
| `PUBLIC_URL` | config | `https://policrest.example.com` |
| `DATABASE_URL` | secret | Local: password URL. Azure: `postgres://policrest_app@<host>:5432/policrest?sslmode=require` with no password |
| `DATABASE_AUTH` | config | `password` locally. `entra` in Azure (managed-identity token as the password) |
| `AWS_OIDC_KEY` | secret | RSA private JWK, one JSON line, for the AWS OIDC issuer this app publishes |
| `AI_PROVIDER` | config | `azure-openai`, `claude`, or `offline` |
| `AZURE_OPENAI_ENDPOINT` | config | `https://example.openai.azure.com` |
| `AZURE_OPENAI_DEPLOYMENT` | config | Deployment name |
| `AZURE_OPENAI_API_VERSION` | config | Default `2024-10-21` |
| `AZURE_OPENAI_API_KEY` | secret, optional | Omit to use managed identity |
| `ANTHROPIC_API_KEY` | secret, optional | Required only for `AI_PROVIDER=claude` |
| `CLAUDE_MODEL`, `ANTHROPIC_BASE_URL` | config | Claude only |
| `AI_REQUIRES_SIGNIN` | config | Default on when Entra sign-in is configured |
| `AI_RATE_LIMIT`, `AI_RATE_WINDOW_SECONDS` | config | Default 10 per 60 seconds |
| `REDIS_URL` | secret, optional | Shared rate limit across replicas |
| `COOKIE_SECURE` | config | Default true (`__Host-` cookies, HSTS). `false` is local HTTP only |
| `TRUST_PROXY` | config | `true` only behind Container Apps ingress or a trusted proxy |
| `AZURE_KEY_VAULT_URI` | config | Optional direct Key Vault reads |
| `AZURE_CLIENT_ID` | config | User-assigned identity client id for Key Vault and managed identity |
| `PORT` | config | Default `24731` |

Key Vault secret names: `session-secret`, `entra-client-secret`, `aws-oidc-key`, `database-url`, `ghcr-token`, `anthropic-api-key`, `azure-openai-api-key`, `redis-url`.

## Azure deployment

CI builds the image. It does not log in to Azure or push to a registry. Deploy only after your own review.

1. Publish an image if you use GHCR. The manual **publish-ghcr** workflow logs in with the built-in `GITHUB_TOKEN` (`packages: write`, `contents: read`). It tags `ghcr.io/<GITHUB_OWNER>/policrest-azure:<40-character git sha>` and `:latest`. Pin `containerImage` to the SHA tag for a revision you can roll back.
2. Create a resource group. Supply the secure Bicep parameters: `sessionSecret`, `entraClientSecret`, `awsOidcKey`, `postgresAdminPassword`, `ghcrToken`. `sessionSecret` must be at least 32 characters. Set `entraTenantId`, `entraClientId`, `entraClientSecret`, and `sessionSecret` in the same deployment as `azureOpenAIEndpoint`.
3. Deploy `infra/main.bicep`. `azure.yaml` is the Azure Developer CLI entry (`azd up`). PostgreSQL is on a delegated subnet with public access disabled. A Container Apps job creates the Entra administrator and the non-admin role `policrest_app`. The app and the daily job are not created until that job succeeds.
4. Point the Entra app redirect URIs at the `https` origin in `PUBLIC_URL`.
5. Grant the user-assigned identity **Cognitive Services OpenAI User** on an existing Azure OpenAI account if you are not using an API key. The template does not create that account.
6. Keep replica count at 1, or set `REDIS_URL`, so the AI limit stays 10 per minute.

`ghcrToken` is a `read:packages` pull credential stored in Key Vault. It is not a publish credential.

Example parameter values (placeholders only):

```text
environmentName=policrest
containerImage=ghcr.io/<GITHUB_OWNER>/policrest-azure:<git-sha>
ghcrUsername=<GITHUB_OWNER>
publicUrl=https://policrest.example.com
entraTenantId=<AZURE_TENANT_ID>
entraClientId=<AZURE_CLIENT_ID>
bootstrapAdmins=admin@example.com
azureOpenAIEndpoint=https://example.openai.azure.com
azureOpenAIDeployment=<DEPLOYMENT_NAME>
```

## Security posture

- Session cookies use the `__Host-` prefix, `Secure`, and HSTS when `COOKIE_SECURE` is not `false`.
- `PUBLIC_URL` is the origin for OIDC redirects, CSRF, SCIM, and assessment links. Forwarded headers cannot override a configured `PUBLIC_URL`.
- `TRUST_PROXY=true` trusts only the last `X-Forwarded-For` hop. Enable it only when a trusted proxy is the sole client.
- Connector access is read-only. AWS uses OIDC web identity; the app does not store AWS access keys.
- PostgreSQL in Azure uses Entra authentication for the app role. The administrator password is break-glass only and is not mounted on the app.
- Secrets are injected from Key Vault through the user-assigned identity. The process can also read `AZURE_KEY_VAULT_URI` when an env var is still empty.
- AI calls require a session when Entra sign-in is configured (`AI_REQUIRES_SIGNIN`). Rate limits are per Entra object id when signed in, otherwise per client address.
- The runtime image runs as a non-root user.

See [SECURITY.md](SECURITY.md) for vulnerability reporting and design notes, and [CONTRIBUTING.md](CONTRIBUTING.md) for development workflow.

## Layout

- `src/app/worker.js` — Worker entry
- `src/auth/`, `src/workspace/`, `src/trust/`, `src/connectors/`, `src/scoring/`, `src/http/` — application modules
- `src/server.ts`, `src/job.ts`, `src/pg-role.ts` — HTTP server, daily job, database role grant
- `src/db/` — PostgreSQL session and migration
- `src/ai/` — Azure OpenAI adapter, Anthropic client, offline rules, rate limiter
- `public/` — frontend
- `infra/main.bicep`, `infra/wait-pg-role.sh`, `azure.yaml` — Azure Container Apps deployment
- `scripts/publish-ghcr.sh`, `.github/workflows/` — image build and optional GHCR publish
- `Dockerfile`, `compose.yaml` — local image and database

## License

[Apache-2.0](LICENSE). Third-party notices are in [NOTICE](NOTICE).
