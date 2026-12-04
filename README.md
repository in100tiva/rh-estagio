<div align="center">

# rh-estagio

**Self-hosted internship & technical hiring platform in a single Laravel for Go + React binary — no external BaaS required.**

[Português](README.pt-BR.md) · [Deploy with Docker](#deploy-with-docker-cais--vps) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md)

<img src="docs/preview.png" alt="rh-estagio: login screen, candidate dashboard, and admin panel" width="100%">

</div>

`rh-estagio` runs your entire technical hiring flow in one compiled Go binary powered by [**Laravel for Go**](https://go.laravel.com) (`v0.1.2`) and a **React 19 + TypeScript + Tailwind CSS** SPA. Candidates log in with pre-shared tokens, submit Git repositories under a 7-day deadline, and track decisions; HR reviewers authenticate with GitHub OAuth, manage tokens, inspect submissions in real time, and trigger Resend e-mails.

It stores data in embedded **SQLite** (`storage/database.sqlite`, zero CGO) out of the box, or switches to **PostgreSQL** by setting `DATABASE_URL`.

## What it does

- **Dual authentication:** pre-shared candidate tokens (`CAND-XXXXXX`, unambiguous alphabet without `0/O/1/I`, `10 req/min/IP` rate limit on validation) paired with cookie-less `/api/candidate/*` endpoints; HR admins authenticate via GitHub OAuth (`/auth/github`) with an `HttpOnly` session cookie verified continuously against the `admins` whitelist (seeded with `in100tiva`, zero admin-promotion UI).
- **Enforced hiring rules:** automatic `registered_at + 7d` deadline (extendable per candidate), strict `https://` URL validation restricted to `github.com`, `gitlab.com`, and `bitbucket.org`, immutable candidate decisions (`409 CANDIDATE_ALREADY_DECIDED` on conflicting changes, idempotent on repeats), and conditional token deletion (`revoked = true` and zero linked candidates).
- **Decoupled Resend e-mails:** editable templates (`token_invite`, `result_approved`, `result_rejected`) with `{{token}}`, `{{app_url}}`, `{{deadline}}` (formatted in BRT / `America/Sao_Paulo`), and HTML-escaped `{{candidate_name}}`. Decisions persist even if e-mail delivery fails (`503 RESEND_NOT_CONFIGURED`), allowing safe retries.
- **Live admin panel (SSE) & append-only audit:** real-time updates streamed over `/api/admin/events` (`EventSource` + 400ms debounced refresh) alongside an immutable `audit_log` trail.

## Screenshots

| Login screen | Candidate dashboard | Admin panel |
| :---: | :---: | :---: |
| <img src="docs/screenshots/login.png" alt="Candidate token login and GitHub HR sign-in" width="240"> | <img src="docs/screenshots/candidate.png" alt="Candidate dashboard with 7-day countdown, briefing, and repo submission" width="240"> | <img src="docs/screenshots/admin.png" alt="HR admin panel with real-time SSE status, metrics, and candidate list" width="240"> |

## How it works

```
React 19 SPA (public/) ──REST JSON + EventSource──▶ Laravel for Go (routes/web.go)
   │                                                       │
   ├── Candidate: JSON token (CAND-XXXXXX) ────────────────┼──▶ actions/* (business rules)
   │                                                       │       ├── SQLite (default) or Postgres
   └── Admin (HR): /auth/github ──▶ HttpOnly cookie ───────┼──▶ services/*
                                                                   ├── EventHub (SSE /api/admin/events)
                                                                   └── Resend HTTP API (transactional e-mail)
```

## Run locally

Prerequisites: **Go 1.27+** and **Node.js 22+**.

1. Copy `.env.example` to `.env` and fill in `SESSION_SECRET` (or `APP_KEY`) plus GitHub OAuth / Resend keys if testing integrations:

   ```sh
   cp .env.example .env
   ```

2. Build the frontend assets into `public/`:

   ```sh
   npm ci
   npm run build
   ```

3. Run migrations (this also applies the idempotent seed) and start the server:

   ```sh
   go run . migrate --force
   go run .
   ```

4. Optional frontend HMR during development (`vite.config.ts` proxies `/api`, `/auth`, and `/healthz` to `http://127.0.0.1:8000`):

   ```sh
   npm run dev
   ```

## Environment variables

Based on [`.env.example`](.env.example):

| Variable | Default / Example | Purpose |
|---|---|---|
| `APP_NAME` | `"Estágio 2026"` | Application name (also derives the session cookie name) |
| `APP_ENV` | `local` / `production` | Runtime environment (`production` activates `TrustHosts` from `APP_URL`, `localhost`, `127.0.0.1`) |
| `APP_DEBUG` | `true` / `false` | Detailed diagnostics (keep `false` in production) |
| `APP_URL` | `http://127.0.0.1:8000` | Public base URL (e-mail links, OAuth callback, and auto `Secure` session cookies on `https://`) |
| `APP_KEY` | `base64:...` | Session/cookie encryption key (alternative: `SESSION_SECRET`) |
| `SESSION_SECRET` | — | Derives `APP_KEY` via SHA-256 in `bootstrap/app.go` when `APP_KEY` is empty |
| `DATABASE_URL` | `sqlite:storage/database.sqlite` | SQLite DSN (default) or `postgres://user:pass@host:5432/db?sslmode=require` |
| `GITHUB_CLIENT_ID` | — | GitHub OAuth App Client ID (callback: `<APP_URL>/auth/github/callback`) |
| `GITHUB_CLIENT_SECRET` | — | GitHub OAuth App Client Secret |
| `RESEND_API_KEY` | — | Resend API key (optional in dev; when empty, sends return `503 RESEND_NOT_CONFIGURED`) |
| `RESEND_FROM` | `"RH In100tiva <rh@in100tiva.com>"` | Verified Resend sender address |
| `VITE_APP_URL` | `https://rh.in100tiva.com` | Public URL displayed in admin e-mail template previews |

## Deploy with Docker (`cais` / VPS)

The multi-stage [`Dockerfile`](Dockerfile) builds the SPA (`node:22-alpine`), compiles a static Go binary (`golang:1.27-alpine`, `CGO_ENABLED=0`), and runs on `alpine:3.21` as non-root `appuser` with a `/healthz` check, automatically running `./app migrate --force` before booting on port `8080` (or `PORT`).

```sh
docker build -t rh-estagio:latest .

docker run -d \
  --name rh-estagio \
  --restart unless-stopped \
  -p 8080:8080 \
  -v rh_estagio_storage:/app/storage \
  -e APP_ENV=production \
  -e APP_DEBUG=false \
  -e APP_URL=https://rh.in100tiva.com \
  -e SESSION_SECRET="change-to-a-long-random-secret" \
  -e DATABASE_URL=sqlite:/app/storage/database.sqlite \
  -e GITHUB_CLIENT_ID="your_client_id" \
  -e GITHUB_CLIENT_SECRET="your_client_secret" \
  -e RESEND_API_KEY="re_..." \
  -e RESEND_FROM="RH In100tiva <rh@in100tiva.com>" \
  rh-estagio:latest
```

Notes for production:
- Point your GitHub OAuth App **Authorization callback URL** to `https://rh.in100tiva.com/auth/github/callback`.
- Because `bootstrap/app.go` sets `m.Proxies = []string{"*"}`, ensure your reverse proxy (`cais`, Caddy, Nginx) strips/overwrites client-supplied `X-Forwarded-For` headers so IP rate limiting cannot be spoofed.
- See [SECURITY.md](SECURITY.md) for the security model and [`.github/qa/checklist.md`](.github/qa/checklist.md) for the review checklist.

## Tests

```sh
# Build SPA assets (HTTP tests verify public/index.html serving)
npm ci && npm run lint && npm run build

# Full Go test suite with race detector (in-memory SQLite + RefreshDatabase)
go vet ./...
go test -race -count=1 -v ./...
```

Coverage across `actions/`, `services/`, `routes/`, and `tests/feature/` verifies token states, IP rate limiting with time travel (`client.Travel`), 7-day deadlines + admin extension, GitHub OAuth whitelist & immediate revocation, immutable/idempotent decisions, conditional token deletion, decoupled Resend delivery + XSS escaping, append-only `audit_log`, and real-time SSE streaming.

## License

Licensed under the [Apache License 2.0](LICENSE).
