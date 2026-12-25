# Production image for the Workspaces app. Build from the REPO ROOT context:
#   docker build -f apps/workspaces/Dockerfile -t vectra-workspaces .

FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat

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
RUN npm run build --workspace @vectra/workspaces

FROM base AS runner
ARG VERSION=unknown
LABEL org.opencontainers.image.version=$VERSION
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /repo/apps/workspaces/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /repo/apps/workspaces/.next/static ./apps/workspaces/.next/static
COPY --from=builder --chown=nextjs:nodejs /repo/apps/workspaces/public ./apps/workspaces/public

USER nextjs
EXPOSE 3001
ENV PORT=3001
ENV HOSTNAME="0.0.0.0"
CMD ["node", "apps/workspaces/server.js"]
