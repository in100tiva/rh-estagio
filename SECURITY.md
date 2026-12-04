# Security

## What `rh-estagio` protects, and what it assumes

- **Dual authentication separation.**
  - **Candidates** authenticate with a pre-shared token (`CAND-XXXXXX`, alphabet without `0/O/1/I`) sent in the JSON body on cookie-less `/api/candidate/*` routes. `POST /api/candidate/validate` is rate-limited to **10 attempts/minute per IP** (`429 RATE_LIMITED`).
  - **Admins (HR)** authenticate via GitHub OAuth (`/auth/github` and `/auth/github/callback`) backed by an encrypted `HttpOnly` session cookie (with `Secure` enabled automatically when `APP_URL` starts with `https://`). Every protected request re-checks the `admins` table whitelist via `appmiddleware.RequireAdmin` (`403 NOT_AUTHORIZED` immediately if removed). There is no UI endpoint to promote or create admins.
- **Input and business-rule integrity.**
  - Repository submissions accept only `https://` URLs on `github.com`, `gitlab.com`, and `bitbucket.org`, and are rejected after the candidate's 7-day deadline (`403 DEADLINE_EXPIRED`).
  - Candidate decisions are immutable once recorded (`409 CANDIDATE_ALREADY_DECIDED` on conflicting changes) and decoupled from Resend e-mail delivery.
  - Token deletion is blocked unless the token is already revoked and has no linked candidate profile.
  - Administrative actions are appended to `audit_log` (no update/delete endpoints), and e-mail variables (`{{candidate_name}}`) are HTML-escaped before sending through Resend.
- **Reverse proxy and IP rate limiting.** `bootstrap/app.go` sets `m.Proxies = []string{"*"}` so deployments behind Docker reverse proxies (`cais`, Caddy, Nginx) can read client IPs. Ensure your edge proxy overwrites incoming `X-Forwarded-For` headers from untrusted clients so IP-based rate limits cannot be spoofed.
- **Secret and database protection.** Keep `SESSION_SECRET` / `APP_KEY`, `GITHUB_CLIENT_SECRET`, `RESEND_API_KEY`, and your database (`DATABASE_URL` or `/app/storage/database.sqlite`) private. Never expose backend credentials via `VITE_*` variables.

## Reporting a vulnerability

Please report security vulnerabilities privately through [GitHub Security Advisories](https://github.com/in100tiva/rh-estagio/security/advisories/new) instead of opening a public issue.
