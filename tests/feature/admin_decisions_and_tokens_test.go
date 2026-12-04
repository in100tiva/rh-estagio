package feature_test

import (
	"strings"
	"testing"
	"time"

	"go.laravel.com/auth/social"
	"go.laravel.com/db"

	"app/actions"
	"app/models"
	"app/tests"
)

func TestAdminSetCandidateDecisionIdempotentAndImmutable(t *testing.T) {
	client := tests.New(t)
	decidedAt := time.Date(2026, 5, 18, 16, 0, 0, 0, time.UTC)
	client.TravelTo(decidedAt)

	admin := client.NewBrowser()
	admin.FakeSocial(social.GitHub, &social.Profile{ID: "1", Nickname: "in100tiva"}).
		WithoutRedirects().
		Get("/auth/github/callback").
		AssertRedirect("/")

	tok := admin.PostJSON("/api/admin/tokens", map[string]any{
		"recipient_email": "lucas@example.com",
		"note":            "Decisão",
	}).AssertOK().JSON[models.CreatedTokenWithEmail]()

	cand := client.NewBrowser()
	cand.PostJSON("/api/candidate/register", map[string]any{
		"token": tok.Token,
		"name":  "Lucas Lima",
		"age":   23,
		"phone": "(11) 97777-6666",
		"email": "lucas@example.com",
	}).AssertOK()

	// Marca approved -> 200, grava decision, decision_at, decision_by e 1 entrada candidate.approved no audit_log.
	res1 := admin.PostJSON("/api/admin/candidates/"+tok.Token+"/decision", map[string]any{
		"decision": models.DecisionApproved,
	}).AssertOK().JSON[models.CandidateDecisionResult]()

	if res1.Decision != models.DecisionApproved ||
		res1.DecisionAt != decidedAt.Format(time.RFC3339) ||
		res1.CandidateName != "Lucas Lima" {
		t.Fatalf("resultado inesperado de decisão: %+v", res1)
	}

	client.AssertDatabaseHas("candidates", db.Values{
		"name":        "Lucas Lima",
		"decision":    models.DecisionApproved,
		"decision_by": "in100tiva",
	})
	client.AssertDatabaseHas("audit_log", db.Values{
		"actor_username": "in100tiva",
		"action":         actions.AuditCandidateApproved,
		"target_type":    "candidate",
		"target_label":   "Lucas Lima",
	})

	// Reenviar approved é idempotente (200 sem duplicar audit_log).
	client.Travel(15 * time.Minute)
	res2 := admin.PostJSON("/api/admin/candidates/"+tok.Token+"/decision", map[string]any{
		"decision": models.DecisionApproved,
	}).AssertOK().JSON[models.CandidateDecisionResult]()

	if res2.DecisionAt != res1.DecisionAt {
		t.Fatalf("esperava decision_at preservado na chamada idempotente: %+v vs %+v", res2, res1)
	}

	approvedCount, err := db.Table("audit_log").
		WhereEq("action", actions.AuditCandidateApproved).
		Count(client.Context())
	if err != nil {
		t.Fatalf("erro ao contar audit_log: %v", err)
	}
	if approvedCount != 1 {
		t.Fatalf("esperava 1 registro candidate.approved no audit_log, obteve %d", approvedCount)
	}

	// Tentar alterar para rejected retorna 409 CANDIDATE_ALREADY_DECIDED.
	admin.PostJSON("/api/admin/candidates/"+tok.Token+"/decision", map[string]any{
		"decision": models.DecisionRejected,
	}).AssertConflict().AssertExactJSON(map[string]string{"error": actions.CodeCandidateAlreadyDecided})

	client.AssertDatabaseMissing("audit_log", db.Values{
		"action": actions.AuditCandidateRejected,
	})
}

