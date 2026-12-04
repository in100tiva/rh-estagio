package actions

import (
	"context"
	"fmt"
	"net/mail"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode"
	"uuid"

	"go.laravel.com/date"
	"go.laravel.com/db"

	"app/models"
)

const candidateDeadlineDuration = 7 * 24 * time.Hour

var (
	emailPattern = regexp.MustCompile(`^[^@\s]+@[^@\s]+\.[^@\s]+$`)
	allowedHosts = map[string]bool{
		"github.com":        true,
		"www.github.com":    true,
		"gitlab.com":        true,
		"www.gitlab.com":    true,
		"bitbucket.org":     true,
		"www.bitbucket.org": true,
	}
)

// RegisterCandidateInput agrupa os dados enviados pelo candidato no cadastro inicial.
type RegisterCandidateInput struct {
	Token string `json:"token"`
	Name  string `json:"name"`
	Age   int    `json:"age"`
	Phone string `json:"phone"`
	Email string `json:"email"`
}

type tokenRow struct {
	ID             string     `db:"id"`
	Token          string     `db:"token"`
	Role           string     `db:"role"`
	Note           string     `db:"note"`
	RecipientEmail *string    `db:"recipient_email"`
	Revoked        bool       `db:"revoked"`
	RevokedAt      *time.Time `db:"revoked_at"`
	EmailSentAt    *time.Time `db:"email_sent_at"`
	CreatedAt      time.Time  `db:"created_at"`
}

type candidateRow struct {
	ID           string     `db:"id"`
	TokenID      string     `db:"token_id"`
	Name         string     `db:"name"`
	Age          int        `db:"age"`
	Phone        string     `db:"phone"`
	Email        string     `db:"email"`
	RegisteredAt time.Time  `db:"registered_at"`
	Deadline     time.Time  `db:"deadline"`
	Decision     *string    `db:"decision"`
	DecisionAt   *time.Time `db:"decision_at"`
	DecisionBy   *string    `db:"decision_by"`
}

type submissionRow struct {
	ID          string    `db:"id"`
	CandidateID string    `db:"candidate_id"`
	URL         string    `db:"url"`
	SubmittedAt time.Time `db:"submitted_at"`
	UpdatedAt   time.Time `db:"updated_at"`
}

// ValidateToken verifica se o token do candidato existe, está ativo e indica se já há perfil cadastrado.
func ValidateToken(ctx context.Context, rawToken string) (models.ValidateTokenResult, error) {
	tok, err := resolveCandidateToken(ctx, rawToken)
	if err != nil {
		return models.ValidateTokenResult{}, err
	}

	cand, err := findCandidateByTokenID(ctx, tok.ID)
	if err != nil {
		if db.IsNotFound(err) {
			return models.ValidateTokenResult{
				TokenID:     tok.ID,
				CandidateID: nil,
				HasProfile:  false,
			}, nil
		}
		return models.ValidateTokenResult{}, fmt.Errorf("consultando candidato do token: %w", err)
	}

	return models.ValidateTokenResult{
		TokenID:     tok.ID,
		CandidateID: &cand.ID,
		HasProfile:  true,
	}, nil
}

// RegisterCandidate cria o cadastro 1:1 do candidato para um token válido e define o prazo de 7 dias.
func RegisterCandidate(ctx context.Context, in RegisterCandidateInput) (models.RegisterResult, error) {
	name := strings.Join(strings.Fields(strings.TrimSpace(in.Name)), " ")
	if len(strings.Fields(name)) < 2 {
		return models.RegisterResult{}, ErrInvalidName
	}
	if in.Age < 16 || in.Age > 80 {
		return models.RegisterResult{}, ErrInvalidAge
	}
	phoneDigits := digitsOnly(in.Phone)
	if len(phoneDigits) < 10 || len(phoneDigits) > 11 {
		return models.RegisterResult{}, ErrInvalidPhone
	}
	email := normalizeEmail(in.Email)
	if !isValidEmail(email) {
		return models.RegisterResult{}, ErrInvalidEmail
	}

	phone := strings.TrimSpace(in.Phone)

	return db.TransactionValue(ctx, func(ctx context.Context) (models.RegisterResult, error) {
		tok, err := resolveCandidateTokenForUpdate(ctx, in.Token)
		if err != nil {
			return models.RegisterResult{}, err
		}

		exists, err := db.Table("candidates").WhereEq("token_id", tok.ID).Exists(ctx)
		if err != nil {
			return models.RegisterResult{}, fmt.Errorf("verificando cadastro prévio: %w", err)
		}
		if exists {
			return models.RegisterResult{}, ErrCandidateAlreadyRegistered
		}

		now := date.Now(ctx).UTC()
		deadline := now.Add(candidateDeadlineDuration)
		id := uuid.NewV7().String()

		err = db.Table("candidates").Insert(ctx, db.Values{
			"id":            id,
			"token_id":      tok.ID,
			"name":          name,
			"age":           in.Age,
			"phone":         phone,
			"email":         email,
			"registered_at": now,
			"deadline":      deadline,
			"decision":      nil,
			"decision_at":   nil,
			"decision_by":   nil,
		})
		if err != nil {
			if db.IsUniqueViolation(err) {
				return models.RegisterResult{}, ErrCandidateAlreadyRegistered
			}
			return models.RegisterResult{}, fmt.Errorf("inserindo candidato: %w", err)
		}

		return models.RegisterResult{
			CandidateID: id,
			Deadline:    formatRFC3339(deadline),
		}, nil
	})
}

