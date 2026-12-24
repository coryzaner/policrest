# Contributing

Thanks for helping improve Policrest. This document covers local setup, tests, and pull request expectations.

## Development setup

1. Install Node.js 22 or later, npm, and PostgreSQL 16.
2. Clone the repository and install dependencies:

```bash
git clone https://github.com/<GITHUB_OWNER>/policrest-azure.git
cd policrest-azure
npm ci
cp .env.example .env
```

3. Create a local test database (example):

```bash
createuser policrest --pwprompt
createdb -O policrest policrest_test
```

The default test URL is `postgres://policrest:policrest-ci-password@127.0.0.1:5432/policrest_test`. Override it with `DATABASE_URL` if needed. Do not use the default password `policrest` outside tests.

4. Run the app:

```bash
npm run dev
```

The UI is at http://127.0.0.1:24731. Copy values from `.env.example`. Leave secrets empty in git. Use placeholders such as `<AZURE_TENANT_ID>`, `<AZURE_CLIENT_ID>`, `https://policrest.example.com`, and `admin@example.com` in docs and examples.

## Tests, typecheck, and build

```bash
npm test
npm run typecheck
npm run build
```

`npm test` runs the Node test runner against `test/**/*.test.ts` and needs PostgreSQL. `npm run typecheck` is the TypeScript check; there is no separate lint script.

To build the container image:

```bash
docker build -t policrest:local .
```

CI (`.github/workflows/build.yml`) runs `npm ci`, `npm test`, `npm run build`, and `docker build`. It does not deploy and does not push images.

## Pull requests

- Branch from the default branch. Keep the change focused.
- Do not commit secrets, `.env` files, real tenant or subscription identifiers, private hostnames, or customer data. Use the placeholders in `.env.example` and the README.
- Add or update tests when you change server, auth, database, or grant-job behavior.
- Run `npm test`, `npm run typecheck`, and `npm run build` before opening the pull request.
- Describe what changed and how you verified it.
- Change the domain module under `src/` that owns the behavior (`auth`, `workspace`, `trust`, `connectors`, `scoring`, `ai`, `http`). `src/recovered/platform.js` only re-exports the Worker entry.

## Security

Do not file public issues for vulnerabilities. Follow [SECURITY.md](SECURITY.md).

## License

By contributing, you agree that your contributions are licensed under the [Apache License 2.0](LICENSE).
