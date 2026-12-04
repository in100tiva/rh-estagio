package actions_test

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/db/sqlite"
	"go.laravel.com/laraveltest"

	"app/actions"
	"app/database/migrations"
	"app/database/seeders"
	"app/models"
)

func newTestClient(t *testing.T) *laraveltest.Client {
	t.Helper()

	return laraveltest.New(t, laravel.Options{
		Drivers:    []db.Driver{sqlite.Driver},
		Migrations: migrations.All,
		Seeders:    seeders.All,
	}, laraveltest.Env(map[string]string{
		"APP_ENV":              "testing",
		"APP_DEBUG":            "true",
		"APP_URL":              "http://localhost:8000",
		"DATABASE_URL":         "sqlite::memory:",
		"BROADCAST_CONNECTION": "discard",
		"CACHE_STORE":          "memory",
		"OTEL_SDK_DISABLED":    "true",
		"QUEUE_CONNECTION":     "sync",
		"SESSION_DRIVER":       "memory",
	}), laraveltest.RefreshDatabase)
}

func assertDomainCode(t *testing.T, err error, wantCode string, wantStatus int) {
	t.Helper()
	if err == nil {
		t.Fatalf("esperava erro %s (%d), obteve nil", wantCode, wantStatus)
	}
	var de *actions.DomainError
	if !errors.As(err, &de) {
		t.Fatalf("esperava *actions.DomainError (%s), obteve %T: %v", wantCode, err, err)
	}
	if de.Code != wantCode {
		t.Fatalf("código de erro = %q, esperava %q (msg: %s)", de.Code, wantCode, de.Message)
	}
	if de.StatusCode() != wantStatus {
		t.Fatalf("status HTTP = %d, esperava %d para código %s", de.StatusCode(), wantStatus, wantCode)
	}
}

func TestValidateRepoURL(t *testing.T) {
	valid := []string{
		"https://github.com/user/repo",
		"  https://www.github.com/user/repo  ",
		"https://gitlab.com/org/sub/repo",
		"https://www.gitlab.com/org/repo",
		"https://bitbucket.org/team/repo",
		"https://www.bitbucket.org/team/repo",
	}
	for _, u := range valid {
		got, err := actions.ValidateRepoURL(u)
		if err != nil {
			t.Errorf("ValidateRepoURL(%q) falhou inesperadamente: %v", u, err)
		}
		if got != strings.TrimSpace(u) {
			t.Errorf("ValidateRepoURL(%q) = %q, esperava %q", u, got, strings.TrimSpace(u))
		}
	}

	invalid := []string{
		"",
		"   ",
		"http://github.com/user/repo",
		"ftp://github.com/user/repo",
		"https://sub.github.com/user/repo",
		"https://evilgithub.com/user/repo",
		"https://github.com:8443/user/repo",
		"https://user:pass@github.com/user/repo",
		"https://user@github.com/user/repo",
		"https://github.com",
		"https://github.com/",
		"https://github.com/user/my repo",
		"github.com/user/repo",
	}
	for _, u := range invalid {
		_, err := actions.ValidateRepoURL(u)
		assertDomainCode(t, err, actions.CodeInvalidRepoURL, 400)
	}
}

func TestGenerateCandidateToken(t *testing.T) {
	forbidden := "0O1I"
	seen := make(map[string]bool, 200)

	for range 200 {
		tok, err := actions.GenerateCandidateToken()
		if err != nil {
			t.Fatalf("GenerateCandidateToken falhou: %v", err)
		}
		if !strings.HasPrefix(tok, "CAND-") || len(tok) != 11 {
			t.Fatalf("formato inválido: %q", tok)
		}
		suffix := strings.TrimPrefix(tok, "CAND-")
		if strings.ContainsAny(suffix, forbidden) {
			t.Fatalf("token %q contém caractere ambíguo", tok)
		}
		seen[tok] = true
	}
	if len(seen) < 195 {
		t.Fatalf("baixa entropia na geração: apenas %d únicos em 200", len(seen))
	}
}

