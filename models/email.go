package models

// Tipos válidos de template de e-mail persistidos em email_templates.
const (
	TemplateTokenInvite    = "token_invite"
	TemplateResultApproved = "result_approved"
	TemplateResultRejected = "result_rejected"
)

// EmailTemplate representa um template de e-mail configurável pelo painel admin.
type EmailTemplate struct {
	Kind      string  `json:"kind"`
	Subject   string  `json:"subject"`
	BodyText  string  `json:"body_text"`
	UpdatedAt string  `json:"updated_at"`
	UpdatedBy *string `json:"updated_by"`
}

// SendEmailResult representa o retorno do envio transacional de e-mail via Resend.
type SendEmailResult struct {
	OK             bool   `json:"ok"`
	ResendID       string `json:"resend_id,omitzero"`
	CandidateName  string `json:"candidate_name"`
	RecipientEmail string `json:"recipient_email"`
}
