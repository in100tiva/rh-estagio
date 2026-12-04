package actions

import (
	"context"
	"crypto/rand"
	"fmt"
	"strings"
	"time"
	"uuid"

	"go.laravel.com/date"
	"go.laravel.com/db"

	"app/models"
)

const (
	tokenAlphabet   = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // 32 caracteres sem 0/O/1/I para leitura inequívoca.
	tokenCodeLength = 6
	tokenMaxRetries = 10
)

type adminCandidateJoinedRow struct {
	Token          string     `db:"token"`
	TokenID        string     `db:"token_id"`
	TokenNote      string     `db:"token_note"`
	CandidateID    string     `db:"candidate_id"`
	Name           string     `db:"name"`
	Age            int        `db:"age"`
	Phone          string     `db:"phone"`
	Email          string     `db:"email"`
	RegisteredAt   time.Time  `db:"registered_at"`
	Deadline       time.Time  `db:"deadline"`
	Decision       *string    `db:"decision"`
	DecisionAt     *time.Time `db:"decision_at"`
	SubID          *string    `db:"sub_id"`
	SubURL         *string    `db:"sub_url"`
	SubSubmittedAt *time.Time `db:"sub_submitted_at"`
	SubUpdatedAt   *time.Time `db:"sub_updated_at"`
}

type adminTokenJoinedRow struct {
	ID               string     `db:"id"`
	Token            string     `db:"token"`
	Role             string     `db:"role"`
	Note             string     `db:"note"`
	Revoked          bool       `db:"revoked"`
	RevokedAt        *time.Time `db:"revoked_at"`
	CreatedAt        time.Time  `db:"created_at"`
	RecipientEmail   *string    `db:"recipient_email"`
	EmailSentAt      *time.Time `db:"email_sent_at"`
	CandID           *string    `db:"cand_id"`
	CandName         *string    `db:"cand_name"`
	CandPhone        *string    `db:"cand_phone"`
	CandEmail        *string    `db:"cand_email"`
	CandRegisteredAt *time.Time `db:"cand_registered_at"`
	SubID            *string    `db:"sub_id"`
}

// IsAdmin verifica se o username GitHub (normalizado) está na whitelist admins.
func IsAdmin(ctx context.Context, username string) (bool, error) {
	u := strings.ToLower(strings.TrimSpace(username))
	if u == "" {
		return false, nil
	}

	return db.Table("admins").WhereEq("github_username", u).Exists(ctx)
}

// ListCandidatesAdmin lista todos os candidatos cadastrados com seu token e entrega associada.
func ListCandidatesAdmin(ctx context.Context) ([]models.AdminCandidateRow, error) {
	rows, err := db.Select[adminCandidateJoinedRow](ctx,
		`select
			t.token as token,
			t.id as token_id,
			t.note as token_note,
			c.id as candidate_id,
			c.name as name,
			c.age as age,
			c.phone as phone,
			c.email as email,
			c.registered_at as registered_at,
			c.deadline as deadline,
			c.decision as decision,
			c.decision_at as decision_at,
			s.id as sub_id,
			s.url as sub_url,
			s.submitted_at as sub_submitted_at,
			s.updated_at as sub_updated_at
		 from candidates c
		 join tokens t on t.id = c.token_id
		 left join submissions s on s.candidate_id = c.id
		 order by coalesce(s.updated_at, c.registered_at) desc, c.registered_at desc, c.id asc`,
	)
	if err != nil {
		return nil, fmt.Errorf("listando candidatos admin: %w", err)
	}

	result := make([]models.AdminCandidateRow, 0, len(rows))
	for _, r := range rows {
		var sub *models.Submission
		if r.SubID != nil && r.SubURL != nil && r.SubSubmittedAt != nil && r.SubUpdatedAt != nil {
			sub = &models.Submission{
				ID:          *r.SubID,
				URL:         *r.SubURL,
				SubmittedAt: formatRFC3339(*r.SubSubmittedAt),
				UpdatedAt:   formatRFC3339(*r.SubUpdatedAt),
			}
		}

		result = append(result, models.AdminCandidateRow{
			Token:     r.Token,
			TokenID:   r.TokenID,
			TokenNote: r.TokenNote,
			Candidate: models.Profile{
				ID:           r.CandidateID,
				Name:         r.Name,
				Age:          r.Age,
				Phone:        r.Phone,
				Email:        r.Email,
				Deadline:     formatRFC3339(r.Deadline),
				RegisteredAt: formatRFC3339(r.RegisteredAt),
				Decision:     r.Decision,
				DecisionAt:   formatRFC3339Ptr(r.DecisionAt),
			},
			Submission: sub,
		})
	}

	return result, nil
}

