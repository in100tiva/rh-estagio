package respond

import (
	"errors"
	"fmt"
	"log/slog"
	"net/http"

	"go.laravel.com/db"
	"go.laravel.com/web"

	"app/actions"
)

// Error converte erros de domínio, ausência de registro ou falhas internas em respostas JSON padronizadas.
func Error(err error) *web.Response {
	var domainErr *actions.DomainError
	if errors.As(err, &domainErr) {
		return web.JSON(map[string]string{"error": domainErr.Code}).WithStatus(domainErr.StatusCode())
	}

	if db.IsNotFound(err) {
		return web.JSON(map[string]string{"error": "NOT_FOUND"}).WithStatus(http.StatusNotFound)
	}

	slog.Error("erro interno inesperado no handler", "type", fmt.Sprintf("%T", err))
	return web.JSON(map[string]string{"error": "INTERNAL_ERROR"}).WithStatus(http.StatusInternalServerError)
}

// From registra falhas internas 5xx no contexto da requisição (sem expor PII) antes de serializar o erro JSON.
func From(r *web.Request, err error) *web.Response {
	var domainErr *actions.DomainError
	if !errors.As(err, &domainErr) && !db.IsNotFound(err) && r != nil {
		r.Report(err)
	}
	return Error(err)
}

// DecodeJSON lê e decodifica o corpo JSON preservando strings vazias (sem coerção para nil) e limites de rota.
func DecodeJSON[T any](r *web.Request) (T, *web.Response) {
	var dst T
	peek, err := r.PeekBody(1)
	if err != nil {
		return dst, web.Fail(err)
	}
	if len(peek) == 0 {
		return dst, nil
	}

	dst, err = r.JSON[T]()
	if err != nil {
		if webErr, ok := errors.AsType[*web.Error](err); ok && webErr.Status == http.StatusRequestEntityTooLarge {
			return dst, web.Fail(err)
		}
		return dst, web.JSON(map[string]string{"error": "INVALID_JSON"}).WithStatus(http.StatusBadRequest)
	}

	return dst, nil
}
