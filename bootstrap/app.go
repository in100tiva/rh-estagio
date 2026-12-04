package bootstrap

import (
	"crypto/sha256"
	"encoding/base64"
	"net/url"
	"strings"

	laravel "go.laravel.com"
	"go.laravel.com/config"
	"go.laravel.com/db"
	"go.laravel.com/db/postgres"
	"go.laravel.com/db/sqlite"
	"go.laravel.com/middleware"

	"app/commands"
	"app/database/migrations"
	"app/database/schema"
	"app/database/seeders"
	"app/jobs"
	"app/listeners"
	"app/resources"
	"app/routes"
	"app/services"
)

// Options configura os subsistemas, rotas, middlewares e serviços da aplicação.
func Options() laravel.Options {
	return laravel.Options{
		Configure: configure,
		Routes: laravel.Routes{
			Web:      routes.Web,
			Bare:     routes.Bare,
			Channels: routes.Channels,
			Health:   "/up",
		},
		Middleware: func(m *laravel.Middleware, cfg *config.Config) {
			m.Proxies = []string{"*"}
			m.Replace(middleware.ValidateCSRFToken{Except: []string{"api/*"}})

			// Em produção, libera localhost/127.0.0.1 para healthcheck interno do container além do host de APP_URL.
			if cfg.App.Env == config.Production {
				hosts := []string{"localhost", "127.0.0.1"}
				if parsed, err := url.Parse(cfg.App.URL); err == nil {
					if host := strings.ToLower(strings.TrimSpace(parsed.Hostname())); host != "" && host != "localhost" && host != "127.0.0.1" {
						hosts = append(hosts, host, "*."+host)
					}
				}
				m.Replace(middleware.TrustHosts{Hosts: hosts})
			}
		},
		Views: resources.Views,

		Drivers:    []db.Driver{sqlite.Driver, postgres.Driver},
		Migrations: migrations.All,
		Schema:     schema.Dumps,
		Seeders:    seeders.All,

		Commands:  commands.All,
		Schedule:  commands.Schedule,
		Listeners: listeners.All,
		Jobs:      jobs.All,

		Services: laravel.BuildServices(services.New),
	}
}

func configure(cfg *config.Config, env *config.Env) {
	if cfg.Database.URL == "" && cfg.Database.Default == "" {
		cfg.Database.URL = "sqlite:storage/database.sqlite"
	}

	if cfg.App.Key == "" {
		if secret := env.String("SESSION_SECRET", ""); secret != "" {
			sum := sha256.Sum256([]byte(secret))
			cfg.App.Key = "base64:" + base64.StdEncoding.EncodeToString(sum[:])
		}
	}

	if env.String("SERVER_PORT", "") == "" {
		if port := env.Int("PORT", 0); port > 0 {
			cfg.Server.Port = port
		}
	}

	if env.String("SERVER_HOST", "") == "" && cfg.App.Env == config.Production {
		cfg.Server.Host = "0.0.0.0"
	}

	if env.String("SESSION_SECURE_COOKIE", "") == "" &&
		strings.HasPrefix(strings.ToLower(cfg.App.URL), "https://") {
		cfg.Session.Secure = config.SecureAlways
	}
}
