package routes_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/auth/social"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/db/sqlite"
	"go.laravel.com/laraveltest"
	"go.laravel.com/middleware"
	"go.laravel.com/webtest"

	"app/bootstrap"
	"app/database/migrations"
	"app/database/seeders"
	"app/models"
	"app/routes"
	"app/services"
)

func newHTTPClient(t *testing.T, extraEnv ...map[string]string) *laraveltest.Client {
	t.Helper()

	env := map[string]string{
		"APP_ENV":              "testing",
		"APP_DEBUG":            "true",
		"APP_URL":              "http://localhost:8000",
		"DATABASE_URL":         "sqlite::memory:",
		"CACHE_STORE":          "memory",
		"SESSION_DRIVER":       "memory",
		"BROADCAST_CONNECTION": "discard",
		"QUEUE_CONNECTION":     "sync",
		"OTEL_SDK_DISABLED":    "true",
	}
	for _, m := range extraEnv {
		for k, v := range m {
			env[k] = v
		}
	}

	opts := laravel.Options{
		Routes: laravel.Routes{
			Web:      routes.Web,
			Bare:     routes.Bare,
			Channels: routes.Channels,
			Health:   "/up",
		},
		Middleware: func(m *laravel.Middleware, cfg *config.Config) {
			m.Proxies = []string{"*"}
			m.Replace(middleware.ValidateCSRFToken{Except: []string{"api/*"}})
		},
		Drivers:    []db.Driver{sqlite.Driver},
		Migrations: migrations.All,
		Seeders:    seeders.All,
		Services:   laravel.BuildServices(services.New),
	}

	return laraveltest.New(t, opts, laraveltest.Env(env), laraveltest.RefreshDatabase)
}

func decodeBody[T any](t *testing.T, res *webtest.Response) T {
	t.Helper()
	var out T
	if err := json.Unmarshal([]byte(res.Body), &out); err != nil {
		t.Fatalf("falha ao decodificar JSON %q: %v", res.Body, err)
	}
	return out
}

func TestHealthAndSPAAndAPIFallback(t *testing.T) {
	client := newHTTPClient(t)

	client.GetJSON("/healthz").AssertOK().AssertJSON(map[string]string{"status": "ok"})
	client.Get("/up").AssertOK()
	client.GetJSON("/api/version").AssertOK().AssertJSON(map[string]string{"laravel": laravel.Version})
	client.GetJSON("/api/nao-existe").AssertNotFound().AssertJSON(map[string]string{"error": "NOT_FOUND"})
	client.PostJSON("/api/nao-existe", map[string]any{}).AssertNotFound().AssertJSON(map[string]string{"error": "NOT_FOUND"})

	// Rotas SPA devolvem 200 quando public/index.html existe; rotas reservadas/extensões ausentes devolvem 404.
	client.Get("/").AssertOK().AssertSee("<!doctype html>")
	client.Get("/candidato").AssertOK().AssertSee("<!doctype html>")
	client.Get("/assets/missing.js").AssertNotFound()
	client.Get("/robots.txt").AssertNotFound()
	client.Get("/auth/unknown").AssertNotFound()
}

