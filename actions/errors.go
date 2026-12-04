package actions

import (
	"errors"
	"net/http"
)

// Códigos de erro de domínio alinhados ao contrato RPC/REST do frontend.
const (
	CodeTokenRequired              = "TOKEN_REQUIRED"
	CodeTokenInvalid               = "TOKEN_INVALID"
	CodeTokenRevoked               = "TOKEN_REVOKED"
	CodeTokenRoleMismatch          = "TOKEN_ROLE_MISMATCH"
	CodeTokenNotFound              = "TOKEN_NOT_FOUND"
	CodeTokenNotRevoked            = "TOKEN_NOT_REVOKED"
	CodeTokenHasCandidate          = "TOKEN_HAS_CANDIDATE"
	CodeTokenGenerationFailed      = "TOKEN_GENERATION_FAILED"
	CodeCandidateAlreadyRegistered = "CANDIDATE_ALREADY_REGISTERED"
	CodeCandidateNotRegistered     = "CANDIDATE_NOT_REGISTERED"
	CodeDeadlineExpired            = "DEADLINE_EXPIRED"
	CodeInvalidRepoURL             = "INVALID_REPO_URL"
	CodeInvalidDays                = "INVALID_DAYS"
	CodeInvalidEmail               = "INVALID_EMAIL"
	CodeNotAuthenticated           = "NOT_AUTHENTICATED"
	CodeNotAuthorized              = "NOT_AUTHORIZED"
	CodeResendNotConfigured        = "RESEND_NOT_CONFIGURED"
	CodeResendFailed               = "RESEND_FAILED"
	CodeEmailAlreadyHasActiveToken = "EMAIL_ALREADY_HAS_ACTIVE_TOKEN"
	CodeInvalidEmailsArray         = "INVALID_EMAILS_ARRAY"
	CodeInvalidSubject             = "INVALID_SUBJECT"
	CodeInvalidBody                = "INVALID_BODY"
	CodeTemplateNotFound           = "TEMPLATE_NOT_FOUND"
	CodeInvalidDecision            = "INVALID_DECISION"
	CodeCandidateAlreadyDecided    = "CANDIDATE_ALREADY_DECIDED"
	CodeCandidateNotFound          = "CANDIDATE_NOT_FOUND"
	CodeRateLimited                = "RATE_LIMITED"

	CodeInvalidName  = "INVALID_NAME"
	CodeInvalidAge   = "INVALID_AGE"
	CodeInvalidPhone = "INVALID_PHONE"
)

// DomainError representa um erro de regra de negócio com status HTTP e código estável.
type DomainError struct {
	Status  int
	Code    string
	Message string
}

// Error implementa a interface error incluindo o código estável para compatibilidade com o frontend.
func (e *DomainError) Error() string {
	if e.Message != "" && e.Code != "" {
		return e.Code + ": " + e.Message
	}
	if e.Code != "" {
		return e.Code
	}
	return e.Message
}

// StatusCode retorna o status HTTP associado ao erro de domínio para o tratador da framework.
func (e *DomainError) StatusCode() int {
	if e.Status > 0 {
		return e.Status
	}
	return http.StatusBadRequest
}

// Is permite comparar erros sentinela de domínio via errors.Is pelo campo Code.
func (e *DomainError) Is(target error) bool {
	var other *DomainError
	if !errors.As(target, &other) {
		return false
	}
	return e.Code != "" && e.Code == other.Code
}

// NewDomainError cria um DomainError explícito com status HTTP, código e mensagem em pt-BR.
func NewDomainError(status int, code, message string) *DomainError {
	return &DomainError{Status: status, Code: code, Message: message}
}