// GetCandidateDashboard retorna o perfil e a entrega (quando existentes) do candidato autenticado pelo token.
func GetCandidateDashboard(ctx context.Context, rawToken string) (models.CandidateDashboard, error) {
	tok, err := resolveCandidateToken(ctx, rawToken)
	if err != nil {
		return models.CandidateDashboard{}, err
	}

	cand, err := findCandidateByTokenID(ctx, tok.ID)
	if err != nil {
		if db.IsNotFound(err) {
			return models.CandidateDashboard{
				Token:      tok.Token,
				Profile:    nil,
				Submission: nil,
			}, nil
		}
		return models.CandidateDashboard{}, fmt.Errorf("carregando perfil do candidato: %w", err)
	}

	profile := candidateRowToProfile(cand)

	sub, err := findSubmissionByCandidateID(ctx, cand.ID)
	if err != nil {
		if db.IsNotFound(err) {
			return models.CandidateDashboard{
				Token:      tok.Token,
				Profile:    &profile,
				Submission: nil,
			}, nil
		}
		return models.CandidateDashboard{}, fmt.Errorf("carregando entrega do candidato: %w", err)
	}

	subDTO := submissionRowToDTO(sub)

	return models.CandidateDashboard{
		Token:      tok.Token,
		Profile:    &profile,
		Submission: &subDTO,
	}, nil
}

// SubmitURL valida prazo e URL do repositório e cria ou atualiza a entrega 1:1 preservando submitted_at.
func SubmitURL(ctx context.Context, rawToken, rawURL string) (models.SubmitResult, error) {
	return db.TransactionValue(ctx, func(ctx context.Context) (models.SubmitResult, error) {
		tok, err := resolveCandidateToken(ctx, rawToken)
		if err != nil {
			return models.SubmitResult{}, err
		}

		cand, err := db.Table("candidates").
			WhereEq("token_id", tok.ID).
			LockForUpdate().
			First[candidateRow](ctx)
		if err != nil {
			if db.IsNotFound(err) {
				return models.SubmitResult{}, ErrCandidateNotRegistered
			}
			return models.SubmitResult{}, fmt.Errorf("buscando candidato para entrega: %w", err)
		}

		now := date.Now(ctx).UTC()
		if now.After(cand.Deadline.UTC()) {
			return models.SubmitResult{}, ErrDeadlineExpired
		}

		cleanURL, err := ValidateRepoURL(rawURL)
		if err != nil {
			return models.SubmitResult{}, err
		}

		existing, err := findSubmissionByCandidateID(ctx, cand.ID)
		if err != nil && !db.IsNotFound(err) {
			return models.SubmitResult{}, fmt.Errorf("verificando entrega existente: %w", err)
		}

		if db.IsNotFound(err) {
			id := uuid.NewV7().String()
			if err := db.Table("submissions").Insert(ctx, db.Values{
				"id":           id,
				"candidate_id": cand.ID,
				"url":          cleanURL,
				"submitted_at": now,
				"updated_at":   now,
			}); err != nil {
				return models.SubmitResult{}, fmt.Errorf("registrando entrega: %w", err)
			}

			return models.SubmitResult{
				ID:          id,
				SubmittedAt: formatRFC3339(now),
				UpdatedAt:   formatRFC3339(now),
				IsNew:       true,
			}, nil
		}

		if _, err := db.Table("submissions").
			WhereEq("id", existing.ID).
			Update(ctx, db.Values{
				"url":        cleanURL,
				"updated_at": now,
			}); err != nil {
			return models.SubmitResult{}, fmt.Errorf("atualizando entrega: %w", err)
		}

		return models.SubmitResult{
			ID:          existing.ID,
			SubmittedAt: formatRFC3339(existing.SubmittedAt),
			UpdatedAt:   formatRFC3339(now),
			IsNew:       false,
		}, nil
	})
}