func TestMigrationsSeedsAndAdminWhitelist(t *testing.T) {
	client := newTestClient(t)
	ctx := client.Context()

	ok, err := actions.IsAdmin(ctx, "  IN100TIVA ")
	if err != nil || !ok {
		t.Fatalf("IsAdmin(in100tiva) = (%v, %v), esperava (true, nil)", ok, err)
	}
	ok, err = actions.IsAdmin(ctx, "outro")
	if err != nil || ok {
		t.Fatalf("IsAdmin(outro) = (%v, %v), esperava (false, nil)", ok, err)
	}

	// Seeder deve ser idempotente quando rodado novamente.
	if err := seeders.SeedDefaults(ctx); err != nil {
		t.Fatalf("SeedDefaults repetido falhou: %v", err)
	}

	for _, kind := range []string{models.TemplateTokenInvite, models.TemplateResultApproved, models.TemplateResultRejected} {
		tmpl, err := actions.GetEmailTemplate(ctx, kind)
		if err != nil {
			t.Fatalf("GetEmailTemplate(%q) falhou: %v", kind, err)
		}
		if tmpl.Subject == "" || tmpl.BodyText == "" {
			t.Fatalf("template %q veio vazio", kind)
		}
		if _, err := time.Parse(time.RFC3339, tmpl.UpdatedAt); err != nil {
			t.Fatalf("UpdatedAt %q não é RFC3339 válido: %v", tmpl.UpdatedAt, err)
		}
	}

	_, err = actions.GetEmailTemplate(ctx, "inexistente")
	assertDomainCode(t, err, actions.CodeTemplateNotFound, 404)
}

