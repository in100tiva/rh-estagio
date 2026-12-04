package actions

import (
	"context"
	"fmt"
	"strings"
	"time"

	"go.laravel.com/date"
	"go.laravel.com/db"

	"app/models"
)

// EmailTarget reúne os dados resolvidos de um token e seu candidato para disparo de e-mail externo.
type EmailTarget struct {
	TokenID             string     `json:"token_id"`
	Token               string     `json:"token"`
	Revoked             bool       `json:"revoked"`
	TokenRecipientEmail *string    `json:"token_recipient_email"`
	CandidateID         *string    `json:"candidate_id"`
	CandidateName       string     `json:"candidate_name"`
	CandidateEmail      *string    `json:"candidate_email"`
	Deadline            *time.Time `json:"deadline"`
	Decision            *string    `json:"decision"`
	RecipientEmail      string     `json:"recipient_email"`
	TargetLabel         string     `json:"target_label"`
}

type emailTemplateRow struct {
	Kind      string    `db:"kind"`
	Subject   string    `db:"subject"`
	BodyText  string    `db:"body_text"`
	UpdatedAt time.Time `db:"updated_at"`
	UpdatedBy *string   `db:"updated_by"`
}

type emailTargetJoinedRow struct {
	TokenID             string     `db:"token_id"`
	Token               string     `db:"token"`
	Revoked             bool       `db:"revoked"`
	TokenRecipientEmail *string    `db:"token_recipient_email"`
	CandidateID         *string    `db:"candidate_id"`
	CandidateName       *string    `db:"candidate_name"`
	CandidateEmail      *string    `db:"candidate_email"`
	Deadline            *time.Time `db:"deadline"`
	Decision            *string    `db:"decision"`
}

// GetEmailTemplate retorna o template de e-mail para o kind especificado.
func GetEmailTemplate(ctx context.Context, kind string) (models.EmailTemplate, error) {
	k := strings.TrimSpace(kind)
	if !isValidTemplateKind(k) {
		return models.EmailTemplate{}, ErrTemplateNotFound
	}

	row, err := db.Table("email_templates").WhereEq("kind", k).First[emailTemplateRow](ctx)
	if err != nil {
		if db.IsNotFound(err) {
			return models.EmailTemplate{}, ErrTemplateNotFound
		}
		return models.EmailTemplate{}, fmt.Errorf("carregando template de e-mail: %w", err)
	}

	return emailTemplateRowToDTO(row), nil
}

// UpdateEmailTemplate valida assunto e corpo, atualiza o template salvo e registra auditoria.
func UpdateEmailTemplate(ctx context.Context, actor, kind, subject, bodyText string) (models.EmailTemplate, error) {
	k := strings.TrimSpace(kind)
	if !isValidTemplateKind(k) {
		return models.EmailTemplate{}, ErrTemplateNotFound
	}

	subj := strings.TrimSpace(subject)
	if subj == "" {
		return models.EmailTemplate{}, ErrInvalidSubject
	}
	body := strings.TrimSpace(bodyText)
	if body == "" {
		return models.EmailTemplate{}, ErrInvalidBody
	}

	return db.TransactionValue(ctx, func(ctx context.Context) (models.EmailTemplate, error) {
		exists, err := db.Table("email_templates").WhereEq("kind", k).Exists(ctx)
		if err != nil {
			return models.EmailTemplate{}, fmt.Errorf("verificando template de e-mail: %w", err)
		}
		if !exists {
			return models.EmailTemplate{}, ErrTemplateNotFound
		}

		now := date.Now(ctx).UTC()
		actorName := normalizeActor(actor)

		if _, err := db.Table("email_templates").WhereEq("kind", k).Update(ctx, db.Values{
			"subject":    subj,
			"body_text":  body,
			"updated_at": now,
			"updated_by": actorName,
		}); err != nil {
			return models.EmailTemplate{}, fmt.Errorf("atualizando template de e-mail: %w", err)
		}

		if err := recordAuditLog(ctx, actorName, AuditTemplateUpdated, auditTargetToken, k, map[string]any{
			"kind": k,
		}); err != nil {
			return models.EmailTemplate{}, err
		}

		return models.EmailTemplate{
			Kind:      k,
			Subject:   subj,
			BodyText:  body,
			UpdatedAt: formatRFC3339(now),
			UpdatedBy: &actorName,
		}, nil
	})
}

