# --- Build stage -------------------------------------------------------------
FROM node:20-alpine AS build
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# Vite bakes VITE_* env vars into the JS bundle at BUILD time, not runtime - and since it's the user's
# browser (not another container) that ends up calling this URL, it must be reachable from the host,
# e.g. http://localhost:8080 if docker-compose publishes the backend on that port, not an internal
# Docker network hostname like http://backend:8080.
ARG VITE_API_BASE_URL=http://localhost:8080
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build

# --- Runtime stage -------------------------------------------------------------
FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

# 127.0.0.1, not localhost: nginx only binds 0.0.0.0 (IPv4), but "localhost" can resolve to the IPv6
# loopback (::1) first inside the container, making the healthcheck fail with connection refused even
# though the server is actually up.
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 \
  CMD wget -qO- http://127.0.0.1:80/ >/dev/null || exit 1

CMD ["nginx", "-g", "daemon off;"]
