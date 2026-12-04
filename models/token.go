package models

// Status possíveis para cada item de criação de convites em lote.
const (
	BulkStatusCreated = "created"
	BulkStatusError   = "error"
)

// TokenUsage resume o uso de um token por um candidato já cadastrado.
type TokenUsage struct {
	Name          string `json:"name"`
	Phone         string `json:"phone"`
	Email         string `json:"email"`
	HasSubmission bool   `json:"has_submission"`
	RegisteredAt  string `json:"registered_at"`
}

// AdminTokenRow representa um token emitido exibido no painel administrativo.
type AdminTokenRow struct {
	ID             string      `json:"id"`
	Token          string      `json:"token"`
	Role           string      `json:"role"`
	Note           string      `json:"note"`
	Revoked        bool        `json:"revoked"`
	RevokedAt      *string     `json:"revoked_at"`
	CreatedAt      string      `json:"created_at"`
	RecipientEmail *string     `json:"recipient_email"`
	EmailSentAt    *string     `json:"email_sent_at"`
	Usage          *TokenUsage `json:"usage"`
}

// BulkCreateResult representa o resultado individual de um e-mail na criação em lote.
type BulkCreateResult struct {
	Email     string  `json:"email"`
	Token     *string `json:"token"`
	Status    string  `json:"status"`
	ErrorCode *string `json:"error_code"`
}

// CreatedTokenWithEmail representa o retorno da criação individual de token vinculado a um e-mail.
type CreatedTokenWithEmail struct {
	ID             string `json:"id"`
	Token          string `json:"token"`
	RecipientEmail string `json:"recipient_email"`
	Note           string `json:"note"`
	CreatedAt      string `json:"created_at"`
}

// ValidateTokenResult representa o retorno da validação de acesso de um token de candidato.
type ValidateTokenResult struct {
	TokenID     string  `json:"token_id"`
	CandidateID *string `json:"candidate_id"`
	HasProfile  bool    `json:"has_profile"`
}
