FROM node:22-alpine AS base
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json* ./
RUN npm ci

FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1

# Gate de CI no proprio build: typecheck + testes rodam ANTES do bundle.
# Se qualquer um falhar, o build quebra e o container anterior continua no ar.
# Escape hatch: SKIP_VERIFY=true (build_args no docker-compose.yml).
ARG SKIP_VERIFY=false
RUN if [ "$SKIP_VERIFY" = "true" ]; then \
      echo "SKIP_VERIFY=true: gate de verificacao pulado neste build."; \
    else \
      echo "Gate de verificacao: typecheck + testes"; \
      npm run typecheck && npm test; \
    fi

RUN npm run build

FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/db ./db

USER nextjs
EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

CMD ["sh", "-c", "node db/run-migrations.mjs && exec node server.js"]
