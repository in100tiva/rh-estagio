package spa

import (
	"net/http"
	"os"
	"path"
	"strings"

	"go.laravel.com/config"
	"go.laravel.com/web"
)

// Show entrega o bundle SPA em public/index.html para navegação do frontend e responde 404 para rotas reservadas ou estáticas ausentes.
func Show(r *web.Request) *web.Response {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		return web.Abort(http.StatusNotFound)
	}

	p := path.Clean("/" + r.URL.Path)
	if p == "/api" || strings.HasPrefix(p, "/api/") ||
		p == "/auth" || strings.HasPrefix(p, "/auth/") ||
		p == "/assets" || strings.HasPrefix(p, "/assets/") ||
		p == "/healthz" || strings.HasPrefix(p, "/healthz/") ||
		path.Ext(path.Base(p)) != "" {
		return web.Abort(http.StatusNotFound)
	}

	indexPath := config.From(r).App.PublicPath("index.html")
	info, err := os.Stat(indexPath)
	if err != nil || info.IsDir() {
		return web.Abort(http.StatusNotFound)
	}

	return web.File("public/index.html")
}