// ListTokensAdmin lista todos os tokens de candidato com status de uso e envio de e-mail.
func ListTokensAdmin(ctx context.Context) ([]models.AdminTokenRow, error) {
	rows, err := db.Select[adminTokenJoinedRow](ctx,
		`select
			t.id as id,
			t.token as token,
			t.role as role,
			t.note as note,
			t.revoked as revoked,
			t.revoked_at as revoked_at,
			t.created_at as created_at,
			t.recipient_email as recipient_email,
			t.email_sent_at as email_sent_at,
			c.id as cand_id,
			c.name as cand_name,
			c.phone as cand_phone,
			c.email as cand_email,
			c.registered_at as cand_registered_at,
			s.id as sub_id
		 from tokens t
		 left join candidates c on c.token_id = t.id
		 left join submissions s on s.candidate_id = c.id
		 where t.role = 'candidate'
		 order by t.revoked asc, t.created_at desc, t.id asc`,
	)
	if err != nil {
		return nil, fmt.Errorf("listando tokens admin: %w", err)
	}

	result := make([]models.AdminTokenRow, 0, len(rows))
	for _, r := range rows {
		var usage *models.TokenUsage
		if r.CandID != nil && r.CandName != nil && r.CandPhone != nil && r.CandEmail != nil && r.CandRegisteredAt != nil {
			usage = &models.TokenUsage{
				Name:          *r.CandName,
				Phone:         *r.CandPhone,
				Email:         *r.CandEmail,
				HasSubmission: r.SubID != nil,
				RegisteredAt:  formatRFC3339(*r.CandRegisteredAt),
			}
		}

		result = append(result, models.AdminTokenRow{
			ID:             r.ID,
			Token:          r.Token,
			Role:           r.Role,
			Note:           r.Note,
			Revoked:        r.Revoked,
			RevokedAt:      formatRFC3339Ptr(r.RevokedAt),
			CreatedAt:      formatRFC3339(r.CreatedAt),
			RecipientEmail: r.RecipientEmail,
			EmailSentAt:    formatRFC3339Ptr(r.EmailSentAt),
			Usage:          usage,
		})
	}

	return result, nil
}

// GenerateCandidateToken gera um código CAND-XXXXXX aleatório usando crypto/rand e alfabeto inequívoco.
func GenerateCandidateToken() (string, error) {
	var raw [tokenCodeLength]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", fmt.Errorf("gerando bytes aleatórios: %w", err)
	}

	var code [tokenCodeLength]byte
	for i, b := range raw {
		// tokenAlphabet possui exatamente 32 caracteres (potência de 2), evitando viés de módulo.
		code[i] = tokenAlphabet[int(b)&31]
	}

	return "CAND-" + string(code[:]), nil
}

// CreateCandidateToken gera um token único vinculado a um e-mail sem convite ativo e registra auditoria.
func CreateCandidateToken(ctx context.Context, actor, recipientEmail, note string) (models.CreatedTokenWithEmail, error) {
	email := normalizeEmail(recipientEmail)
	if !isValidEmail(email) {
		return models.CreatedTokenWithEmail{}, ErrInvalidEmail
	}
	cleanNote := strings.TrimSpace(note)

	return db.TransactionValue(ctx, func(ctx context.Context) (models.CreatedTokenWithEmail, error) {
		active, err := hasActiveTokenForEmail(ctx, email, "")
		if err != nil {
			return models.CreatedTokenWithEmail{}, err
		}
		if active {
			return models.CreatedTokenWithEmail{}, ErrEmailAlreadyHasActiveToken
		}

		created, err := insertUniqueCandidateToken(ctx, email, cleanNote)
		if err != nil {
			return models.CreatedTokenWithEmail{}, err
		}

		if err := recordAuditLog(ctx, actor, AuditTokenCreate, auditTargetToken, created.Token, map[string]any{
			"note":            cleanNote,
			"recipient_email": email,
		}); err != nil {
			return models.CreatedTokenWithEmail{}, err
		}

		return created, nil
	})
}