func TestCandidateLifecycleAndTimeTravel(t *testing.T) {
	client := newTestClient(t)
	ctx := client.Context()
	fixedNow := time.Date(2026, 12, 3, 15, 0, 0, 0, time.UTC)
	client.TravelTo(fixedNow)

	created, err := actions.CreateCandidateToken(ctx, "in100tiva", "Ana.Dev@Example.com ", "Indicação")
	if err != nil {
		t.Fatalf("CreateCandidateToken falhou: %v", err)
	}
	if created.RecipientEmail != "ana.dev@example.com" {
		t.Fatalf("RecipientEmail = %q, esperava lowercase", created.RecipientEmail)
	}

	// Duplicado ativo para mesmo e-mail deve retornar 409.
	_, err = actions.CreateCandidateToken(ctx, "in100tiva", "ana.dev@example.com", "Duplicado")
	assertDomainCode(t, err, actions.CodeEmailAlreadyHasActiveToken, 409)

	// Valida token antes de cadastrar.
	val, err := actions.ValidateToken(ctx, strings.ToLower(created.Token))
	if err != nil {
		t.Fatalf("ValidateToken falhou: %v", err)
	}
	if val.HasProfile || val.CandidateID != nil {
		t.Fatalf("esperava token sem perfil: %+v", val)
	}

	// Submit antes do cadastro falha.
	_, err = actions.SubmitURL(ctx, created.Token, "https://github.com/ana/todo")
	assertDomainCode(t, err, actions.CodeCandidateNotRegistered, 400)

	// Validações de cadastro.
	_, err = actions.RegisterCandidate(ctx, actions.RegisterCandidateInput{
		Token: created.Token, Name: "Ana", Age: 20, Phone: "(11) 91234-5678", Email: "ana@example.com",
	})
	assertDomainCode(t, err, actions.CodeInvalidName, 400)

	_, err = actions.RegisterCandidate(ctx, actions.RegisterCandidateInput{
		Token: created.Token, Name: "Ana Clara", Age: 15, Phone: "(11) 91234-5678", Email: "ana@example.com",
	})
	assertDomainCode(t, err, actions.CodeInvalidAge, 400)

	_, err = actions.RegisterCandidate(ctx, actions.RegisterCandidateInput{
		Token: created.Token, Name: "Ana Clara", Age: 21, Phone: "123", Email: "ana@example.com",
	})
	assertDomainCode(t, err, actions.CodeInvalidPhone, 400)

	reg, err := actions.RegisterCandidate(ctx, actions.RegisterCandidateInput{
		Token: created.Token, Name: "Ana Clara Silva", Age: 21, Phone: "(11) 91234-5678", Email: "ana@example.com",
	})
	if err != nil {
		t.Fatalf("RegisterCandidate falhou: %v", err)
	}
	wantDeadline := fixedNow.Add(7 * 24 * time.Hour).Format(time.RFC3339)
	if reg.Deadline != wantDeadline {
		t.Fatalf("deadline = %q, esperava %q", reg.Deadline, wantDeadline)
	}

	// Cadastro duplicado retorna 409.
	_, err = actions.RegisterCandidate(ctx, actions.RegisterCandidateInput{
		Token: created.Token, Name: "Ana Clara Silva", Age: 21, Phone: "(11) 91234-5678", Email: "ana@example.com",
	})
	assertDomainCode(t, err, actions.CodeCandidateAlreadyRegistered, 409)

	// Primeira entrega.
	sub1, err := actions.SubmitURL(ctx, created.Token, "https://github.com/ana/todo-v1")
	if err != nil || !sub1.IsNew {
		t.Fatalf("SubmitURL inicial = (%+v, %v), esperava is_new=true", sub1, err)
	}

	// Avança 2 horas e atualiza entrega preservando submitted_at.
	client.Travel(2 * time.Hour)
	sub2, err := actions.SubmitURL(ctx, created.Token, "https://gitlab.com/ana/todo-v2")
	if err != nil || sub2.IsNew {
		t.Fatalf("SubmitURL update = (%+v, %v), esperava is_new=false", sub2, err)
	}
	if sub2.SubmittedAt != sub1.SubmittedAt || sub2.UpdatedAt == sub1.UpdatedAt {
		t.Fatalf("esperava submitted_at preservado e updated_at atualizado: sub1=%+v sub2=%+v", sub1, sub2)
	}

	// Dashboard deve refletir perfil + entrega.
	dash, err := actions.GetCandidateDashboard(ctx, created.Token)
	if err != nil || dash.Profile == nil || dash.Submission == nil || dash.Submission.URL != "https://gitlab.com/ana/todo-v2" {
		t.Fatalf("GetCandidateDashboard inesperado: %+v, err=%v", dash, err)
	}

	// ListCandidatesAdmin e ListTokensAdmin devem retornar uso e entrega.
	cands, err := actions.ListCandidatesAdmin(ctx)
	if err != nil || len(cands) != 1 || cands[0].Submission == nil {
		t.Fatalf("ListCandidatesAdmin inesperado: len=%d err=%v", len(cands), err)
	}
	toks, err := actions.ListTokensAdmin(ctx)
	if err != nil || len(toks) != 1 || toks[0].Usage == nil || !toks[0].Usage.HasSubmission {
		t.Fatalf("ListTokensAdmin inesperado: %+v err=%v", toks, err)
	}

	// Avança para além do prazo de 7 dias -> DEADLINE_EXPIRED.
	client.Travel(8 * 24 * time.Hour)
	_, err = actions.SubmitURL(ctx, created.Token, "https://github.com/ana/todo-v3")
	assertDomainCode(t, err, actions.CodeDeadlineExpired, 403)

	// Admin estende prazo em 3 dias a partir de now (já que deadline havia expirado).
	_, err = actions.ExtendDeadlineAdmin(ctx, "in100tiva", created.Token, 0)
	assertDomainCode(t, err, actions.CodeInvalidDays, 400)

	ext, err := actions.ExtendDeadlineAdmin(ctx, "in100tiva", created.Token, 3)
	if err != nil {
		t.Fatalf("ExtendDeadlineAdmin falhou: %v", err)
	}
	wantExt := date.Now(ctx).UTC().Add(3 * 24 * time.Hour).Format(time.RFC3339)
	if ext.NewDeadline != wantExt {
		t.Fatalf("new_deadline = %q, esperava %q", ext.NewDeadline, wantExt)
	}

	// Após extensão, candidato consegue enviar novamente.
	sub3, err := actions.SubmitURL(ctx, created.Token, "https://bitbucket.org/ana/todo-v3")
	if err != nil || sub3.IsNew {
		t.Fatalf("SubmitURL pós-extensão falhou: (%+v, %v)", sub3, err)
	}

	// Decisão final: primeiro grava approved, depois idempotente, depois rejeita alteração.
	dec1, changed, err := actions.SetCandidateDecision(ctx, "in100tiva", created.Token, models.DecisionApproved)
	if err != nil || !changed || dec1.Decision != models.DecisionApproved {
		t.Fatalf("SetCandidateDecision #1 = (%+v, %v, %v)", dec1, changed, err)
	}
	dec2, changed2, err := actions.SetCandidateDecision(ctx, "in100tiva", created.Token, models.DecisionApproved)
	if err != nil || changed2 || dec2.Decision != models.DecisionApproved {
		t.Fatalf("SetCandidateDecision #2 idempotente falhou: (%+v, %v, %v)", dec2, changed2, err)
	}
	_, _, err = actions.SetCandidateDecision(ctx, "in100tiva", created.Token, models.DecisionRejected)
	assertDomainCode(t, err, actions.CodeCandidateAlreadyDecided, 409)

	// Token vinculado a candidato não pode ser excluído mesmo se revogado.
	if err := actions.RevokeCandidateToken(ctx, "in100tiva", created.Token); err != nil {
		t.Fatalf("RevokeCandidateToken falhou: %v", err)
	}
	err = actions.DeleteCandidateToken(ctx, "in100tiva", created.Token)
	assertDomainCode(t, err, actions.CodeTokenHasCandidate, 409)
}

