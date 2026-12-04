package migrations

import (
	"context"

	"go.laravel.com/db"
	"go.laravel.com/schema"
)

// createRHTables cria as tabelas principais da plataforma de estágio de forma portável entre SQLite e PostgreSQL.
func createRHTables(ctx context.Context) error {
	if err := schema.Create(ctx, "tokens", func(table *schema.Blueprint) {
		table.String("id").Length(36).Primary()
		table.String("token").Unique()
		table.String("role").Default("candidate")
		table.Text("note").Default("")
		table.String("recipient_email").Nullable()
		table.Boolean("revoked").Default(false)
		table.Timestamp("revoked_at").Nullable()
		table.Timestamp("email_sent_at").Nullable()
		table.Timestamp("created_at")

		table.Check("tokens_role_check", "role = 'candidate'")
	}); err != nil {
		return err
	}

	var activeEmailIndexSQL string
	switch db.From(ctx).Dialect() {
	case db.SQLite:
		activeEmailIndexSQL = "create unique index tokens_recipient_email_active_unique on tokens (recipient_email) where revoked = 0 and recipient_email is not null"
	case db.Postgres:
		activeEmailIndexSQL = "create unique index tokens_recipient_email_active_unique on tokens (recipient_email) where revoked = false and recipient_email is not null"
	default:
		activeEmailIndexSQL = "create index tokens_recipient_email_active_unique on tokens (recipient_email)"
	}
	if _, err := db.Exec(ctx, activeEmailIndexSQL); err != nil {
		return err
	}

	if err := schema.Create(ctx, "candidates", func(table *schema.Blueprint) {
		table.String("id").Length(36).Primary()
		table.String("token_id").Length(36).Unique()
		table.String("name")
		table.Integer("age")
		table.String("phone")
		table.String("email")
		table.Timestamp("registered_at")
		table.Timestamp("deadline")
		table.String("decision").Nullable()
		table.Timestamp("decision_at").Nullable()
		table.String("decision_by").Nullable()

		table.Foreign("token_id").References("tokens", "id").RestrictOnDelete()
		table.Check("candidates_age_check", "age >= 16 and age <= 80")
		table.Check("candidates_decision_check", "decision is null or decision in ('approved', 'rejected')")
	}); err != nil {
		return err
	}

	if err := schema.Create(ctx, "submissions", func(table *schema.Blueprint) {
		table.String("id").Length(36).Primary()
		table.String("candidate_id").Length(36).Unique()
		table.Text("url")
		table.Timestamp("submitted_at")
		table.Timestamp("updated_at")

		table.Foreign("candidate_id").References("candidates", "id").CascadeOnDelete()
	}); err != nil {
		return err
	}

	if err := schema.Create(ctx, "admins", func(table *schema.Blueprint) {
		table.String("github_username").Primary()
		table.Text("note").Default("")
		table.Timestamp("created_at")
	}); err != nil {
		return err
	}

	if err := schema.Create(ctx, "audit_log", func(table *schema.Blueprint) {
		table.String("id").Length(36).Primary()
		table.String("actor_username")
		table.String("action")
		table.String("target_type")
		table.String("target_label")
		table.Text("metadata").Default("{}")
		table.Timestamp("created_at")

		table.Index("created_at")
	}); err != nil {
		return err
	}

	return schema.Create(ctx, "email_templates", func(table *schema.Blueprint) {
		table.String("kind").Primary()
		table.String("subject")
		table.Text("body_text")
		table.Timestamp("updated_at")
		table.String("updated_by").Nullable()
	})
}
