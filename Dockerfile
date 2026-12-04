# syntax=docker/dockerfile:1

FROM node:22-alpine AS frontend
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html vite.config.ts tailwind.config.js postcss.config.js tsconfig.json tsconfig.app.json tsconfig.node.json ./
COPY src ./src
COPY public/favicon.svg ./public/favicon.svg

RUN npm run build

FROM golang:1.27-alpine AS backend
WORKDIR /src

COPY go.mod go.sum ./
RUN go mod download

COPY main.go ./
COPY actions ./actions
COPY appmiddleware ./appmiddleware
COPY bootstrap ./bootstrap
COPY commands ./commands
COPY database ./database
COPY handlers ./handlers
COPY jobs ./jobs
COPY listeners ./listeners
COPY models ./models
COPY resources ./resources
COPY routes ./routes
COPY services ./services

RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/app .

FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata \
    && adduser -D -H -u 10001 appuser

WORKDIR /app

COPY --from=backend /out/app ./app
COPY --from=frontend /app/public ./public
COPY resources/views ./resources/views
COPY storage ./storage

RUN mkdir -p storage/app/private storage/app/public storage/framework/sessions storage/logs \
    && chown -R appuser:appuser /app/storage

USER appuser

ENV APP_ENV=production \
    APP_DEBUG=false \
    SERVER_HOST=0.0.0.0 \
    SERVER_PORT=8080 \
    PORT=8080 \
    APP_BASE_PATH=/app

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- "http://127.0.0.1:${PORT:-8080}/healthz" >/dev/null || exit 1

CMD ["/bin/sh", "-c", "./app migrate --force && exec ./app"]