// ValidateRepoURL garante esquema https://, host permitido exato, ausência de userinfo/espaços e path não vazio.
func ValidateRepoURL(rawURL string) (string, error) {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" || len(trimmed) > 2048 || strings.ContainsAny(trimmed, " \t\r\n") {
		return "", ErrInvalidRepoURL
	}

	parsed, err := url.Parse(trimmed)
	if err != nil {
		return "", ErrInvalidRepoURL
	}
	if strings.ToLower(parsed.Scheme) != "https" {
		return "", ErrInvalidRepoURL
	}
	if parsed.User != nil {
		return "", ErrInvalidRepoURL
	}
	if !allowedHosts[strings.ToLower(parsed.Host)] {
		return "", ErrInvalidRepoURL
	}
	if strings.Trim(parsed.Path, "/") == "" {
		return "", ErrInvalidRepoURL
	}

	return trimmed, nil
}

func resolveCandidateToken(ctx context.Context, rawToken string) (tokenRow, error) {
	return resolveCandidateTokenQuery(ctx, rawToken, false)
}

func resolveCandidateTokenForUpdate(ctx context.Context, rawToken string) (tokenRow, error) {
	return resolveCandidateTokenQuery(ctx, rawToken, true)
}

func resolveCandidateTokenQuery(ctx context.Context, rawToken string, lock bool) (tokenRow, error) {
	tokStr := normalizeToken(rawToken)
	if tokStr == "" {
		return tokenRow{}, ErrTokenRequired
	}

	q := db.Table("tokens").WhereEq("token", tokStr)
	if lock {
		q = q.LockForUpdate()
	}

	tok, err := q.First[tokenRow](ctx)
	if err != nil {
		if db.IsNotFound(err) {
			return tokenRow{}, ErrTokenInvalid
		}
		return tokenRow{}, fmt.Errorf("validando token: %w", err)
	}
	if tok.Revoked {
		return tokenRow{}, ErrTokenRevoked
	}
	if tok.Role != "candidate" {
		return tokenRow{}, ErrTokenRoleMismatch
	}

	return tok, nil
}

func findCandidateByTokenID(ctx context.Context, tokenID string) (candidateRow, error) {
	return db.Table("candidates").WhereEq("token_id", tokenID).First[candidateRow](ctx)
}

func findSubmissionByCandidateID(ctx context.Context, candidateID string) (submissionRow, error) {
	return db.Table("submissions").WhereEq("candidate_id", candidateID).First[submissionRow](ctx)
}

func candidateRowToProfile(cand candidateRow) models.Profile {
	return models.Profile{
		ID:           cand.ID,
		Name:         cand.Name,
		Age:          cand.Age,
		Phone:        cand.Phone,
		Email:        cand.Email,
		Deadline:     formatRFC3339(cand.Deadline),
		RegisteredAt: formatRFC3339(cand.RegisteredAt),
		Decision:     cand.Decision,
		DecisionAt:   formatRFC3339Ptr(cand.DecisionAt),
	}
}

func submissionRowToDTO(sub submissionRow) models.Submission {
	return models.Submission{
		ID:          sub.ID,
		URL:         sub.URL,
		SubmittedAt: formatRFC3339(sub.SubmittedAt),
		UpdatedAt:   formatRFC3339(sub.UpdatedAt),
	}
}

func normalizeToken(raw string) string {
	return strings.ToUpper(strings.TrimSpace(raw))
}

func normalizeEmail(raw string) string {
	return strings.ToLower(strings.TrimSpace(raw))
}

func normalizeActor(actor string) string {
	a := strings.ToLower(strings.TrimSpace(actor))
	if a == "" {
		return "system"
	}
	return a
}

func isValidEmail(email string) bool {
	if email == "" || len(email) > 254 || strings.ContainsAny(email, " \t\r\n<>") {
		return false
	}
	if !emailPattern.MatchString(email) {
		return false
	}
	addr, err := mail.ParseAddress(email)
	return err == nil && addr.Address == email
}

func digitsOnly(raw string) string {
	var b strings.Builder
	for _, r := range raw {
		if unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func formatRFC3339(t time.Time) string {
	return t.UTC().Format(time.RFC3339)
}

func formatRFC3339Ptr(t *time.Time) *string {
	if t == nil {
		return nil
	}
	s := t.UTC().Format(time.RFC3339)
	return &s
}