// PrepareEmailTarget resolve o token e os dados opcionais de candidato para o serviço de e-mail HTTP.
func PrepareEmailTarget(ctx context.Context, rawToken string) (EmailTarget, error) {
	tokStr := normalizeToken(rawToken)
	if tokStr == "" {
		return EmailTarget{}, ErrTokenRequired
	}

	row, err := db.SelectOne[emailTargetJoinedRow](ctx,
		`select
			t.id as token_id,
			t.token as token,
			t.revoked as revoked,
			t.recipient_email as token_recipient_email,
			c.id as candidate_id,
			c.name as candidate_name,
			c.email as candidate_email,
			c.deadline as deadline,
			c.decision as decision
		 from tokens t
		 left join candidates c on c.token_id = t.id
		 where t.token = ?`,
		tokStr,
	)
	if err != nil {
		if db.IsNotFound(err) {
			return EmailTarget{}, ErrTokenNotFound
		}
		return EmailTarget{}, fmt.Errorf("preparando destinatário de e-mail: %w", err)
	}

	candidateName := ""
	if row.CandidateName != nil {
		candidateName = *row.CandidateName
	}

	recipient := ""
	if row.CandidateEmail != nil && strings.TrimSpace(*row.CandidateEmail) != "" {
		recipient = strings.TrimSpace(*row.CandidateEmail)
	} else if row.TokenRecipientEmail != nil && strings.TrimSpace(*row.TokenRecipientEmail) != "" {
		recipient = strings.TrimSpace(*row.TokenRecipientEmail)
	}

	targetLabel := row.Token
	if candidateName != "" {
		targetLabel = candidateName
	}

	return EmailTarget{
		TokenID:             row.TokenID,
		Token:               row.Token,
		Revoked:             row.Revoked,
		TokenRecipientEmail: row.TokenRecipientEmail,
		CandidateID:         row.CandidateID,
		CandidateName:       candidateName,
		CandidateEmail:      row.CandidateEmail,
		Deadline:            row.Deadline,
		Decision:            row.Decision,
		RecipientEmail:      recipient,
		TargetLabel:         targetLabel,
	}, nil
}

// RecordEmailSent marca tokens.email_sent_at e registra auditoria somente após confirmação de envio HTTP.
func RecordEmailSent(ctx context.Context, actor, kind, targetToken, targetLabel, recipientEmail, resendID string) error {
	tokStr := normalizeToken(targetToken)
	if tokStr == "" {
		return ErrTokenRequired
	}

	k := strings.ToLower(strings.TrimSpace(kind))
	email := normalizeEmail(recipientEmail)
	label := strings.TrimSpace(targetLabel)
	if label == "" {
		label = tokStr
	}

	return db.Transaction(ctx, func(ctx context.Context) error {
		now := date.Now(ctx).UTC()

		switch k {
		case "invite":
			if _, err := db.Table("tokens").WhereEq("token", tokStr).Update(ctx, db.Values{
				"email_sent_at": now,
			}); err != nil {
				return fmt.Errorf("atualizando email_sent_at do token: %w", err)
			}

			return recordAuditLog(ctx, actor, AuditTokenInvited, auditTargetToken, tokStr, map[string]any{
				"recipient_email": email,
				"resend_id":       resendID,
			})
		case "resend":
			if _, err := db.Table("tokens").WhereEq("token", tokStr).Update(ctx, db.Values{
				"email_sent_at": now,
			}); err != nil {
				return fmt.Errorf("atualizando email_sent_at no reenvio: %w", err)
			}

			return recordAuditLog(ctx, actor, AuditCandidateEmailResent, auditTargetCandidate, label, map[string]any{
				"token":           tokStr,
				"recipient_email": email,
				"resend_id":       resendID,
			})
		default:
			return nil
		}
	})
}

func isValidTemplateKind(kind string) bool {
	return kind == models.TemplateTokenInvite ||
		kind == models.TemplateResultApproved ||
		kind == models.TemplateResultRejected
}

func emailTemplateRowToDTO(row emailTemplateRow) models.EmailTemplate {
	return models.EmailTemplate{
		Kind:      row.Kind,
		Subject:   row.Subject,
		BodyText:  row.BodyText,
		UpdatedAt: formatRFC3339(row.UpdatedAt),
		UpdatedBy: row.UpdatedBy,
	}
}
