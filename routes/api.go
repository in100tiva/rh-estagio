package routes

import (
	"net/http"

	laravel "go.laravel.com"
	"go.laravel.com/config"
	"go.laravel.com/middleware"
	"go.laravel.com/routing"
	"go.laravel.com/web"

	"app/appmiddleware"
	"app/handlers/admin"
	"app/handlers/adminauth"
	"app/handlers/candidate"
)

// RegisterAPI monta as rotas JSON sob /api dentro do pipeline web para compartilhar sessão com o OAuth admin.
func RegisterAPI(route *routing.Router, cfg *config.Config) {
	api := route.Prefix("/api").JSON().Without(middleware.ValidateCSRFToken{})

	api.Get("/version", version)

	cand := api.Without(middleware.StartSession{}, middleware.EncryptCookies{})
	cand.Post("/candidate/validate", candidate.Validate)
	cand.Post("/candidate/register", candidate.Register)
	cand.Post("/candidate/dashboard", candidate.Dashboard)
	cand.Post("/candidate/submit", candidate.Submit)

	api.Get("/admin/whoami", adminauth.Whoami)
	api.Post("/admin/logout", adminauth.Logout)

	adm := api.Middleware(appmiddleware.RequireAdmin{})
	adm.Get("/admin/candidates", admin.Candidates)
	adm.Get("/admin/tokens", admin.TokensIndex)
	adm.Post("/admin/tokens", admin.TokensStore)
	adm.Post("/admin/tokens/bulk", admin.TokensBulk)
	adm.Post("/admin/tokens/{token}/revoke", admin.TokensRevoke)
	adm.Post("/admin/tokens/{token}/restore", admin.TokensRestore)
	adm.Delete("/admin/tokens/{token}", admin.TokensDestroy)
	adm.Post("/admin/candidates/{token}/extend-deadline", admin.ExtendDeadline)
	adm.Post("/admin/candidates/{token}/decision", admin.Decision)
	adm.Get("/admin/email-templates/{kind}", admin.TemplateShow)
	adm.Put("/admin/email-templates/{kind}", admin.TemplateUpdate)
	adm.Get("/admin/audit-log", admin.AuditIndex)
	adm.Post("/admin/emails/send", admin.SendEmail)
	adm.Get("/admin/events", admin.Events).Timeout(0)

	api.Fallback(func(*web.Request) *web.Response {
		return web.JSON(map[string]string{"error": "NOT_FOUND"}).WithStatus(http.StatusNotFound)
	})
}

func version(*web.Request) *web.Response {
	return web.JSON(map[string]string{"laravel": laravel.Version})
}
