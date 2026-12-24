# Security policy

## Supported versions

Security fixes land on the default branch. Tagged releases, when published, will note which versions still receive fixes.

## Reporting a vulnerability

Report suspected vulnerabilities privately. Do not open a public GitHub issue for a security problem.

Use **GitHub Private Vulnerability Reporting** on this repository. Do not send vulnerability details to a public issue or a personal mailbox.

Include:

- A description of the issue and the affected component
- Steps to reproduce, or a proof of concept that stays within your own deployment
- Impact you observed
- Any suggested fix, if you have one

You should receive an acknowledgement within five business days. Please give the maintainers a reasonable window to investigate and ship a fix before any public disclosure.

Do not include production secrets, customer data, or live tenant identifiers in the report.

## Security design notes

These notes describe the intended posture of this codebase. They are not a certification.

### Authentication and sessions

Microsoft Entra ID sign-in turns on only when `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`, and a `SESSION_SECRET` of at least 32 characters are all set. Session and OIDC cookies are signed with `SESSION_SECRET`. With `COOKIE_SECURE` left at the default, cookies use the `__Host-` prefix, the `Secure` flag, and HSTS.

`PUBLIC_URL` is the canonical origin for the Entra redirect, logout, CSRF check, SCIM, and assessment links. A forwarded scheme or host does not replace a `PUBLIC_URL` that parses.

### Request origin and client address

`TRUST_PROXY=true` is for Container Apps ingress or another proxy that is the only client of the process. The rate-limit address is the last `X-Forwarded-For` hop. A client-supplied `CF-Connecting-IP` is dropped. Leave `TRUST_PROXY` unset when the process is reached directly.

### Data stores and identity

Azure PostgreSQL sits on a delegated subnet with public network access disabled. The application connects as the non-admin role `policrest_app` with an Entra token (`DATABASE_AUTH=entra`). The server administrator password is break-glass only and is not given to the app.

The one-shot grant job creates that role as a service principal with `pgaadauth_create_principal_with_oid(..., 'service', false, false)`. If the new role is superuser, can create databases, can create roles, or is a member of `azure_pg_admin`, the job exits and the app is not created.

### Secrets

Do not commit `.env` files, tokens, private keys, or connection strings. Production secrets belong in Key Vault and are mounted as Container Apps secrets through the user-assigned identity. Optional Key Vault hydration fills empty environment variables from `session-secret`, `entra-client-secret`, `aws-oidc-key`, `database-url`, `anthropic-api-key`, `azure-openai-api-key`, and `redis-url`.

The GHCR pull token (`ghcr-token`) is a `read:packages` credential. Image publish uses the workflow `GITHUB_TOKEN`, not that pull token.

### Connectors and assessments

Connectors request read-only Microsoft Graph, Azure Resource Manager, and AWS permissions. AWS access uses OIDC web identity; long-lived AWS keys are not stored. Customer assessments use a time-limited link and Microsoft's consent screen. Assessment Graph calls use application permissions granted by the customer administrator.

### AI

When Entra sign-in is configured, Azure OpenAI and Claude return 401 until there is a session, unless `AI_REQUIRES_SIGNIN=false`. The default rate limit is 10 calls per 60 seconds. Signed-in calls are limited per Entra object id. Anonymous calls are limited per the client address described above. Set `REDIS_URL` before raising replica count above 1.

### Runtime

The container image runs as uid 1001. `/healthz` is unauthenticated liveness. `/readyz` checks the database.

### Residual items for operators

- Key Vault is created with a public endpoint and purge protection. Add a private endpoint before the vault holds more than bootstrap secrets.
- PostgreSQL password authentication stays enabled so the server administrator can still sign in from inside the VNet. Turn it off after the Entra app role has logged in.
- The grant-job identity is Contributor on the PostgreSQL server so it can create the Entra administrator. Narrow or remove that assignment after the first successful login as `policrest_app`.
- Customer assessment consent currently requests Graph `.default`. Review that scope before sending assessment links outside a trusted tenant.