func TestBulkTokensRevokeRestoreDeleteEmailAndAudit(t *testing.T) {
	client := newTestClient(t)
	ctx := client.Context()

	_, err := actions.BulkCreateCandidateTokens(ctx, "in100tiva", nil, "")
	assertDomainCode(t, err, actions.CodeInvalidEmailsArray, 400)

	bulk, err := actions.BulkCreateCandidateTokens(ctx, "in100tiva", []string{
		"",
		"invalido",
		"um@example.com",
		"UM@EXAMPLE.COM",
		"dois@example.com",
	}, "Lote QA")
	if err != nil {
		t.Fatalf("BulkCreateCandidateTokens falhou: %v", err)
	}
	if len(bulk) != 5 {
		t.Fatalf("len(bulk) = %d, esperava 5", len(bulk))
	}
	if bulk[0].Status != "error" || *bulk[0].ErrorCode != "EMPTY" {
		t.Fatalf("item 0 inesperado: %+v", bulk[0])
	}
	if bulk[1].Status != "error" || *bulk[1].ErrorCode != "INVALID_FORMAT" {
		t.Fatalf("item 1 inesperado: %+v", bulk[1])
	}
	if bulk[2].Status != "created" || bulk[2].Token == nil {
		t.Fatalf("item 2 inesperado: %+v", bulk[2])
	}
	if bulk[3].Status != "error" || *bulk[3].ErrorCode != "ALREADY_INVITED" {
		t.Fatalf("item 3 inesperado: %+v", bulk[3])
	}
	if bulk[4].Status != "created" || bulk[4].Token == nil {
		t.Fatalf("item 4 inesperado: %+v", bulk[4])
	}

	tok1 := *bulk[2].Token
	// Não pode deletar antes de revogar.
	err = actions.DeleteCandidateToken(ctx, "in100tiva", tok1)
	assertDomainCode(t, err, actions.CodeTokenNotRevoked, 409)

	// Revoga, cria outro para o mesmo e-mail, tenta restaurar o antigo -> 409.
	if err := actions.RevokeCandidateToken(ctx, "in100tiva", tok1); err != nil {
		t.Fatalf("Revoke falhou: %v", err)
	}
	novo, err := actions.CreateCandidateToken(ctx, "in100tiva", "um@example.com", "Novo")
	if err != nil {
		t.Fatalf("Create após revoke falhou: %v", err)
	}
	err = actions.RestoreCandidateToken(ctx, "in100tiva", tok1)
	assertDomainCode(t, err, actions.CodeEmailAlreadyHasActiveToken, 409)

	// Deleta tok1 sem candidato vinculado.
	if err := actions.DeleteCandidateToken(ctx, "in100tiva", tok1); err != nil {
		t.Fatalf("DeleteCandidateToken falhou: %v", err)
	}
	_, err = actions.ValidateToken(ctx, tok1)
	assertDomainCode(t, err, actions.CodeTokenInvalid, 401)

	// PrepareEmailTarget + RecordEmailSent (invite e resend).
	target, err := actions.PrepareEmailTarget(ctx, novo.Token)
	if err != nil {
		t.Fatalf("PrepareEmailTarget falhou: %v", err)
	}
	if target.RecipientEmail != "um@example.com" || target.TargetLabel != novo.Token {
		t.Fatalf("EmailTarget inesperado: %+v", target)
	}
	if err := actions.RecordEmailSent(ctx, "in100tiva", "invite", target.Token, target.TargetLabel, target.RecipientEmail, "re_123"); err != nil {
		t.Fatalf("RecordEmailSent(invite) falhou: %v", err)
	}
	if err := actions.RecordEmailSent(ctx, "in100tiva", "resend", target.Token, "Um Candidato", target.RecipientEmail, "re_456"); err != nil {
		t.Fatalf("RecordEmailSent(resend) falhou: %v", err)
	}

	tokens, err := actions.ListTokensAdmin(ctx)
	if err != nil || len(tokens) != 2 {
		t.Fatalf("ListTokensAdmin = (%d, %v), esperava 2 tokens", len(tokens), err)
	}
	if tokens[0].EmailSentAt == nil && tokens[1].EmailSentAt == nil {
		t.Fatalf("esperava email_sent_at preenchido em pelo menos um token")
	}

	// UpdateEmailTemplate + validação.
	_, err = actions.UpdateEmailTemplate(ctx, "in100tiva", "token_invite", "   ", "body")
	assertDomainCode(t, err, actions.CodeInvalidSubject, 400)
	_, err = actions.UpdateEmailTemplate(ctx, "in100tiva", "token_invite", "Assunto", "")
	assertDomainCode(t, err, actions.CodeInvalidBody, 400)
	updatedTmpl, err := actions.UpdateEmailTemplate(ctx, "in100tiva", "token_invite", "Novo Assunto", "Novo Corpo {{token}}")
	if err != nil || updatedTmpl.Subject != "Novo Assunto" {
		t.Fatalf("UpdateEmailTemplate = (%+v, %v)", updatedTmpl, err)
	}

	// ListAuditLogAdmin ordenado DESC + clamp.
	audits, err := actions.ListAuditLogAdmin(ctx, 2)
	if err != nil || len(audits) != 2 {
		t.Fatalf("ListAuditLogAdmin(2) = (%d, %v)", len(audits), err)
	}
	if audits[0].Action != actions.AuditTemplateUpdated {
		t.Fatalf("última ação de audit = %q, esperava %q", audits[0].Action, actions.AuditTemplateUpdated)
	}
}