func TestAdminTokenBulkCreateDeleteAndRestore(t *testing.T) {
	client := tests.New(t)

	admin := client.NewBrowser()
	admin.FakeSocial(social.GitHub, &social.Profile{ID: "1", Nickname: "in100tiva"}).
		WithoutRedirects().
		Get("/auth/github/callback").
		AssertRedirect("/")

	// bulk_create_candidate_tokens: válidos, vazios, inválidos e duplicados; formato CAND-XXXXXX sem 0/O/1/I.
	bulk := admin.PostJSON("/api/admin/tokens/bulk", map[string]any{
		"emails": []string{
			"alice@example.com",
			"   ",
			"formato-invalido",
			"ALICE@example.com",
			"bob@example.com",
		},
		"note": "Lote 2026",
	}).AssertOK().JSON[[]models.BulkCreateResult]()

	if len(bulk) != 5 {
		t.Fatalf("esperava 5 resultados no lote, obteve %d", len(bulk))
	}
	if bulk[0].Status != models.BulkStatusCreated || bulk[0].Token == nil {
		t.Fatalf("item 0 esperado created: %+v", bulk[0])
	}
	if bulk[1].Status != models.BulkStatusError || bulk[1].ErrorCode == nil || *bulk[1].ErrorCode != "EMPTY" {
		t.Fatalf("item 1 esperado EMPTY: %+v", bulk[1])
	}
	if bulk[2].Status != models.BulkStatusError || bulk[2].ErrorCode == nil || *bulk[2].ErrorCode != "INVALID_FORMAT" {
		t.Fatalf("item 2 esperado INVALID_FORMAT: %+v", bulk[2])
	}
	if bulk[3].Status != models.BulkStatusError || bulk[3].ErrorCode == nil || *bulk[3].ErrorCode != "ALREADY_INVITED" {
		t.Fatalf("item 3 esperado ALREADY_INVITED: %+v", bulk[3])
	}
	if bulk[4].Status != models.BulkStatusCreated || bulk[4].Token == nil {
		t.Fatalf("item 4 esperado created: %+v", bulk[4])
	}

	tokAlice := *bulk[0].Token
	tokBob := *bulk[4].Token

	for _, tok := range []string{tokAlice, tokBob} {
		if !strings.HasPrefix(tok, "CAND-") || len(tok) != 11 {
			t.Fatalf("formato de token inválido: %q", tok)
		}
		suffix := strings.TrimPrefix(tok, "CAND-")
		if strings.ContainsAny(suffix, "0O1I") {
			t.Fatalf("token %q contém caractere ambíguo (0/O/1/I)", tok)
		}
	}

	client.AssertDatabaseHas("audit_log", db.Values{
		"action":       actions.AuditTokenBulkInvited,
		"target_label": "2/5",
	})

	// delete_candidate_token em token ativo -> 409 TOKEN_NOT_REVOKED.
	admin.DeleteJSON("/api/admin/tokens/"+tokAlice).
		AssertConflict().
		AssertExactJSON(map[string]string{"error": actions.CodeTokenNotRevoked})

	// Candidato se cadastra em tokBob; após revogação, DELETE -> 409 TOKEN_HAS_CANDIDATE.
	cand := client.NewBrowser()
	cand.PostJSON("/api/candidate/register", map[string]any{
		"token": tokBob,
		"name":  "Bob Santos",
		"age":   24,
		"phone": "(11) 96666-5555",
		"email": "bob@example.com",
	}).AssertOK()

	admin.PostJSON("/api/admin/tokens/"+tokBob+"/revoke", nil).AssertNoContent()
	admin.DeleteJSON("/api/admin/tokens/"+tokBob).
		AssertConflict().
		AssertExactJSON(map[string]string{"error": actions.CodeTokenHasCandidate})
	client.AssertDatabaseHas("tokens", db.Values{"token": tokBob})

	// Token revogado sem candidato -> 204, remove do banco e registra token.delete no audit_log.
	admin.PostJSON("/api/admin/tokens/"+tokAlice+"/revoke", nil).AssertNoContent()
	admin.DeleteJSON("/api/admin/tokens/"+tokAlice).AssertNoContent()
	client.AssertDatabaseMissing("tokens", db.Values{"token": tokAlice})
	client.AssertDatabaseHas("audit_log", db.Values{
		"action":       actions.AuditTokenDelete,
		"target_label": tokAlice,
	})

	// restore_candidate_token: 409 EMAIL_ALREADY_HAS_ACTIVE_TOKEN se e-mail tiver outro token ativo; restaura quando livre.
	carol1 := admin.PostJSON("/api/admin/tokens", map[string]any{
		"recipient_email": "carol@example.com",
		"note":            "1o convite",
	}).AssertOK().JSON[models.CreatedTokenWithEmail]()

	admin.PostJSON("/api/admin/tokens/"+carol1.Token+"/revoke", nil).AssertNoContent()

	carol2 := admin.PostJSON("/api/admin/tokens", map[string]any{
		"recipient_email": "carol@example.com",
		"note":            "2o convite",
	}).AssertOK().JSON[models.CreatedTokenWithEmail]()

	admin.PostJSON("/api/admin/tokens/"+carol1.Token+"/restore", nil).
		AssertConflict().
		AssertExactJSON(map[string]string{"error": actions.CodeEmailAlreadyHasActiveToken})

	admin.PostJSON("/api/admin/tokens/"+carol2.Token+"/revoke", nil).AssertNoContent()
	admin.PostJSON("/api/admin/tokens/"+carol1.Token+"/restore", nil).AssertNoContent()

	client.AssertDatabaseHas("tokens", db.Values{
		"token":   carol1.Token,
		"revoked": false,
	})
	client.AssertDatabaseHas("audit_log", db.Values{
		"action":       actions.AuditTokenRestore,
		"target_label": carol1.Token,
	})
}
