# Policrest final pre-deploy re-review

Reviewed `e6dd307` (Move the Postgres role grant into a Container Apps job) on top of the FIX verdict recorded at `aa3d356`. That verdict had one must-fix: the role grant ran in `snet-jobs` with no outbound path, so it could not reach Azure Resource Manager or PyPI. This commit removes that subnet and runs the grant as a Container Apps job.

Nothing was deployed, no image was built or pushed, and no workflow was run. `npm test` passed 16 tests. `npm run build` completed and emitted `dist/pg-role.js`. `bicep build infra/main.bicep` with Bicep CLI 0.49.2 completed. The compiled template has no `0.0.0.0` rule, no NAT gateway, no Container Instances subnet, and no `subnetIds`.

## The four earlier blockers stay closed

- `PUBLIC_URL` is the origin for the Entra redirect, logout, CSRF, SCIM, and assessment links. The Container App sets it to the https hostname and sets `TRUST_PROXY=true`. A forwarded scheme does not replace a `PUBLIC_URL` that parses.
- With Entra sign-in configured, `AI_REQUIRES_SIGNIN` returns 401 for Azure OpenAI and Claude before a model client is called. Bicep sets the flag to `true`. `@minLength(32)` on `sessionSecret` (`infra/main.bicep:49`) rejects a shorter secret.
- Rate limits use the Entra object id for a signed-in call and the last `X-Forwarded-For` hop for an anonymous call. A client-supplied `cf-connecting-ip` is dropped.
- PostgreSQL stays on the delegated subnet with `publicNetworkAccess: Disabled` (`infra/main.bicep:280`). The app URL is `postgres://policrest_app@<host>:5432/policrest?sslmode=require` and `DATABASE_AUTH=entra`. The administrator password is only `administratorLoginPassword`.

## Must-fix is closed

`pgjob-<name>` is a manual Container Apps job in the same environment as the app (`infra/main.bicep:322`). That environment has platform egress to Azure Resource Manager and a VNet route to the private server. The container command is `node dist/pg-role.js`. The client is the `pg` package locked at 8.23.1. `src/pg-role.ts` does not install anything. `infra/pg-role.sh` is gone. `snet-jobs` is gone.

`src/pg-role.ts:16` creates the role with `pgaadauth_create_principal_with_oid($1, $2, 'service', false, false)`. If the new role is superuser, can create databases, can create roles, or is a member of `azure_pg_admin`, the job exits and the app is not created. Identifiers are checked before they are interpolated into `GRANT`.

`ds-<name>-pg-wait` (`infra/main.bicep:381`) has no `containerSettings` and no subnet, so the deployment-script service hosts it outside this VNet. `infra/wait-pg-role.sh` logs in with the user-assigned identity and only calls `az containerapp job start` and `az containerapp job execution show`. It returns success only when the execution status is `Succeeded`. The Container App and the daily job depend on that script (`infra/main.bicep:477` and `infra/main.bicep:513`).

### Identity scope

| Workload | Identity | What that identity can do |
| --- | --- | --- |
| Container App `ca-<name>` | `id-<name>` only (`infra/main.bicep:476`) | Key Vault Secrets User on this vault. Connects to Postgres as `policrest_app`. |
| Daily job | `id-<name>` only (`infra/main.bicep:512`) | Same as the app. |
| Grant job `pgjob-<name>` | `id-<name>-pgadmin` only (`infra/main.bicep:325`) | Contributor on this Postgres server, Secrets User on the `ghcr-token` secret only, Contributor on this job. Runs the grant. |
| Waiter `ds-<name>-pg-wait` | `id-<name>-pgadmin` (`infra/main.bicep:385`) | Same identity as the grant job. The process is not given a database host, URL, or password. |

The pgadmin identity is not attached to the app or the daily job. The waiter's environment is `JOB_NAME`, `ADMIN_CLIENT_ID`, the subscription id, and the resource group (`infra/main.bicep:398`). It has no route to the private Postgres port. The script does not open a database connection and does not install a client.

The waiter borrows the pgadmin identity so it can start the job. That identity is Contributor on the server because the grant job has to create the Entra administrator, and after the grant it is that administrator. The waiter process does not use a database token. Narrow or remove those two Contributor assignments after the first successful login as `policrest_app`, before anyone else can assign this identity.

## Verdict

### (a) First Azure deploy

CLEAR

Deploy with these conditions:

- Set `entraTenantId`, `entraClientId`, `entraClientSecret`, and a `sessionSecret` of at least 32 characters in the same deployment as `azureOpenAIEndpoint`. Bicep enforces the secret length. It does not reject empty Entra ids. With those ids empty, sign-in stays off and `/api/ai/*` is anonymous.
- Register the Entra redirect URIs on the `https` origin in `PUBLIC_URL`.
- Pass `containerImage` as a git SHA tag. The template default is still `:latest` (`infra/main.bicep:14`).
- Keep this environment to this app and the two jobs. A second app that can open port 24731 can still choose the last `X-Forwarded-For` hop while `TRUST_PROXY=true`.

These can stay for this boot, and they are the same residuals as the last review: password authentication on the server for a VNet-only break-glass login, Key Vault's public endpoint with purge protection on, and the pgadmin Contributor assignments above. Turn password authentication off after the Entra app role has logged in. Add a Key Vault private endpoint before the vault holds more than this trial. The customer-consent item from the first review (`src/recovered/platform.js:6088`, Graph `.default`) still has to land before the first external assessment link.

### (b) Self-hosted Docker and a Cloudflare Tunnel lab

CLEAR

`compose.yaml` is the right shape for that lab. Port 24731 is `expose` only (`compose.yaml:37`), `COOKIE_SECURE=true`, `DATABASE_AUTH=password`, and `TRUST_PROXY=true` with the comment that cloudflared has to be the only client. The image does not need Key Vault, a managed identity, or the delegated subnet for this run.

Before starting it:

- Replace `PUBLIC_URL` (`compose.yaml:47`). The file ships with `https://policrest.example.com`. Until that is the real tunnel hostname, the Entra redirect and the CSRF check use the placeholder.
- Run cloudflared on this compose network and point it at `http://web:24731`. It has to forward the visitor's `X-Forwarded-For` unchanged. The server ignores `CF-Connecting-IP`.
- Do not publish 24731 on the host. With `TRUST_PROXY=true`, a client that can open that port chooses the last forwarded hop.
- Leave `DATABASE_AUTH` as `password`. `entra` calls the Azure metadata endpoint.
- Postgres is published on `127.0.0.1`'s host port 54329 with the local password (`compose.yaml:17`). That is the lab admin path. Do not reuse that password in Azure, and do not expose the host port beyond the machine you are sitting at.

`docker compose up` does not start cloudflared. The README says to run it separately.