// BulkCreateCandidateTokens processa um lote de e-mails criando tokens individuais e auditando o resumo.
func BulkCreateCandidateTokens(ctx context.Context, actor string, emails []string, note string) ([]models.BulkCreateResult, error) {
	if len(emails) == 0 {
		return nil, ErrInvalidEmailsArray
	}
	cleanNote := strings.TrimSpace(note)

	return db.TransactionValue(ctx, func(ctx context.Context) ([]models.BulkCreateResult, error) {
		results := make([]models.BulkCreateResult, 0, len(emails))
		createdCount := 0

		for _, raw := range emails {
			trimmed := strings.TrimSpace(raw)
			if trimmed == "" {
				code := "EMPTY"
				results = append(results, models.BulkCreateResult{
					Email:     raw,
					Token:     nil,
					Status:    models.BulkStatusError,
					ErrorCode: &code,
				})
				continue
			}

			email := strings.ToLower(trimmed)
			if !isValidEmail(email) {
				code := "INVALID_FORMAT"
				results = append(results, models.BulkCreateResult{
					Email:     email,
					Token:     nil,
					Status:    models.BulkStatusError,
					ErrorCode: &code,
				})
				continue
			}

			active, err := hasActiveTokenForEmail(ctx, email, "")
			if err != nil {
				return nil, err
			}
			if active {
				code := "ALREADY_INVITED"
				results = append(results, models.BulkCreateResult{
					Email:     email,
					Token:     nil,
					Status:    models.BulkStatusError,
					ErrorCode: &code,
				})
				continue
			}

			created, err := insertUniqueCandidateToken(ctx, email, cleanNote)
			if err != nil {
				if err == ErrEmailAlreadyHasActiveToken {
					code := "ALREADY_INVITED"
					results = append(results, models.BulkCreateResult{
						Email:     email,
						Token:     nil,
						Status:    models.BulkStatusError,
						ErrorCode: &code,
					})
					continue
				}
				return nil, err
			}

			tok := created.Token
			createdCount++
			results = append(results, models.BulkCreateResult{
				Email:     email,
				Token:     &tok,
				Status:    models.BulkStatusCreated,
				ErrorCode: nil,
			})
		}

		if err := recordAuditLog(ctx, actor, AuditTokenBulkInvited, auditTargetToken, fmt.Sprintf("%d/%d", createdCount, len(emails)), map[string]any{
			"total_created":   createdCount,
			"total_requested": len(emails),
			"note":            cleanNote,
		}); err != nil {
			return nil, err
		}

		return results, nil
	})
}

// RevokeCandidateToken revoga um token existente e registra o evento de auditoria.
func RevokeCandidateToken(ctx context.Context, actor, targetToken string) error {
	tokStr := normalizeToken(targetToken)
	if tokStr == "" {
		return ErrTokenRequired
	}

	return db.Transaction(ctx, func(ctx context.Context) error {
		tok, err := db.Table("tokens").WhereEq("token", tokStr).LockForUpdate().First[tokenRow](ctx)
		if err != nil {
			if db.IsNotFound(err) {
				return ErrTokenNotFound
			}
			return fmt.Errorf("buscando token para revogação: %w", err)
		}

		if tok.Revoked {
			return nil
		}

		now := date.Now(ctx).UTC()
		if _, err := db.Table("tokens").WhereEq("id", tok.ID).Update(ctx, db.Values{
			"revoked":    true,
			"revoked_at": now,
		}); err != nil {
			return fmt.Errorf("revogando token: %w", err)
		}

		return recordAuditLog(ctx, actor, AuditTokenRevoke, auditTargetToken, tok.Token, map[string]any{})
	})
}

// RestoreCandidateToken reativa um token revogado caso não haja outro token ativo para o mesmo e-mail.
func RestoreCandidateToken(ctx context.Context, actor, targetToken string) error {
	tokStr := normalizeToken(targetToken)
	if tokStr == "" {
		return ErrTokenRequired
	}

	return db.Transaction(ctx, func(ctx context.Context) error {
		tok, err := db.Table("tokens").WhereEq("token", tokStr).LockForUpdate().First[tokenRow](ctx)
		if err != nil {
			if db.IsNotFound(err) {
				return ErrTokenNotFound
			}
			return fmt.Errorf("buscando token para reativação: %w", err)
		}

		if !tok.Revoked {
			return nil
		}

		if tok.RecipientEmail != nil && *tok.RecipientEmail != "" {
			active, err := hasActiveTokenForEmail(ctx, *tok.RecipientEmail, tok.ID)
			if err != nil {
				return err
			}
			if active {
				return ErrEmailAlreadyHasActiveToken
			}
		}

		if _, err := db.Table("tokens").WhereEq("id", tok.ID).Update(ctx, db.Values{
			"revoked":    false,
			"revoked_at": nil,
		}); err != nil {
			if db.IsUniqueViolation(err) {
				return ErrEmailAlreadyHasActiveToken
			}
			return fmt.Errorf("reativando token: %w", err)
		}

		return recordAuditLog(ctx, actor, AuditTokenRestore, auditTargetToken, tok.Token, map[string]any{})
	})
}