func TestAdminOAuthFlowAndProtectedEndpointsAndResend(t *testing.T) {
	resendSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"re_http_1"}`))
	}))
	defer resendSrv.Close()

	client := newHTTPClient(t, map[string]string{
		"RESEND_API_KEY":  "re_test_key",
		"RESEND_BASE_URL": resendSrv.URL,
	})

	// Sem sessão -> 401 e whoami false.
	client.GetJSON("/api/admin/whoami").AssertOK().AssertJSON(map[string]any{
		"github_username": nil,
		"is_admin":        false,
	})
	client.GetJSON("/api/admin/candidates").AssertUnauthorized().AssertJSON(map[string]string{"error": "NOT_AUTHENTICATED"})

	// Login negado redireciona para /.
	client.FakeSocialDenied(social.GitHub).Get("/auth/github/callback").AssertRedirect("/")

	// Usuário fora da whitelist redireciona com auth_error=not_authorized e invalida sessão.
	nonAdmin := client.FakeSocial(social.GitHub, &social.Profile{ID: "99", Nickname: "intruso"})
	nonAdmin.Get("/auth/github").AssertRedirect("https://social.fake/github/authorize")
	nonAdmin.WithoutRedirects().Get("/auth/github/callback").
		AssertRedirect("/?auth_error=not_authorized&github_user=intruso")

	// Usuário na whitelist (seed: in100tiva) autentica na sessão e acessa admin.
	adminSocial := client.FakeSocial(social.GitHub, &social.Profile{ID: "1", Nickname: "In100tiva"})
	adminSocial.WithoutRedirects().Get("/auth/github/callback").AssertRedirect("/")

	client.GetJSON("/api/admin/whoami").AssertOK().AssertJSON(map[string]any{
		"github_username": "in100tiva",
		"is_admin":        true,
	})

	// Cria token, cria em lote (incluindo string vazia preservada sem coerção nil), envia convite, revoga/restaura/deleta.
	createdRes := client.PostJSON("/api/admin/tokens", map[string]any{
		"recipient_email": "alice@example.com",
		"note":            "Turma 2026",
	}).AssertOK()
	created := decodeBody[models.CreatedTokenWithEmail](t, createdRes)
	if created.Token == "" {
		t.Fatal("esperava token criado")
	}

	bulkRes := client.PostJSON("/api/admin/tokens/bulk", map[string]any{
		"emails": []string{"", "invalido", "bob@example.com"},
		"note":   "Lote",
	}).AssertOK()
	bulk := decodeBody[[]models.BulkCreateResult](t, bulkRes)
	if len(bulk) != 3 || *bulk[0].ErrorCode != "EMPTY" || *bulk[1].ErrorCode != "INVALID_FORMAT" || bulk[2].Status != "created" {
		t.Fatalf("resultado bulk inesperado: %+v", bulk)
	}

	client.PostJSON("/api/admin/emails/send", map[string]any{
		"target_token":    created.Token,
		"recipient_email": nil,
		"kind":            "invite",
	}).AssertOK().AssertJSONPath("resend_id", "re_http_1")

	client.PostJSON("/api/admin/tokens/"+created.Token+"/revoke", nil).AssertNoContent()
	client.PostJSON("/api/admin/tokens/"+created.Token+"/restore", nil).AssertNoContent()
	client.PostJSON("/api/admin/tokens/"+created.Token+"/revoke", nil).AssertNoContent()
	client.DeleteJSON("/api/admin/tokens/" + created.Token).AssertNoContent()

	// Verifica template, atualização e audit log.
	client.GetJSON("/api/admin/email-templates/token_invite").AssertOK().AssertJSONPath("kind", "token_invite")
	client.PutJSON("/api/admin/email-templates/token_invite", map[string]any{
		"subject":   "Novo assunto ({{token}})",
		"body_text": "Corpo atualizado para {{candidate_name}}",
	}).AssertOK().AssertJSONPath("updated_by", "in100tiva")
	client.GetJSON("/api/admin/audit-log?limit=10").AssertOK()

	// Verifica SSE enviando evento inicial "connected" e encerrando no timeout curto do contexto.
	ctx, cancel := context.WithTimeout(t.Context(), 50*time.Millisecond)
	defer cancel()
	req := httptest.NewRequest(http.MethodGet, "/api/admin/events", nil).WithContext(ctx)
	sseRes := client.Do(req)
	sseRes.AssertOK()
	if !strings.Contains(sseRes.Body, "event: connected") {
		t.Fatalf("esperava evento connected no SSE, veio: %s", sseRes.Body)
	}

	// Logout encerra sessão.
	client.PostJSON("/api/admin/logout", nil).AssertNoContent()
	client.GetJSON("/api/admin/candidates").AssertUnauthorized()
}

func TestCandidateFlowDecisionResendDecoupledAndRateLimit(t *testing.T) {
	client := newHTTPClient(t)

	// Autentica admin para emitir token.
	client.FakeSocial(social.GitHub, &social.Profile{ID: "1", Nickname: "in100tiva"}).
		WithoutRedirects().Get("/auth/github/callback").AssertRedirect("/")

	createdRes := client.PostJSON("/api/admin/tokens", map[string]any{
		"recipient_email": "cand@example.com",
	}).AssertOK()
	created := decodeBody[models.CreatedTokenWithEmail](t, createdRes)

	// Candidato acessa em navegador isolado sem sessão admin.
	anon := client.NewBrowser()
	anon.PostJSON("/api/candidate/validate", map[string]any{"token": created.Token}).
		AssertOK().
		AssertJSONPath("has_profile", false)

	anon.PostJSON("/api/candidate/register", map[string]any{
		"token": created.Token,
		"name":  "João Silva",
		"age":   20,
		"phone": "(11) 98765-4321",
		"email": "cand@example.com",
	}).AssertOK()

	anon.PostJSON("/api/candidate/submit", map[string]any{
		"token": created.Token,
		"url":   "https://github.com/joao/desafio",
	}).AssertOK().AssertJSONPath("is_new", true)

	anon.PostJSON("/api/candidate/dashboard", map[string]any{"token": created.Token}).
		AssertOK().
		AssertJSONPath("profile.name", "João Silva").
		AssertJSONPath("submission.url", "https://github.com/joao/desafio")

	// Admin estende prazo, grava decisão e tenta enviar e-mail sem RESEND_API_KEY (503, decisão continua salva!).
	client.PostJSON("/api/admin/candidates/"+created.Token+"/extend-deadline", map[string]any{"days": 3}).
		AssertOK().
		AssertJSONPath("candidate_name", "João Silva")

	client.PostJSON("/api/admin/candidates/"+created.Token+"/decision", map[string]any{"decision": "approved"}).
		AssertOK().
		AssertJSONPath("decision", "approved")

	client.PostJSON("/api/admin/emails/send", map[string]any{
		"target_token": created.Token,
		"kind":         "approved",
	}).AssertStatus(http.StatusServiceUnavailable).AssertJSON(map[string]string{"error": "RESEND_NOT_CONFIGURED"})

	// Rate limit de /api/candidate/validate: 10 tentativas por minuto por IP (1 já foi usada acima).
	for range 9 {
		anon.PostJSON("/api/candidate/validate", map[string]any{"token": created.Token}).AssertOK()
	}
	rateRes := anon.PostJSON("/api/candidate/validate", map[string]any{"token": created.Token})
	rateRes.AssertTooManyRequests().AssertJSON(map[string]string{"error": "RATE_LIMITED"})
	if rateRes.Header.Get("Retry-After") == "" {
		t.Fatal("esperava header Retry-After no 429")
	}
}

func TestBootstrapProductionTrustHostsAndServiceMutability(t *testing.T) {
	opts := bootstrap.Options()
	opts.Config = laraveltest.Config()
	opts.Config.App.Env = config.Production
	opts.Config.App.URL = "https://rh.in100tiva.com"

	client := laraveltest.New(t, opts, laraveltest.RefreshDatabase)

	// Confirma mutabilidade dos campos de ResendService em testes.
	svc := services.From(client.Context())
	svc.Resend.APIKey = "re_override"
	svc.Resend.BaseURL = "http://127.0.0.1:9999"
	svc.Resend.From = "Test <test@in100tiva.com>"
	svc.Resend.AppURL = "https://preview.in100tiva.com"

	// Healthcheck e rotas devem aceitar localhost, 127.0.0.1 e o domínio de APP_URL em produção, bloqueando host forjado.
	for _, host := range []string{"localhost:8000", "127.0.0.1:8000", "rh.in100tiva.com"} {
		req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
		req.Host = host
		client.Do(req).AssertOK()
	}

	forged := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	forged.Host = "evil.example.com"
	client.Do(forged).AssertStatus(http.StatusBadRequest)
}