func TestConstraintsRestoreBeforeConflictAndJSON(t *testing.T) {
	client := newTestClient(t)
	ctx := client.Context()
	base := time.Date(2026, 12, 3, 12, 0, 0, 0, time.UTC)
	client.TravelTo(base)

	// Restore sem conflito funciona e libera login novamente.
	tok, err := actions.CreateCandidateToken(ctx, "in100tiva", "restore@example.com", "Teste")
	if err != nil {
		t.Fatalf("CreateCandidateToken falhou: %v", err)
	}
	if err := actions.RevokeCandidateToken(ctx, "in100tiva", tok.Token); err != nil {
		t.Fatalf("RevokeCandidateToken falhou: %v", err)
	}
	_, err = actions.ValidateToken(ctx, tok.Token)
	assertDomainCode(t, err, actions.CodeTokenRevoked, 403)

	if err := actions.RestoreCandidateToken(ctx, "in100tiva", tok.Token); err != nil {
		t.Fatalf("RestoreCandidateToken falhou: %v", err)
	}
	val, err := actions.ValidateToken(ctx, tok.Token)
	if err != nil || val.TokenID != tok.ID {
		t.Fatalf("ValidateToken pós-restore = (%+v, %v)", val, err)
	}

	// ExtendDeadlineAdmin quando deadline ainda está no futuro soma sobre deadline, não sobre now.
	if _, err := actions.RegisterCandidate(ctx, actions.RegisterCandidateInput{
		Token: tok.Token, Name: "Bruno Costa", Age: 25, Phone: "11999998888", Email: "bruno@example.com",
	}); err != nil {
		t.Fatalf("RegisterCandidate falhou: %v", err)
	}
	client.Travel(24 * time.Hour)
	ext, err := actions.ExtendDeadlineAdmin(ctx, "in100tiva", tok.Token, 2)
	if err != nil {
		t.Fatalf("ExtendDeadlineAdmin falhou: %v", err)
	}
	want := base.Add(9 * 24 * time.Hour).Format(time.RFC3339)
	if ext.NewDeadline != want {
		t.Fatalf("new_deadline = %q, esperava %q (base + 9d)", ext.NewDeadline, want)
	}

	// Check constraints no SQLite.
	err = db.Table("tokens").Insert(ctx, db.Values{
		"id":         "00000000-0000-0000-0000-000000000099",
		"token":      "CAND-BADROL",
		"role":       "admin",
		"created_at": base,
	})
	if err == nil {
		t.Fatalf("esperava falha no check constraint tokens_role_check")
	}

	// SendEmailResult omitzero em resend_id quando vazio.
	rawEmpty, err := json.Marshal(models.SendEmailResult{OK: true, CandidateName: "Bruno", RecipientEmail: "bruno@example.com"})
	if err != nil {
		t.Fatalf("json.Marshal falhou: %v", err)
	}
	if strings.Contains(string(rawEmpty), "resend_id") {
		t.Fatalf("esperava resend_id omitido quando vazio: %s", string(rawEmpty))
	}
}