// DeleteCandidateToken remove permanentemente um token revogado que não possua candidato vinculado.
func DeleteCandidateToken(ctx context.Context, actor, targetToken string) error {
	tokStr := normalizeToken(targetToken)
	if tokStr == "" {
		return ErrTokenRequired
	}

	return db.Transaction(ctx, func(ctx context.Context) error {
		tok, err := db.Table("tokens").WhereEq("token", tokStr).LockForUpdate().First[tokenRow](ctx)
		if err != nil {
			if db.IsNotFound(err) {
				return ErrTokenNotFound
			}
			return fmt.Errorf("buscando token para remoção: %w", err)
		}

		if !tok.Revoked {
			return ErrTokenNotRevoked
		}

		hasCand, err := db.Table("candidates").WhereEq("token_id", tok.ID).Exists(ctx)
		if err != nil {
			return fmt.Errorf("verificando candidato vinculado ao token: %w", err)
		}
		if hasCand {
			return ErrTokenHasCandidate
		}

		if _, err := db.Table("tokens").WhereEq("id", tok.ID).Delete(ctx); err != nil {
			return fmt.Errorf("removendo token: %w", err)
		}

		return recordAuditLog(ctx, actor, AuditTokenDelete, auditTargetToken, tok.Token, map[string]any{})
	})
}

// ExtendDeadlineAdmin estende o prazo de entrega do candidato em 1..60 dias a partir de max(deadline, now).
func ExtendDeadlineAdmin(ctx context.Context, actor, targetToken string, days int) (models.ExtendDeadlineResult, error) {
	if days < 1 || days > 60 {
		return models.ExtendDeadlineResult{}, ErrInvalidDays
	}

	tokStr := normalizeToken(targetToken)
	if tokStr == "" {
		return models.ExtendDeadlineResult{}, ErrTokenRequired
	}

	return db.TransactionValue(ctx, func(ctx context.Context) (models.ExtendDeadlineResult, error) {
		tok, err := db.Table("tokens").WhereEq("token", tokStr).First[tokenRow](ctx)
		if err != nil {
			if db.IsNotFound(err) {
				return models.ExtendDeadlineResult{}, ErrTokenNotFound
			}
			return models.ExtendDeadlineResult{}, fmt.Errorf("buscando token para extensão de prazo: %w", err)
		}

		cand, err := db.Table("candidates").WhereEq("token_id", tok.ID).LockForUpdate().First[candidateRow](ctx)
		if err != nil {
			if db.IsNotFound(err) {
				return models.ExtendDeadlineResult{}, ErrCandidateNotFound
			}
			return models.ExtendDeadlineResult{}, fmt.Errorf("buscando candidato para extensão de prazo: %w", err)
		}

		now := date.Now(ctx).UTC()
		base := cand.Deadline.UTC()
		if now.After(base) {
			base = now
		}
		newDeadline := base.Add(time.Duration(days) * 24 * time.Hour)

		if _, err := db.Table("candidates").WhereEq("id", cand.ID).Update(ctx, db.Values{
			"deadline": newDeadline,
		}); err != nil {
			return models.ExtendDeadlineResult{}, fmt.Errorf("atualizando prazo do candidato: %w", err)
		}

		formattedDeadline := formatRFC3339(newDeadline)
		if err := recordAuditLog(ctx, actor, AuditCandidateDeadlineExtended, auditTargetCandidate, cand.Name, map[string]any{
			"token":        tok.Token,
			"days":         days,
			"new_deadline": formattedDeadline,
		}); err != nil {
			return models.ExtendDeadlineResult{}, err
		}

		return models.ExtendDeadlineResult{
			NewDeadline:   formattedDeadline,
			CandidateName: cand.Name,
		}, nil
	})
}

