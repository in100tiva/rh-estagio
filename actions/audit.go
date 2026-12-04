package actions

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"
	"uuid"

	"go.laravel.com/date"
	"go.laravel.com/db"

	"app/models"
)

// Ações de auditoria administrativa correspondentes a AuditAction em src/lib/types.ts.
const (
	AuditTokenCreate               = "token.create"
	AuditTokenRevoke               = "token.revoke"
	AuditTokenRestore              = "token.restore"
	AuditTokenDelete               = "token.delete"
	AuditTokenInvited              = "token.invited"
	AuditTokenBulkInvited          = "token.bulk_invited"
	AuditCandidateDeadlineExtended = "candidate.deadline_extended"
	AuditCandidateEmailResent      = "candidate.email_resent"
	AuditCandidateApproved         = "candidate.approved"
	AuditCandidateRejected         = "candidate.rejected"
	AuditTemplateUpdated           = "template.updated"
)

const (
	auditTargetToken     = "token"
	auditTargetCandidate = "candidate"
)

type auditLogRow struct {
	ID            string    `db:"id"`
	ActorUsername string    `db:"actor_username"`
	Action        string    `db:"action"`
	TargetType    string    `db:"target_type"`
	TargetLabel   string    `db:"target_label"`
	Metadata      string    `db:"metadata"`
	CreatedAt     time.Time `db:"created_at"`
}

// ListAuditLogAdmin lista os registros imutáveis da trilha de auditoria do mais recente para o mais antigo.
func ListAuditLogAdmin(ctx context.Context, limit int) ([]models.AuditEntry, error) {
	if limit < 1 {
		limit = 1
	} else if limit > 500 {
		limit = 500
	}

	rows, err := db.Select[auditLogRow](ctx,
		`select id, actor_username, action, target_type, target_label, metadata, created_at
		 from audit_log
		 order by created_at desc, id desc
		 limit ?`,
		limit,
	)
	if err != nil {
		return nil, fmt.Errorf("listando trilha de auditoria: %w", err)
	}

	entries := make([]models.AuditEntry, 0, len(rows))
	for _, row := range rows {
		meta := map[string]any{}
		if strings.TrimSpace(row.Metadata) != "" {
			if err := json.Unmarshal([]byte(row.Metadata), &meta); err != nil {
				meta = map[string]any{}
			}
		}
		if meta == nil {
			meta = map[string]any{}
		}

		entries = append(entries, models.AuditEntry{
			ID:            row.ID,
			ActorUsername: row.ActorUsername,
			Action:        row.Action,
			TargetType:    row.TargetType,
			TargetLabel:   row.TargetLabel,
			Metadata:      meta,
			CreatedAt:     formatRFC3339(row.CreatedAt),
		})
	}

	return entries, nil
}

// recordAuditLog insere um evento append-only em audit_log sem nunca alterar ou remover registros existentes.
func recordAuditLog(ctx context.Context, actor, action, targetType, targetLabel string, metadata map[string]any) error {
	if metadata == nil {
		metadata = map[string]any{}
	}
	encoded, err := json.Marshal(metadata)
	if err != nil {
		return fmt.Errorf("serializando metadata de auditoria: %w", err)
	}

	return db.Table("audit_log").Insert(ctx, db.Values{
		"id":             uuid.NewV7().String(),
		"actor_username": normalizeActor(actor),
		"action":         action,
		"target_type":    targetType,
		"target_label":   targetLabel,
		"metadata":       string(encoded),
		"created_at":     date.Now(ctx).UTC(),
	})
}
