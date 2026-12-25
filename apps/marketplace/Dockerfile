# Production image for the Marketplace app. Build from the REPO ROOT context:
#   docker build -f apps/marketplace/Dockerfile -t vectra-marketplace .
# (root context is required so the workspace packages in packages/* resolve.)

FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat

# ── Install & build in one builder stage (preserves workspace-nested node_modules) ──
FROM base AS builder
WORKDIR /repo
COPY package.json package-lock.json ./
COPY . .
RUN npm ci
ARG NEXT_PUBLIC_API_URL=http://localhost:8080
ARG NEXT_PUBLIC_MARKETPLACE_URL=http://localhost:3000
ARG NEXT_PUBLIC_WORKSPACES_URL=http://localhost:3001
ARG NEXT_PUBLIC_CMR_URL=http://localhost:3002
ARG NEXT_PUBLIC_COOKIE_DOMAIN=
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_MARKETPLACE_URL=$NEXT_PUBLIC_MARKETPLACE_URL
ENV NEXT_PUBLIC_WORKSPACES_URL=$NEXT_PUBLIC_WORKSPACES_URL
ENV NEXT_PUBLIC_CMR_URL=$NEXT_PUBLIC_CMR_URL
ENV NEXT_PUBLIC_COOKIE_DOMAIN=$NEXT_PUBLIC_COOKIE_DOMAIN
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build --workspace @vectra/marketplace

# ── Runner (Next standalone) ─────────────────────────────────────────────────
FROM base AS runner
ARG VERSION=unknown
LABEL org.opencontainers.image.version=$VERSION
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

# Next standalone for a monorepo emits the server under the app's path.
COPY --from=builder --chown=nextjs:nodejs /repo/apps/marketplace/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /repo/apps/marketplace/.next/static ./apps/marketplace/.next/static
COPY --from=builder --chown=nextjs:nodejs /repo/apps/marketplace/public ./apps/marketplace/public

USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
CMD ["node", "apps/marketplace/server.js"]
