package routes

import (
	"go.laravel.com/config"
	"go.laravel.com/routing"

	"app/handlers/adminauth"
	"app/handlers/spa"
)

// Web registra a SPA, os endpoints de login OAuth GitHub e toda a superfície /api.
func Web(route *routing.Router, cfg *config.Config) {
	route.Get("/", spa.Show)
	route.Get("/auth/github", adminauth.Redirect)
	route.Get("/auth/github/callback", adminauth.Callback)

	RegisterAPI(route, cfg)

	route.Fallback(spa.Show)
}
