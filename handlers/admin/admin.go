package admin

import (
	"strconv"
	"strings"

	"go.laravel.com/web"

	"app/actions"
	"app/appmiddleware"
	"app/handlers/respond"
	"app/services"
)

type createTokenRequest struct {
	RecipientEmail string `json:"recipient_email"`
	Note           string `json:"note"`
}

type bulkTokensRequest struct {
	Emails []string `json:"emails"`
	Note   string   `json:"note"`
}

type extendDeadlineRequest struct {
	Days int `json:"days"`
}

type decisionRequest struct {
	Decision string `json:"decision"`
}

type updateTemplateRequest struct {
	Subject  string `json:"subject"`
	BodyText string `json:"body_text"`
}

// Candidates lista todos os candidatos cadastrados com token e entrega associada.
func Candidates(r *web.Request) *web.Response {
	rows, err := actions.ListCandidatesAdmin(r)
	if err != nil {
		return respond.From(r, err)
	}
	return web.JSON(rows)
}

// TokensIndex lista todos os tokens de candidato emitidos e seus respectivos usos.
func TokensIndex(r *web.Request) *web.Response {
	rows, err := actions.ListTokensAdmin(r)
	if err != nil {
		return respond.From(r, err)
	}
	return web.JSON(rows)
}

// TokensStore emite um novo token vinculado a um e-mail sem convite ativo.
func TokensStore(r *web.Request) *web.Response {
	req, errResp := respond.DecodeJSON[createTokenRequest](r)
	if errResp != nil {
		return errResp
	}

	created, err := actions.CreateCandidateToken(r, appmiddleware.AdminUsername(r), req.RecipientEmail, req.Note)
	if err != nil {
		return respond.From(r, err)
	}

	publishEvents(r,
		services.DashboardEvent{Operation: "INSERT", Table: "tokens"},
		services.DashboardEvent{Operation: "INSERT", Table: "audit_log"},
	)

	return web.JSON(created)
}

// TokensBulk cria convites individuais para um lote de e-mails.
func TokensBulk(r *web.Request) *web.Response {
	req, errResp := respond.DecodeJSON[bulkTokensRequest](r)
	if errResp != nil {
		return errResp
	}

	results, err := actions.BulkCreateCandidateTokens(r, appmiddleware.AdminUsername(r), req.Emails, req.Note)
	if err != nil {
		return respond.From(r, err)
	}

	publishEvents(r,
		services.DashboardEvent{Operation: "INSERT", Table: "tokens"},
		services.DashboardEvent{Operation: "INSERT", Table: "audit_log"},
	)

	return web.JSON(results)
}

// TokensRevoke revoga um token de candidato ativo.
func TokensRevoke(r *web.Request) *web.Response {
	if err := actions.RevokeCandidateToken(r, appmiddleware.AdminUsername(r), r.PathValue("token")); err != nil {
		return respond.From(r, err)
	}

	publishEvents(r,
		services.DashboardEvent{Operation: "UPDATE", Table: "tokens"},
		services.DashboardEvent{Operation: "INSERT", Table: "audit_log"},
	)

	return web.NoContent()
}

// TokensRestore reativa um token previamente revogado.
func TokensRestore(r *web.Request) *web.Response {
	if err := actions.RestoreCandidateToken(r, appmiddleware.AdminUsername(r), r.PathValue("token")); err != nil {
		return respond.From(r, err)
	}

	publishEvents(r,
		services.DashboardEvent{Operation: "UPDATE", Table: "tokens"},
		services.DashboardEvent{Operation: "INSERT", Table: "audit_log"},
	)

	return web.NoContent()
}

// TokensDestroy remove definitivamente um token revogado sem candidato associado.
func TokensDestroy(r *web.Request) *web.Response {
	if err := actions.DeleteCandidateToken(r, appmiddleware.AdminUsername(r), r.PathValue("token")); err != nil {
		return respond.From(r, err)
	}

	publishEvents(r,
		services.DashboardEvent{Operation: "DELETE", Table: "tokens"},
		services.DashboardEvent{Operation: "INSERT", Table: "audit_log"},
	)

	return web.NoContent()
}

// ExtendDeadline estende o prazo de entrega do candidato em 1..60 dias.
func ExtendDeadline(r *web.Request) *web.Response {
	req, errResp := respond.DecodeJSON[extendDeadlineRequest](r)
	if errResp != nil {
		return errResp
	}

	res, err := actions.ExtendDeadlineAdmin(r, appmiddleware.AdminUsername(r), r.PathValue("token"), req.Days)
	if err != nil {
		return respond.From(r, err)
	}

	publishEvents(r,
		services.DashboardEvent{Operation: "UPDATE", Table: "candidates"},
		services.DashboardEvent{Operation: "INSERT", Table: "audit_log"},
	)

	return web.JSON(res)
}

// Decision registra a decisão final imutável (approved/rejected) de um candidato.
func Decision(r *web.Request) *web.Response {
	req, errResp := respond.DecodeJSON[decisionRequest](r)
	if errResp != nil {
		return errResp
	}

	res, changed, err := actions.SetCandidateDecision(r, appmiddleware.AdminUsername(r), r.PathValue("token"), req.Decision)
	if err != nil {
		return respond.From(r, err)
	}

	if changed {
		publishEvents(r,
			services.DashboardEvent{Operation: "UPDATE", Table: "candidates"},
			services.DashboardEvent{Operation: "INSERT", Table: "audit_log"},
		)
	}

	return web.JSON(res)
}

// TemplateShow retorna o template de e-mail solicitado pelo kind.
func TemplateShow(r *web.Request) *web.Response {
	tmpl, err := actions.GetEmailTemplate(r, r.PathValue("kind"))
	if err != nil {
		return respond.From(r, err)
	}
	return web.JSON(tmpl)
}

// TemplateUpdate atualiza assunto e corpo de um template de e-mail salvo.
func TemplateUpdate(r *web.Request) *web.Response {
	req, errResp := respond.DecodeJSON[updateTemplateRequest](r)
	if errResp != nil {
		return errResp
	}

	tmpl, err := actions.UpdateEmailTemplate(r, appmiddleware.AdminUsername(r), r.PathValue("kind"), req.Subject, req.BodyText)
	if err != nil {
		return respond.From(r, err)
	}

	publishEvents(r, services.DashboardEvent{Operation: "INSERT", Table: "audit_log"})

	return web.JSON(tmpl)
}

// AuditIndex lista os eventos da trilha de auditoria do mais recente ao mais antigo.
func AuditIndex(r *web.Request) *web.Response {
	limit := 100
	if raw := strings.TrimSpace(r.URL.Query().Get("limit")); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil {
			limit = parsed
		}
	}

	entries, err := actions.ListAuditLogAdmin(r, limit)
	if err != nil {
		return respond.From(r, err)
	}

	return web.JSON(entries)
}

func publishEvents(r *web.Request, events ...services.DashboardEvent) {
	svc := services.From(r)
	if svc == nil || svc.Events == nil {
		return
	}
	for _, ev := range events {
		svc.Events.Publish(ev.Operation, ev.Table)
	}
}
