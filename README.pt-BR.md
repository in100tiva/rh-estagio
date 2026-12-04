<div align="center">

# rh-estagio

**Plataforma self-hosted para processo seletivo técnico em um único binário Laravel for Go + React — sem dependência de BaaS externo.**

[English](README.md) · [Deploy com Docker](#deploy-com-docker-cais--vps) · [Segurança](SECURITY.md) · [Contribuir](CONTRIBUTING.md)

<img src="docs/preview.png" alt="rh-estagio: tela de login, painel do candidato e painel administrativo" width="100%">

</div>

O `rh-estagio` executa todo o fluxo de seleção de estágio em um único binário Go construído com [**Laravel for Go**](https://go.laravel.com) (`v0.1.2`) e SPA em **React 19 + TypeScript + Tailwind CSS**. Candidatos acessam com token pré-compartilhado, enviam o repositório do desafio dentro do prazo de 7 dias e acompanham o resultado; o RH entra via GitHub OAuth, gerencia convites, acompanha entregas em tempo real e dispara e-mails pelo Resend.

Por padrão persiste em **SQLite** embarcado (`storage/database.sqlite`, sem CGO) e alterna para **PostgreSQL** apenas configurando `DATABASE_URL`.

## O que entrega

- **Autenticação dual:** candidatos usam tokens `CAND-XXXXXX` (alfabeto sem `0/O/1/I`, rate limit de `10 tentativas/minuto por IP` na validação) em rotas `/api/candidate/*` sem sessão; admins do RH entram via GitHub OAuth (`/auth/github`) com cookie de sessão `HttpOnly` e validação contínua na whitelist `admins` (seed inicial `in100tiva`, sem UI de criação de admin).
- **Regras de negócio blindadas:** prazo automático `registered_at + 7d` (extensível por candidato), validação estrita de URLs `https://` apenas em `github.com`, `gitlab.com` e `bitbucket.org`, decisão imutável após gravada (`409 CANDIDATE_ALREADY_DECIDED` ao tentar trocar; idempotente ao repetir) e exclusão de token permitida somente se `revoked = true` e sem candidato vinculado.
- **E-mails desacoplados via Resend:** templates editáveis (`token_invite`, `result_approved`, `result_rejected`) com `{{token}}`, `{{app_url}}`, `{{deadline}}` (em `America/Sao_Paulo` / BRT) e `{{candidate_name}}` escapado em HTML. A decisão é salva mesmo se o provedor falhar (`503 RESEND_NOT_CONFIGURED`), permitindo reenvio seguro.
- **Painel em tempo real (SSE) e auditoria:** eventos ao vivo em `GET /api/admin/events` (`EventSource` + debounce de 400ms) e trilha `audit_log` append-only.

## Capturas de tela

| Tela de login | Painel do candidato | Painel administrativo |
| :---: | :---: | :---: |
| <img src="docs/screenshots/login.png" alt="Login por token do candidato e acesso administrativo via GitHub" width="240"> | <img src="docs/screenshots/candidate.png" alt="Painel do candidato com contagem regressiva de 7 dias, desafio e entrega" width="240"> | <img src="docs/screenshots/admin.png" alt="Painel administrativo do RH com status SSE ao vivo, métricas e candidatos" width="240"> |

## Como funciona

```
SPA React 19 (public/) ──REST JSON + EventSource──▶ Laravel for Go (routes/web.go)
   │                                                      │
   ├── Candidato: token JSON (CAND-XXXXXX) ───────────────┼──▶ actions/* (regras de negócio)
   │                                                      │       ├── SQLite (padrão) ou Postgres
   └── Admin (RH): /auth/github ──▶ cookie HttpOnly ──────┼──▶ services/*
                                                                  ├── EventHub (SSE /api/admin/events)
                                                                  └── Resend HTTP API (e-mails)
```

## Desenvolvimento local

Pré-requisitos: **Go 1.27+** e **Node.js 22+**.

1. Copie `.env.example` para `.env` e preencha `SESSION_SECRET` (ou `APP_KEY`) e as chaves GitHub OAuth / Resend:

   ```sh
   cp .env.example .env
   ```

2. Compile o frontend em `public/`:

   ```sh
   npm ci
   npm run build
   ```

3. Rode as migrations (que já aplicam o seed idempotente) e inicie o servidor:

   ```sh
   go run . migrate --force
   go run .
   ```

4. Opcional: HMR do frontend em desenvolvimento (`vite.config.ts` faz proxy de `/api`, `/auth` e `/healthz` para `http://127.0.0.1:8000`):

   ```sh
   npm run dev
   ```

## Variáveis de ambiente

Baseadas em [`.env.example`](.env.example):

| Variável | Padrão / Exemplo | Descrição |
|---|---|---|
| `APP_NAME` | `"Estágio 2026"` | Nome da aplicação (também deriva o nome do cookie de sessão) |
| `APP_ENV` | `local` / `production` | Ambiente (`production` ativa `TrustHosts` usando `APP_URL`, `localhost` e `127.0.0.1`) |
| `APP_DEBUG` | `true` / `false` | Detalhes de diagnóstico (manter `false` em produção) |
| `APP_URL` | `http://127.0.0.1:8000` | URL pública base (links de e-mail, callback OAuth e cookie `Secure` automático em `https://`) |
| `APP_KEY` | `base64:...` | Chave de criptografia da sessão/cookies (alternativa: `SESSION_SECRET`) |
| `SESSION_SECRET` | — | Deriva `APP_KEY` via SHA-256 em `bootstrap/app.go` quando `APP_KEY` estiver vazio |
| `DATABASE_URL` | `sqlite:storage/database.sqlite` | DSN SQLite (padrão) ou `postgres://usuario:senha@host:5432/banco?sslmode=require` |
| `GITHUB_CLIENT_ID` | — | Client ID do GitHub OAuth App (callback: `<APP_URL>/auth/github/callback`) |
| `GITHUB_CLIENT_SECRET` | — | Client Secret do GitHub OAuth App |
| `RESEND_API_KEY` | — | Chave da API do Resend (opcional em dev; vazia retorna `503 RESEND_NOT_CONFIGURED`) |
| `RESEND_FROM` | `"RH In100tiva <rh@in100tiva.com>"` | Remetente verificado no Resend |
| `VITE_APP_URL` | `https://rh.in100tiva.com` | URL pública exibida no preview dos templates de e-mail |

## Deploy com Docker (`cais` / VPS)

O [`Dockerfile`](Dockerfile) multi-stage compila o frontend (`node:22-alpine`), gera o binário Go estático (`golang:1.27-alpine`, `CGO_ENABLED=0`) e executa em `alpine:3.21` como usuário não-root `appuser` com `HEALTHCHECK /healthz`, rodando `./app migrate --force` antes de subir na porta `8080` (ou `PORT`).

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
  -e SESSION_SECRET="troque-por-um-segredo-aleatorio-longo" \
  -e DATABASE_URL=sqlite:/app/storage/database.sqlite \
  -e GITHUB_CLIENT_ID="seu_client_id" \
  -e GITHUB_CLIENT_SECRET="seu_client_secret" \
  -e RESEND_API_KEY="re_..." \
  -e RESEND_FROM="RH In100tiva <rh@in100tiva.com>" \
  rh-estagio:latest
```

Pontos de atenção em produção:
- Configure a **Authorization callback URL** no GitHub OAuth App para `https://rh.in100tiva.com/auth/github/callback`.
- Como `bootstrap/app.go` define `m.Proxies = []string{"*"}`, garanta que o proxy reverso (`cais`, Caddy, Nginx) sobrescreva o header `X-Forwarded-For` vindo do cliente para evitar burla do rate limit por IP.
- Consulte [`SECURITY.md`](SECURITY.md) e [`.github/qa/checklist.md`](.github/qa/checklist.md).

## Testes

```sh
# Compila o frontend (testes HTTP verificam public/index.html)
npm ci && npm run lint && npm run build

# Suíte completa Go com race detector (SQLite em memória + RefreshDatabase)
go vet ./...
go test -race -count=1 -v ./...
```

A suíte em `actions/`, `services/`, `routes/` e `tests/feature/` cobre validação e estados de token, rate limit por IP com viagem no tempo (`client.Travel`), deadline de 7 dias e extensão, OAuth GitHub + whitelist e revogação imediata, decisão imutável/idempotente, exclusão condicional de tokens, envio Resend desacoplado + escape contra XSS, `audit_log` append-only e streaming SSE em `/api/admin/events`.

## Licença

Distribuído sob a licença [Apache License 2.0](LICENSE).
