package models

// Valores válidos de decisão final para um candidato.
const (
	DecisionApproved = "approved"
	DecisionRejected = "rejected"
)

// Profile representa o perfil público de um candidato retornado pela API.
type Profile struct {
	ID           string  `json:"id"`
	Name         string  `json:"name"`
	Age          int     `json:"age"`
	Phone        string  `json:"phone"`
	Email        string  `json:"email"`
	Deadline     string  `json:"deadline"`
	RegisteredAt string  `json:"registered_at"`
	Decision     *string `json:"decision"`
	DecisionAt   *string `json:"decision_at"`
}

// Submission representa a entrega do repositório técnico do candidato.
type Submission struct {
	ID          string `json:"id"`
	URL         string `json:"url"`
	SubmittedAt string `json:"submitted_at"`
	UpdatedAt   string `json:"updated_at"`
}

// CandidateDashboard agrega o estado do painel do candidato autenticado por token.
type CandidateDashboard struct {
	Token      string      `json:"token"`
	Profile    *Profile    `json:"profile"`
	Submission *Submission `json:"submission"`
}

// AdminCandidateRow representa uma linha de candidato com seu token e entrega no painel admin.
type AdminCandidateRow struct {
	Token      string      `json:"token"`
	TokenID    string      `json:"token_id"`
	TokenNote  string      `json:"token_note"`
	Candidate  Profile     `json:"candidate"`
	Submission *Submission `json:"submission"`
}

// RegisterResult representa o retorno do cadastro inicial do candidato.
type RegisterResult struct {
	CandidateID string `json:"candidate_id"`
	Deadline    string `json:"deadline"`
}

// SubmitResult representa o retorno do envio ou atualização do repositório do desafio.
type SubmitResult struct {
	ID          string `json:"id"`
	SubmittedAt string `json:"submitted_at"`
	UpdatedAt   string `json:"updated_at"`
	IsNew       bool   `json:"is_new"`
}

// ExtendDeadlineResult representa o retorno da extensão de prazo por um administrador.
type ExtendDeadlineResult struct {
	NewDeadline   string `json:"new_deadline"`
	CandidateName string `json:"candidate_name"`
}

// CandidateDecisionResult representa o retorno do registro de aprovação ou reprovação.
type CandidateDecisionResult struct {
	Decision      string `json:"decision"`
	DecisionAt    string `json:"decision_at"`
	CandidateName string `json:"candidate_name"`
}