// Erros de domínio pré-definidos correspondentes aos códigos de src/lib/types.ts.
var (
	ErrTokenRequired              = NewDomainError(http.StatusBadRequest, CodeTokenRequired, "Digite um token para continuar.")
	ErrTokenInvalid               = NewDomainError(http.StatusUnauthorized, CodeTokenInvalid, "Token inválido ou expirado.")
	ErrTokenRevoked               = NewDomainError(http.StatusForbidden, CodeTokenRevoked, "Esse token foi revogado pelo RH.")
	ErrTokenRoleMismatch          = NewDomainError(http.StatusForbidden, CodeTokenRoleMismatch, "Esse token não tem permissão para essa ação.")
	ErrTokenNotFound              = NewDomainError(http.StatusNotFound, CodeTokenNotFound, "Token não encontrado.")
	ErrTokenNotRevoked            = NewDomainError(http.StatusConflict, CodeTokenNotRevoked, "Só é possível remover tokens revogados.")
	ErrTokenHasCandidate          = NewDomainError(http.StatusConflict, CodeTokenHasCandidate, "Esse token já foi usado por um candidato.")
	ErrTokenGenerationFailed      = NewDomainError(http.StatusInternalServerError, CodeTokenGenerationFailed, "Não conseguimos gerar um token único.")
	ErrCandidateAlreadyRegistered = NewDomainError(http.StatusConflict, CodeCandidateAlreadyRegistered, "Já existe um cadastro para esse token.")
	ErrCandidateNotRegistered     = NewDomainError(http.StatusBadRequest, CodeCandidateNotRegistered, "Você ainda não completou o cadastro.")
	ErrDeadlineExpired            = NewDomainError(http.StatusForbidden, CodeDeadlineExpired, "Prazo encerrado — entrega não aceita.")
	ErrInvalidRepoURL             = NewDomainError(http.StatusBadRequest, CodeInvalidRepoURL, "URL inválida. Aceitamos apenas GitHub, GitLab ou Bitbucket via https.")
	ErrInvalidDays                = NewDomainError(http.StatusBadRequest, CodeInvalidDays, "Informe entre 1 e 60 dias para estender o prazo.")
	ErrInvalidEmail               = NewDomainError(http.StatusBadRequest, CodeInvalidEmail, "E-mail inválido — verifique o formato.")
	ErrNotAuthenticated           = NewDomainError(http.StatusUnauthorized, CodeNotAuthenticated, "Sessão expirada — entre novamente.")
	ErrNotAuthorized              = NewDomainError(http.StatusForbidden, CodeNotAuthorized, "Sua conta não tem permissão para essa ação.")
	ErrResendNotConfigured        = NewDomainError(http.StatusServiceUnavailable, CodeResendNotConfigured, "Envio de e-mail ainda não foi configurado.")
	ErrResendFailed               = NewDomainError(http.StatusBadGateway, CodeResendFailed, "O provedor de e-mail rejeitou o envio.")
	ErrEmailAlreadyHasActiveToken = NewDomainError(http.StatusConflict, CodeEmailAlreadyHasActiveToken, "Esse e-mail já tem um token ativo.")
	ErrInvalidEmailsArray         = NewDomainError(http.StatusBadRequest, CodeInvalidEmailsArray, "Lista de e-mails inválida.")
	ErrInvalidSubject             = NewDomainError(http.StatusBadRequest, CodeInvalidSubject, "O assunto não pode ficar vazio.")
	ErrInvalidBody                = NewDomainError(http.StatusBadRequest, CodeInvalidBody, "O corpo da mensagem não pode ficar vazio.")
	ErrTemplateNotFound           = NewDomainError(http.StatusNotFound, CodeTemplateNotFound, "Template de e-mail não encontrado.")
	ErrInvalidDecision            = NewDomainError(http.StatusBadRequest, CodeInvalidDecision, "Decisão inválida — use approved ou rejected.")
	ErrCandidateAlreadyDecided    = NewDomainError(http.StatusConflict, CodeCandidateAlreadyDecided, "Este candidato já foi avaliado.")
	ErrCandidateNotFound          = NewDomainError(http.StatusNotFound, CodeCandidateNotFound, "Candidato não encontrado.")
	ErrRateLimited                = NewDomainError(http.StatusTooManyRequests, CodeRateLimited, "Muitas tentativas seguidas. Aguarde um minuto.")

	ErrInvalidName  = NewDomainError(http.StatusBadRequest, CodeInvalidName, "Informe seu nome completo.")
	ErrInvalidAge   = NewDomainError(http.StatusBadRequest, CodeInvalidAge, "Idade entre 16 e 80 anos.")
	ErrInvalidPhone = NewDomainError(http.StatusBadRequest, CodeInvalidPhone, "Número incompleto — inclua DDD + número.")
)
