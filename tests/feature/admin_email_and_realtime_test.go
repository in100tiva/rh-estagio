package feature_test

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/auth/social"
	"go.laravel.com/console"
	"go.laravel.com/db"
	"go.laravel.com/laraveltest"

	"app/actions"
	"app/bootstrap"
	"app/models"
	"app/services"
	"app/tests"
)

type capturedResendPayload struct {
	From    string   `json:"from"`
	To      []string `json:"to"`
	Subject string   `json:"subject"`
	HTML    string   `json:"html"`
	Text    string   `json:"text"`
}

func TestAdminEmailDecoupledFromDecisionAndResendHTML(t *testing.T) {
	// Força RESEND_API_KEY vazia para validar comportamento sem provedor configurado.
	client := tests.New(t, laraveltest.Env(map[string]string{
		"RESEND_API_KEY": "",
	}))

	admin := client.NewBrowser()
	admin.FakeSocial(social.GitHub, &social.Profile{ID: "1", Nickname: "in100tiva"}).
		WithoutRedirects().
		Get("/auth/github/callback").
		AssertRedirect("/")

	tok := admin.PostJSON("/api/admin/tokens", map[string]any{
		"recipient_email": "xss@example.com",
		"note":            "Desacoplamento",
	}).AssertOK().JSON[models.CreatedTokenWithEmail]()

	cand := client.NewBrowser()
	cand.PostJSON("/api/candidate/register", map[string]any{
		"token": tok.Token,
		"name":  "<script>alert(1)</script> Maria",
		"age":   22,
		"phone": "(11) 98888-7777",
		"email": "xss@example.com",
	}).AssertOK()

	// Decisão é gravada mesmo antes do envio de e-mail.
	admin.PostJSON("/api/admin/candidates/"+tok.Token+"/decision", map[string]any{
		"decision": models.DecisionApproved,
	}).AssertOK().AssertJSONPath("decision", models.DecisionApproved)

	// Sem RESEND_API_KEY: retorna 503 RESEND_NOT_CONFIGURED, mantendo decisão salva e sem email_sent_at/email_resent.
	admin.PostJSON("/api/admin/emails/send", map[string]any{
		"target_token": tok.Token,
		"kind":         "approved",
	}).AssertServiceUnavailable().AssertExactJSON(map[string]string{"error": actions.CodeResendNotConfigured})

	admin.PostJSON("/api/admin/emails/send", map[string]any{
		"target_token": tok.Token,
		"kind":         "resend",
	}).AssertServiceUnavailable().AssertExactJSON(map[string]string{"error": actions.CodeResendNotConfigured})

	client.AssertDatabaseHas("candidates", db.Values{
		"token_id": tok.ID,
		"decision": models.DecisionApproved,
	})
	client.AssertDatabaseHas("tokens", db.Values{
		"id":            tok.ID,
		"email_sent_at": nil,
	})
	client.AssertDatabaseMissing("audit_log", db.Values{"action": actions.AuditCandidateEmailResent})
	client.AssertDatabaseMissing("audit_log", db.Values{"action": actions.AuditTokenInvited})

	// Configura servidor Resend fake e injeta credencial/URL em services.From(client.Context()).Resend.
	var payloads []capturedResendPayload
	resendSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/emails" {
			http.Error(w, "not found", http.StatusNotFound)
			return
		}
		var p capturedResendPayload
		if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		payloads = append(payloads, p)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"re_msg_` + string(rune('0'+len(payloads))) + `"}`))
	}))
	defer resendSrv.Close()

	svc := services.From(client.Context())
	svc.Resend.APIKey = "re_test_valid"
	svc.Resend.BaseURL = resendSrv.URL
	svc.Resend.Client = resendSrv.Client()

	// Envio de resultado approved: substitui {{candidate_name}} e escapa <script>.
	resApproved := admin.PostJSON("/api/admin/emails/send", map[string]any{
		"target_token": tok.Token,
		"kind":         "approved",
	}).AssertOK().JSON[models.SendEmailResult]()

	if !resApproved.OK || resApproved.ResendID != "re_msg_1" || resApproved.RecipientEmail != "xss@example.com" {
		t.Fatalf("retorno inesperado ao enviar e-mail approved: %+v", resApproved)
	}
	if len(payloads) != 1 {
		t.Fatalf("esperava 1 requisição ao Resend, obteve %d", len(payloads))
	}
	if strings.Contains(payloads[0].HTML, "<script>") {
		t.Fatalf("HTML não escapou tag <script>: %s", payloads[0].HTML)
	}
	if !strings.Contains(payloads[0].HTML, "&lt;script&gt;alert(1)&lt;/script&gt; Maria") {
		t.Fatalf("HTML deveria conter nome escapado e interpolado: %s", payloads[0].HTML)
	}

	// Envio de convite/reenvio atualiza email_sent_at e grava audit_log.
	resInvite := admin.PostJSON("/api/admin/emails/send", map[string]any{
		"target_token": tok.Token,
		"kind":         "invite",
	}).AssertOK().JSON[models.SendEmailResult]()

	if !resInvite.OK || resInvite.ResendID != "re_msg_2" {
		t.Fatalf("retorno inesperado ao enviar invite: %+v", resInvite)
	}
	client.AssertDatabaseMissing("tokens", db.Values{
		"id":            tok.ID,
		"email_sent_at": nil,
	})
	client.AssertDatabaseHas("audit_log", db.Values{
		"action":       actions.AuditTokenInvited,
		"target_label": tok.Token,
	})

	resResend := admin.PostJSON("/api/admin/emails/send", map[string]any{
		"target_token": tok.Token,
		"kind":         "resend",
	}).AssertOK().JSON[models.SendEmailResult]()

	if !resResend.OK || resResend.ResendID != "re_msg_3" {
		t.Fatalf("retorno inesperado no reenvio: %+v", resResend)
	}
	client.AssertDatabaseHas("audit_log", db.Values{
		"action": actions.AuditCandidateEmailResent,
	})
}

func TestAdminAuditLogAppendOnlyDescendingOrder(t *testing.T) {
	client := tests.New(t)
	base := time.Date(2026, 5, 12, 10, 0, 0, 0, time.UTC)
	client.TravelTo(base)

	admin := client.NewBrowser()
	admin.FakeSocial(social.GitHub, &social.Profile{ID: "1", Nickname: "in100tiva"}).
		WithoutRedirects().
		Get("/auth/github/callback").
		AssertRedirect("/")

	tok := admin.PostJSON("/api/admin/tokens", map[string]any{
		"recipient_email": "audit@example.com",
	}).AssertOK().JSON[models.CreatedTokenWithEmail]()

	client.Travel(1 * time.Minute)
	admin.PostJSON("/api/admin/tokens/"+tok.Token+"/revoke", nil).AssertNoContent()

	client.Travel(1 * time.Minute)
	admin.PostJSON("/api/admin/tokens/"+tok.Token+"/restore", nil).AssertNoContent()

	client.Travel(1 * time.Minute)
	admin.PutJSON("/api/admin/email-templates/token_invite", map[string]any{
		"subject":   "Assunto auditado ({{token}})",
		"body_text": "Corpo auditado para {{candidate_name}}",
	}).AssertOK()

	entries := admin.GetJSON("/api/admin/audit-log?limit=10").
		AssertOK().
		JSON[[]models.AuditEntry]()

	if len(entries) != 4 {
		t.Fatalf("esperava 4 entradas no audit_log, obteve %d", len(entries))
	}

	wantOrder := []string{
		actions.AuditTemplateUpdated,
		actions.AuditTokenRestore,
		actions.AuditTokenRevoke,
		actions.AuditTokenCreate,
	}
	for i, wantAction := range wantOrder {
		if entries[i].Action != wantAction {
			t.Fatalf("entries[%d].Action = %q, esperava %q", i, entries[i].Action, wantAction)
		}
		if i > 0 {
			prevT, err1 := time.Parse(time.RFC3339, entries[i-1].CreatedAt)
			currT, err2 := time.Parse(time.RFC3339, entries[i].CreatedAt)
			if err1 != nil || err2 != nil || prevT.Before(currT) {
				t.Fatalf("ordenação DESC violada em [%d]: %q < %q", i, entries[i-1].CreatedAt, entries[i].CreatedAt)
			}
		}
	}
}

func TestAdminRealtimeSSEAuthAndStreamingEvents(t *testing.T) {
	// 1) Sem sessão: /api/admin/events retorna 401 NOT_AUTHENTICATED.
	client := tests.New(t)
	client.GetJSON("/api/admin/events").
		AssertUnauthorized().
		AssertExactJSON(map[string]string{"error": actions.CodeNotAuthenticated})

	// 2) Stream SSE real com httptest.NewServer: recebe evento "connected" e depois "update" ao mutar tokens.
	opts := bootstrap.Options()
	opts.Config = laraveltest.Config()
	opts.Config.Database.URL = "sqlite::memory:"
	opts.Config.Broadcasting.Connection = "discard"
	opts.Config.Cache.Store = "memory"

	app, err := laravel.New(opts)
	if err != nil {
		t.Fatalf("falha ao iniciar app para SSE: %v", err)
	}
	defer func() { _ = app.Close() }()

	if err := app.Call(t.Context(), console.New(nil, io.Discard, io.Discard), "migrate", "--force"); err != nil {
		t.Fatalf("migrate falhou: %v", err)
	}

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx := social.Fake(r.Context(), social.GitHub, &social.Profile{ID: "1", Nickname: "in100tiva"})
		app.ServeHTTP(w, r.WithContext(ctx))
	}))
	defer srv.Close()

	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatalf("cookiejar falhou: %v", err)
	}
	httpClient := &http.Client{
		Jar: jar,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}

	loginResp, err := httpClient.Get(srv.URL + "/auth/github/callback")
	if err != nil {
		t.Fatalf("login OAuth falhou: %v", err)
	}
	_ = loginResp.Body.Close()
	if loginResp.StatusCode != http.StatusFound {
		t.Fatalf("esperava 302 no callback OAuth, obteve %d", loginResp.StatusCode)
	}

	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()

	sseReq, err := http.NewRequestWithContext(ctx, http.MethodGet, srv.URL+"/api/admin/events", nil)
	if err != nil {
		t.Fatalf("erro ao criar request SSE: %v", err)
	}
	sseResp, err := httpClient.Do(sseReq)
	if err != nil {
		t.Fatalf("erro ao abrir stream SSE: %v", err)
	}
	if sseResp.StatusCode != http.StatusOK {
		_ = sseResp.Body.Close()
		t.Fatalf("esperava 200 no SSE, obteve %d", sseResp.StatusCode)
	}
	if ct := sseResp.Header.Get("Content-Type"); !strings.HasPrefix(ct, "text/event-stream") {
		_ = sseResp.Body.Close()
		t.Fatalf("Content-Type inesperado no SSE: %q", ct)
	}

	lines := make(chan string, 32)
	scanErr := make(chan error, 1)
	go func() {
		scanner := bufio.NewScanner(sseResp.Body)
		for scanner.Scan() {
			lines <- scanner.Text()
		}
		scanErr <- scanner.Err()
		close(lines)
	}()

	waitLine := func(substr string) {
		t.Helper()
		for {
			select {
			case line, ok := <-lines:
				if !ok {
					t.Fatalf("stream SSE encerrou antes de receber %q (err=%v)", substr, <-scanErr)
				}
				if strings.Contains(line, substr) {
					return
				}
			case <-ctx.Done():
				t.Fatalf("timeout aguardando linha SSE contendo %q", substr)
			}
		}
	}

	// Confirma subscrição ativa no hub pelo evento inicial "connected".
	waitLine("event: connected")
	waitLine("data: ok")

	// Dispara mutação autenticada para gerar evento "update" em tempo real.
	postReq, err := http.NewRequestWithContext(ctx, http.MethodPost, srv.URL+"/api/admin/tokens", bytes.NewBufferString(`{"recipient_email":"sse@example.com","note":"SSE"}`))
	if err != nil {
		t.Fatalf("erro ao criar request POST token: %v", err)
	}
	postReq.Header.Set("Content-Type", "application/json")
	postReq.Header.Set("Accept", "application/json")

	postResp, err := httpClient.Do(postReq)
	if err != nil {
		t.Fatalf("erro ao criar token durante SSE: %v", err)
	}
	_ = postResp.Body.Close()
	if postResp.StatusCode != http.StatusOK {
		t.Fatalf("esperava 200 ao criar token, obteve %d", postResp.StatusCode)
	}

	waitLine("event: update")
	waitLine(`"table":"tokens"`)

	cancel()
	_ = sseResp.Body.Close()
	for range lines {
	}
	<-scanErr
}
