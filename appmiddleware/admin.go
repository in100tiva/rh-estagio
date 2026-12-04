package appmiddleware

import (
	"context"
	"net/http"
	"strings"

	"go.laravel.com/web"

	"app/actions"
	"app/handlers/respond"
)

type adminUsernameKey struct{}

// RequireAdmin garante que a sessão pertença a um usuário GitHub autenticado e presente em admins.
type RequireAdmin struct{}

// Handle valida a sessão administrativa, reconsulta a whitelist no banco e injeta o username no contexto.
func (RequireAdmin) Handle(r *web.Request, next web.Next) *web.Response {
	if !r.HasSession() {
		return web.JSON(map[string]string{"error": actions.CodeNotAuthenticated}).WithStatus(http.StatusUnauthorized)
	}

	rawUsername, ok := r.Session().Value[string]("admin_username")
	username := strings.ToLower(strings.TrimSpace(rawUsername))
	if !ok || username == "" {
		return web.JSON(map[string]string{"error": actions.CodeNotAuthenticated}).WithStatus(http.StatusUnauthorized)
	}

	isAdmin, err := actions.IsAdmin(r, username)
	if err != nil {
		return respond.From(r, err)
	}
	if !isAdmin {
		return web.JSON(map[string]string{"error": actions.CodeNotAuthorized}).WithStatus(http.StatusForbidden)
	}

	ctx := context.WithValue(r.Context(), adminUsernameKey{}, username)
	return next(r.WithContext(ctx))
}

// AdminUsername retorna o username GitHub do administrador autenticado no contexto da requisição.
func AdminUsername(ctx context.Context) string {
	username, _ := ctx.Value(adminUsernameKey{}).(string)
	return username
}
