package feature_test

import (
	"net/http"
	"strings"
	"testing"

	"go.laravel.com/auth/social"
	"go.laravel.com/db"

	"app/actions"
	"app/tests"
)

func TestAdminAuthUnauthenticatedOAuthWhitelistRevocationAndLogout(t *testing.T) {
	client := tests.New(t)

	// Sem sessão: endpoints admin exigem autenticação e whoami retorna anônimo.
	client.GetJSON("/api/admin/candidates").
		AssertUnauthorized().
		AssertExactJSON(map[string]string{"error": actions.CodeNotAuthenticated})

	client.GetJSON("/api/admin/whoami").
		AssertOK().
		AssertExactJSON(map[string]any{
			"github_username": nil,
			"is_admin":        false,
		})

	// Conta fora da whitelist -> redireciona com auth_error e mantém sessão sem acesso admin.
	outsider := client.NewBrowser()
	outsider.FakeSocial(social.GitHub, &social.Profile{ID: "99", Nickname: "intruso"}).
		WithoutRedirects().
		Get("/auth/github/callback").
		AssertRedirect("/?auth_error=not_authorized&github_user=intruso")

	outsider.GetJSON("/api/admin/whoami").
		AssertOK().
		AssertExactJSON(map[string]any{
			"github_username": nil,
			"is_admin":        false,
		})
	outsider.GetJSON("/api/admin/candidates").
		AssertUnauthorized().
		AssertExactJSON(map[string]string{"error": actions.CodeNotAuthenticated})

	// Conta in100tiva -> autentica, redireciona '/', grava cookie HttpOnly e libera rotas admin.
	admin := client.NewBrowser()
	cb := admin.FakeSocial(social.GitHub, &social.Profile{ID: "1", Nickname: "In100tiva"}).
		WithoutRedirects().
		Get("/auth/github/callback")

	cb.AssertRedirect("/")

	var sessionCookie *http.Cookie
	for _, c := range (&http.Response{Header: cb.Header}).Cookies() {
		if strings.HasSuffix(c.Name, "_session") && c.Value != "" {
			sessionCookie = c
			break
		}
	}
	if sessionCookie == nil {
		t.Fatal("esperava cookie de sessão no callback OAuth autorizado")
	}
	if !sessionCookie.HttpOnly {
		t.Fatalf("cookie de sessão %q deve ser HttpOnly", sessionCookie.Name)
	}

	admin.GetJSON("/api/admin/whoami").
		AssertOK().
		AssertExactJSON(map[string]any{
			"github_username": "in100tiva",
			"is_admin":        true,
		})

	admin.GetJSON("/api/admin/candidates").AssertOK()
	admin.GetJSON("/api/admin/tokens").AssertOK()

	// Remoção do admin da tabela admins revoga acesso imediatamente na próxima requisição.
	if _, err := db.Table("admins").WhereEq("github_username", "in100tiva").Delete(client.Context()); err != nil {
		t.Fatalf("erro ao remover admin da tabela admins: %v", err)
	}

	admin.GetJSON("/api/admin/candidates").
		AssertForbidden().
		AssertExactJSON(map[string]string{"error": actions.CodeNotAuthorized})

	admin.GetJSON("/api/admin/whoami").
		AssertOK().
		AssertExactJSON(map[string]any{
			"github_username": nil,
			"is_admin":        false,
		})

	// Reinsere admin e valida POST /api/admin/logout -> 204 invalidando a sessão.
	if err := db.Table("admins").Insert(client.Context(), db.Values{
		"github_username": "in100tiva",
		"note":            "Restaurado no teste",
		"created_at":      client.Now().UTC(),
	}); err != nil {
		t.Fatalf("erro ao reinserir admin: %v", err)
	}

	admin2 := client.NewBrowser()
	admin2.FakeSocial(social.GitHub, &social.Profile{ID: "1", Nickname: "in100tiva"}).
		WithoutRedirects().
		Get("/auth/github/callback").
		AssertRedirect("/")

	admin2.GetJSON("/api/admin/candidates").AssertOK()
	admin2.PostJSON("/api/admin/logout", nil).AssertNoContent()

	admin2.GetJSON("/api/admin/whoami").
		AssertOK().
		AssertExactJSON(map[string]any{
			"github_username": nil,
			"is_admin":        false,
		})
	admin2.GetJSON("/api/admin/candidates").
		AssertUnauthorized().
		AssertExactJSON(map[string]string{"error": actions.CodeNotAuthenticated})
}
