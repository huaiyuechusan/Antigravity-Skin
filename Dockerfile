# syntax=docker/dockerfile:1.7

FROM node:24.11.1-bookworm-slim AS deps
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-fund --no-audit --update-notifier=false

FROM node:24.11.1-bookworm-slim AS builder
WORKDIR /app
COPY --from=deps /app/web/node_modules /app/web/node_modules
COPY README.md ./README.md
COPY assets/catalog.json ./assets/catalog.json
COPY assets/deepseek-whale/theme.json ./assets/deepseek-whale/theme.json
COPY desktop/src/theme-package.mts desktop/src/library-package.mts ./desktop/src/
COPY docs/images/project-icon.png ./docs/images/project-icon.png
COPY web ./web

ENV NEXT_TELEMETRY_DISABLED=1
ENV SITE_URL=https://skin.aigpt4.top
ENV GALLERY_ASSET_SOURCE=supabase

WORKDIR /app/web
RUN npm run build

FROM node:24.11.1-bookworm-slim AS runner
WORKDIR /app/web

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
ENV GALLERY_ASSET_SOURCE=supabase

COPY --from=builder --chown=node:node /app/web/.next/standalone /app
COPY --from=builder --chown=node:node /app/web/.next/static /app/web/.next/static
COPY --from=builder /app/web/app/fonts/OFL-*.txt /app/licenses/fonts/

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