// SetCandidateDecision grava a decisão final (approved/rejected) de forma imutável e idempotente para a mesma decisão.
func SetCandidateDecision(ctx context.Context, actor, targetToken, decision string) (models.CandidateDecisionResult, bool, error) {
	dec := strings.ToLower(strings.TrimSpace(decision))
	if dec != models.DecisionApproved && dec != models.DecisionRejected {
		return models.CandidateDecisionResult{}, false, ErrInvalidDecision
	}

	tokStr := normalizeToken(targetToken)
	if tokStr == "" {
		return models.CandidateDecisionResult{}, false, ErrTokenRequired
	}

	var result models.CandidateDecisionResult
	var changed bool

	err := db.Transaction(ctx, func(ctx context.Context) error {
		tok, err := db.Table("tokens").WhereEq("token", tokStr).First[tokenRow](ctx)
		if err != nil {
			if db.IsNotFound(err) {
				return ErrTokenNotFound
			}
			return fmt.Errorf("buscando token para decisão: %w", err)
		}

		cand, err := db.Table("candidates").WhereEq("token_id", tok.ID).LockForUpdate().First[candidateRow](ctx)
		if err != nil {
			if db.IsNotFound(err) {
				return ErrCandidateNotFound
			}
			return fmt.Errorf("buscando candidato para decisão: %w", err)
		}

		if cand.Decision != nil {
			if *cand.Decision != dec {
				return ErrCandidateAlreadyDecided
			}

			var decidedAt string
			if cand.DecisionAt != nil {
				decidedAt = formatRFC3339(*cand.DecisionAt)
			}
			result = models.CandidateDecisionResult{
				Decision:      dec,
				DecisionAt:    decidedAt,
				CandidateName: cand.Name,
			}
			changed = false
			return nil
		}

		now := date.Now(ctx).UTC()
		actorName := normalizeActor(actor)

		if _, err := db.Table("candidates").WhereEq("id", cand.ID).Update(ctx, db.Values{
			"decision":    dec,
			"decision_at": now,
			"decision_by": actorName,
		}); err != nil {
			return fmt.Errorf("registrando decisão do candidato: %w", err)
		}

		auditAction := AuditCandidateApproved
		if dec == models.DecisionRejected {
			auditAction = AuditCandidateRejected
		}
		if err := recordAuditLog(ctx, actorName, auditAction, auditTargetCandidate, cand.Name, map[string]any{
			"token": tok.Token,
		}); err != nil {
			return err
		}

		result = models.CandidateDecisionResult{
			Decision:      dec,
			DecisionAt:    formatRFC3339(now),
			CandidateName: cand.Name,
		}
		changed = true
		return nil
	})
	if err != nil {
		return models.CandidateDecisionResult{}, false, err
	}

	return result, changed, nil
}

func hasActiveTokenForEmail(ctx context.Context, email, excludeTokenID string) (bool, error) {
	q := db.Table("tokens").
		WhereEq("recipient_email", email).
		WhereEq("revoked", false)
	if excludeTokenID != "" {
		q = q.WhereNe("id", excludeTokenID)
	}
	exists, err := q.Exists(ctx)
	if err != nil {
		return false, fmt.Errorf("verificando token ativo por e-mail: %w", err)
	}
	return exists, nil
}

func insertUniqueCandidateToken(ctx context.Context, email, cleanNote string) (models.CreatedTokenWithEmail, error) {
	for range tokenMaxRetries {
		code, err := GenerateCandidateToken()
		if err != nil {
			return models.CreatedTokenWithEmail{}, ErrTokenGenerationFailed
		}

		taken, err := db.Table("tokens").WhereEq("token", code).Exists(ctx)
		if err != nil {
			return models.CreatedTokenWithEmail{}, fmt.Errorf("verificando unicidade do token: %w", err)
		}
		if taken {
			continue
		}

		now := date.Now(ctx).UTC()
		id := uuid.NewV7().String()

		// Savepoint evita que uma colisão concorrente aborte a transação externa no PostgreSQL.
		insertErr := db.Transaction(ctx, func(ctx context.Context) error {
			return db.Table("tokens").Insert(ctx, db.Values{
				"id":              id,
				"token":           code,
				"role":            "candidate",
				"note":            cleanNote,
				"recipient_email": email,
				"revoked":         false,
				"revoked_at":      nil,
				"email_sent_at":   nil,
				"created_at":      now,
			})
		})
		if insertErr == nil {
			return models.CreatedTokenWithEmail{
				ID:             id,
				Token:          code,
				RecipientEmail: email,
				Note:           cleanNote,
				CreatedAt:      formatRFC3339(now),
			}, nil
		}

		if db.IsUniqueViolation(insertErr) {
			active, checkErr := hasActiveTokenForEmail(ctx, email, "")
			if checkErr != nil {
				return models.CreatedTokenWithEmail{}, checkErr
			}
			if active {
				return models.CreatedTokenWithEmail{}, ErrEmailAlreadyHasActiveToken
			}
			continue
		}

		return models.CreatedTokenWithEmail{}, fmt.Errorf("inserindo token: %w", insertErr)
	}

	return models.CreatedTokenWithEmail{}, ErrTokenGenerationFailed
}
