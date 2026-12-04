package adminauth

import (
	"errors"
	"net/url"
	"strings"

	"go.laravel.com/auth/social"
	"go.laravel.com/web"

	"app/actions"
	"app/handlers/respond"
	"app/models"
)

// Redirect inicia o fluxo OAuth com o GitHub via driver social da framework.
func Redirect(r *web.Request) *web.Response {
	return social.Redirect(r, social.GitHub)
}

// Callback valida o retorno do GitHub OAuth contra a whitelist admins e grava a sessão administrativa.
func Callback(r *web.Request) *web.Response {
	profile, err := social.User(r, social.GitHub)
	if errors.Is(err, social.ErrDenied) {
		return web.Redirect("/")
	}
	if err != nil {
		return web.Fail(err)
	}

	username := strings.ToLower(strings.TrimSpace(profile.Nickname))
	ok := false
	if username != "" {
		ok, err = actions.IsAdmin(r, username)
		if err != nil {
			return web.Fail(err)
		}
	}

	if !ok || username == "" {
		r.Session().Invalidate()
		return web.Redirect("/?auth_error=not_authorized&github_user=" + url.QueryEscape(username))
	}

	r.Session().Regenerate()
	r.Session().Put("admin_username", username)
	return web.Redirect("/")
}

// Whoami informa o usuário GitHub autenticado na sessão e revalida seu status na whitelist admins.
func Whoami(r *web.Request) *web.Response {
	rawUsername, ok := r.Session().Value[string]("admin_username")
	username := strings.ToLower(strings.TrimSpace(rawUsername))
	if !ok || username == "" {
		return web.JSON(models.WhoamiAdmin{GitHubUsername: nil, IsAdmin: false})
	}

	isAdmin, err := actions.IsAdmin(r, username)
	if err != nil {
		return respond.From(r, err)
	}
	if !isAdmin {
		r.Session().Forget("admin_username")
		return web.JSON(models.WhoamiAdmin{GitHubUsername: nil, IsAdmin: false})
	}

	return web.JSON(models.WhoamiAdmin{GitHubUsername: &username, IsAdmin: true})
}

// Logout encerra a sessão administrativa invalidando os dados de sessão e regenerando o ID.
func Logout(r *web.Request) *web.Response {
	r.Session().Invalidate()
	return web.NoContent()
}
