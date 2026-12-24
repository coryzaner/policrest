# syntax=docker/dockerfile:1

# Production dependencies. Manifests are bind-mounted so they never land in a layer.
FROM node:22.23.4-alpine AS deps
WORKDIR /src
RUN --mount=type=bind,source=package.json,target=package.json \
    --mount=type=bind,source=package-lock.json,target=package-lock.json \
    --mount=type=secret,id=npmrc,target=/root/.npmrc,required=false \
    --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev

# Compile TypeScript and copy the application modules plus the frontend.
FROM node:22.23.4-alpine AS build
WORKDIR /src
RUN --mount=type=bind,source=package.json,target=package.json \
    --mount=type=bind,source=package-lock.json,target=package-lock.json \
    --mount=type=secret,id=npmrc,target=/root/.npmrc,required=false \
    --mount=type=cache,target=/root/.npm \
    npm ci
COPY . .
RUN npm run build

# Runtime image: production modules, compiled output, non-root user.
FROM node:22.23.4-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PORT=24731

RUN addgroup --system --gid 1001 appgroup && \
    adduser --system --uid 1001 --ingroup appgroup appuser

COPY --from=deps --chown=appuser:appgroup /src/node_modules ./node_modules
COPY --from=build --chown=appuser:appgroup /src/dist ./dist
COPY --from=build --chown=appuser:appgroup /src/package.json ./package.json

USER appuser
EXPOSE 24731

LABEL org.opencontainers.image.title="Policrest" \
      org.opencontainers.image.description="Governance, risk, and compliance platform on Azure Container Apps"

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||24731)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["node", "dist/server.js"]
