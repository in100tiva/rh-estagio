package models

// WhoamiAdmin representa o estado da sessão administrativa autenticada via GitHub.
type WhoamiAdmin struct {
	GitHubUsername *string `json:"github_username" db:"github_username"`
	IsAdmin        bool    `json:"is_admin"`
}

// AuditEntry representa um registro imutável da trilha de auditoria administrativa.
type AuditEntry struct {
	ID            string         `json:"id"`
	ActorUsername string         `json:"actor_username"`
	Action        string         `json:"action"`
	TargetType    string         `json:"target_type"`
	TargetLabel   string         `json:"target_label"`
	Metadata      map[string]any `json:"metadata"`
	CreatedAt     string         `json:"created_at"`
}
