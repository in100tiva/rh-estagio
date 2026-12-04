package admin

import (
	"net/http"
	"net/mail"
	"regexp"
	"strings"

	"go.laravel.com/web"

	"app/actions"
	"app/appmiddleware"
	"app/handlers/respond"
	"app/models"
	"app/services"
)

var emailFormatPattern = regexp.MustCompile(`^[^@\s]+@[^@\s]+\.[^@\s]+$`)

type sendEmailRequest struct {
	TargetToken    string `json:"target_token"`
	RecipientEmail string `json:"recipient_email"`
	Kind           string `json:"kind"`
	Subject        string `json:"subject"`
	Body           string `json:"body"`
}

// SendEmail dispara e-mail transacional via Resend mantendo decisão e envio desacoplados em caso de falha.
func SendEmail(r *web.Request) *web.Response {
	req, errResp := respond.DecodeJSON[sendEmailRequest](r)
	if errResp != nil {
		return errResp
	}

	kind := strings.ToLower(strings.TrimSpace(req.Kind))
	tmplKind, valid := templateKindForEmailKind(kind)
	if !valid {
		return respond.Error(actions.NewDomainError(http.StatusBadRequest, "INVALID_EMAIL_KIND", "Tipo de e-mail inválido."))
	}

	target, err := actions.PrepareEmailTarget(r, req.TargetToken)
	if err != nil {
		return respond.From(r, err)
	}

	destEmail := strings.ToLower(strings.TrimSpace(req.RecipientEmail))
	if destEmail == "" {
		destEmail = strings.ToLower(strings.TrimSpace(target.RecipientEmail))
	}
	if !isValidEmailAddress(destEmail) {
		return respond.From(r, actions.ErrInvalidEmail)
	}

	tmpl, err := actions.GetEmailTemplate(r, tmplKind)
	if err != nil {
		return respond.From(r, err)
	}

	subject := tmpl.Subject
	body := tmpl.BodyText
	if kind == models.DecisionApproved || kind == models.DecisionRejected {
		if customSubject := strings.TrimSpace(req.Subject); customSubject != "" {
			subject = customSubject
		}
		if customBody := strings.TrimSpace(req.Body); customBody != "" {
			body = customBody
		}
	}

	svc := services.From(r)
	if svc == nil || svc.Resend == nil {
		return respond.From(r, actions.ErrResendNotConfigured)
	}

	resendID, err := svc.Resend.Send(r, services.ResendSendInput{
		To:            destEmail,
		Subject:       subject,
		Body:          body,
		Kind:          kind,
		Token:         target.Token,
		CandidateName: target.CandidateName,
		Deadline:      target.Deadline,
	})
	if err != nil {
		return respond.From(r, err)
	}

	if err := actions.RecordEmailSent(r, appmiddleware.AdminUsername(r), kind, target.Token, target.TargetLabel, destEmail, resendID); err != nil {
		return respond.From(r, err)
	}

	if kind == "invite" || kind == "resend" {
		publishEvents(r,
			services.DashboardEvent{Operation: "UPDATE", Table: "tokens"},
			services.DashboardEvent{Operation: "INSERT", Table: "audit_log"},
		)
	}

	return web.JSON(models.SendEmailResult{
		OK:             true,
		ResendID:       resendID,
		CandidateName:  target.CandidateName,
		RecipientEmail: destEmail,
	})
}

func templateKindForEmailKind(kind string) (string, bool) {
	switch kind {
	case "invite", "resend":
		return models.TemplateTokenInvite, true
	case models.DecisionApproved:
		return models.TemplateResultApproved, true
	case models.DecisionRejected:
		return models.TemplateResultRejected, true
	default:
		return "", false
	}
}

func isValidEmailAddress(email string) bool {
	if email == "" || len(email) > 254 || strings.ContainsAny(email, " \t\r\n<>") {
		return false
	}
	if !emailFormatPattern.MatchString(email) {
		return false
	}
	addr, err := mail.ParseAddress(email)
	return err == nil && addr.Address == email
}
