package health

import (
	"net/http"

	"go.laravel.com/db"
	"go.laravel.com/web"
)

// Show verifica a conectividade com o banco de dados para probes de saúde da plataforma.
func Show(r *web.Request) *web.Response {
	if _, err := db.SelectOne[int](r, "select 1"); err != nil {
		return web.JSON(map[string]string{"status": "error"}).WithStatus(http.StatusServiceUnavailable)
	}
	return web.JSON(map[string]string{"status": "ok"})
}
