# --- Build stage ---------------------------------------------------------------
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src src
RUN npm run build && npm prune --omit=dev

# --- Runtime stage -------------------------------------------------------------
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
# Run as a non-root user
RUN addgroup -S billstream && adduser -S billstream -G billstream
USER billstream
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:8080/actuator/health | grep -q '"status":"UP"' || exit 1
CMD ["node", "dist/index.js"]
