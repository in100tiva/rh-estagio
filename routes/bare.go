package routes

import (
	"go.laravel.com/config"
	"go.laravel.com/routing"

	"app/handlers/health"
)

// Bare registra endpoints de infraestrutura que operam sem sessão nem proteção CSRF.
func Bare(route *routing.Router, cfg *config.Config) {
	route.Get("/healthz", health.Show)
}
