# =============================================================================
# RANDOMIZER ONLINE - Authoritative Game Server Dockerfile
# Build from monorepo root:
#   docker build -f server/Dockerfile -t randomizer-online-server .
# =============================================================================

# --- Stage 1: Build @game/shared and @game/server ---
FROM node:22-alpine AS builder
WORKDIR /app

# Copy workspace manifests first for optimal Docker layer caching
COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/tsconfig.json ./shared/
COPY server/package.json server/tsconfig.json ./server/
COPY client/package.json ./client/

RUN npm ci

# Copy TypeScript sources and build shared -> server
COPY shared/src ./shared/src
COPY server/src ./server/src

RUN npm run build:shared && npm run build -w @game/server

# --- Stage 2: Minimal production runtime ---
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3001

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY client/package.json ./client/

RUN npm ci --omit=dev -w @game/shared -w @game/server && npm cache clean --force

COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/server/dist ./server/dist

USER node
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/health || exit 1

CMD ["node", "server/dist/index.js"]
