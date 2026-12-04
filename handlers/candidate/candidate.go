package candidate

import (
	"errors"
	"net/http"

	"go.laravel.com/rate"
	"go.laravel.com/web"

	"app/actions"
	"app/handlers/respond"
	"app/services"
)

type tokenRequest struct {
	Token string `json:"token"`
}

type submitRequest struct {
	Token string `json:"token"`
	URL   string `json:"url"`
}

// Validate valida o token do candidato aplicando rate limit por IP (10 tentativas/minuto).
func Validate(r *web.Request) *web.Response {
	req, errResp := respond.DecodeJSON[tokenRequest](r)
	if errResp != nil {
		return errResp
	}

	if _, err := rate.Attempt(r, "candidate-validate:"+r.IP(), rate.PerMinute(10)); err != nil {
		var tooMany *rate.TooManyAttemptsError
		if errors.As(err, &tooMany) {
			res := web.JSON(map[string]string{"error": actions.CodeRateLimited}).WithStatus(http.StatusTooManyRequests)
			for key, vals := range tooMany.Header() {
				if len(vals) > 0 {
					res = res.WithHeader(key, vals[0])
				}
			}
			return res
		}
		return respond.From(r, err)
	}

	result, err := actions.ValidateToken(r, req.Token)
	if err != nil {
		return respond.From(r, err)
	}

	return web.JSON(result)
}

// Register cria o cadastro inicial do candidato e notifica o painel administrativo em tempo real.
func Register(r *web.Request) *web.Response {
	req, errResp := respond.DecodeJSON[actions.RegisterCandidateInput](r)
	if errResp != nil {
		return errResp
	}

	result, err := actions.RegisterCandidate(r, req)
	if err != nil {
		return respond.From(r, err)
	}

	if svc := services.From(r); svc != nil && svc.Events != nil {
		svc.Events.Publish("INSERT", "candidates")
	}

	return web.JSON(result)
}

// Dashboard retorna perfil e entrega atual do candidato associado ao token.
func Dashboard(r *web.Request) *web.Response {
	req, errResp := respond.DecodeJSON[tokenRequest](r)
	if errResp != nil {
		return errResp
	}

	dashboard, err := actions.GetCandidateDashboard(r, req.Token)
	if err != nil {
		return respond.From(r, err)
	}

	return web.JSON(dashboard)
}

// Submit cria ou atualiza a URL do repositório do candidato e publica o evento para o admin.
func Submit(r *web.Request) *web.Response {
	req, errResp := respond.DecodeJSON[submitRequest](r)
	if errResp != nil {
		return errResp
	}

	result, err := actions.SubmitURL(r, req.Token, req.URL)
	if err != nil {
		return respond.From(r, err)
	}

	op := "UPDATE"
	if result.IsNew {
		op = "INSERT"
	}
	if svc := services.From(r); svc != nil && svc.Events != nil {
		svc.Events.Publish(op, "submissions")
	}

	return web.JSON(result)
}
