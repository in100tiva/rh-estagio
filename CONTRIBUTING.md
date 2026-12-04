# Contributing

Thanks for helping! A few ground rules keep `rh-estagio` small, secure, and dependable.

- **Open an issue first** for anything bigger than a bug fix, so we can agree on the approach.
- **Keep the diff lean.** Avoid adding new dependencies or speculative abstractions when the Go standard library, `go.laravel.com`, or existing components already solve the problem.
- **Test what you change.** Domain logic goes in `actions/` and gets feature or unit coverage in `actions/actions_test.go`, `routes/http_test.go`, `services/services_test.go`, or `tests/feature/`. Keep tests deterministic using `client.Travel`, `FakeSocial`, and `httptest.Server`.
- **Mind the security boundaries:**
  - Every `/api/admin/*` route must stay protected by `appmiddleware.RequireAdmin`.
  - Candidate submissions must keep strict `https://` validation for GitHub, GitLab, and Bitbucket hosts and enforce the registration deadline.
  - Candidate decisions (`approved` / `rejected`) remain immutable once persisted and decoupled from Resend e-mail delivery.
  - Secrets (`APP_KEY`, `SESSION_SECRET`, `GITHUB_CLIENT_SECRET`, `RESEND_API_KEY`) and candidate PII must never be logged.
- **Style:** follow surrounding Go (`gofmt`) and React/TypeScript (`eslint`) conventions.

Run before opening a PR:

```sh
npm ci && npm run lint && npm run build
go vet ./... && go test -race -count=1 ./...
```

By contributing, you agree your contribution is licensed under the [Apache License 2.0](LICENSE).
