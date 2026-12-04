package services

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"app/actions"
)

func TestEventHubSubscribePublishAndUnsubscribe(t *testing.T) {
	hub := NewEventHub()

	ch1, unsub1 := hub.Subscribe()
	ch2, unsub2 := hub.Subscribe()
	defer unsub2()

	hub.Publish("INSERT", "candidates")

	ev1 := <-ch1
	ev2 := <-ch2
	if ev1.Operation != "INSERT" || ev1.Table != "candidates" {
		t.Fatalf("evento inesperado em ch1: %+v", ev1)
	}
	if ev2 != ev1 {
		t.Fatalf("evento divergente em ch2: %+v", ev2)
	}

	// Cliente lento com buffer cheio não pode travar o Publish nem outros assinantes.
	for range eventBufferSize + 10 {
		hub.Publish("UPDATE", "submissions")
	}

	unsub1()
	unsub1() // idempotente

	// Drena os itens que já estavam no buffer até observar o fechamento do canal.
	drained := make(chan struct{})
	go func() {
		for range ch1 {
		}
		close(drained)
	}()
	select {
	case <-drained:
	case <-time.After(time.Second):
		t.Fatal("esperava ch1 fechado após unsubscribe")
	}

	var wg sync.WaitGroup
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			c, cancel := hub.Subscribe()
			defer cancel()
			hub.Publish("INSERT", "audit_log")
			select {
			case <-c:
			case <-time.After(time.Second):
			}
		}()
	}
	wg.Wait()
}

func TestResendServiceSendRendersSafeHTMLAndPostsToResend(t *testing.T) {
	var capturedAuth string
	var capturedPayload resendRequest

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		capturedAuth = r.Header.Get("Authorization")
		if r.Method != http.MethodPost || r.URL.Path != "/emails" {
			t.Fatalf("endpoint inesperado: %s %s", r.Method, r.URL.Path)
		}
		if err := json.NewDecoder(r.Body).Decode(&capturedPayload); err != nil {
			t.Fatalf("payload inválido: %v", err)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"re_123456"}`))
	}))
	defer srv.Close()

	svc := &ResendService{
		APIKey:  "re_secret_key",
		From:    "RH In100tiva <rh@in100tiva.com>",
		AppURL:  "https://rh.in100tiva.com/",
		BaseURL: srv.URL,
		Client:  srv.Client(),
	}

	// 2026-12-03 18:30:00 UTC -> 15:30 (BRT) em America/Sao_Paulo.
	deadline := time.Date(2026, 12, 3, 18, 30, 0, 0, time.UTC)

	id, err := svc.Send(context.Background(), ResendSendInput{
		To:            "cand@example.com",
		Subject:       "Convite ({{token}})",
		Body:          "Olá, {{candidate_name}}!\n\nComo funciona:\n- Acesse {{app_url}}\n- Prazo {{deadline}}\n\nFim.",
		Kind:          "invite",
		Token:         "CAND-ABC123",
		CandidateName: "<script>alert(1)</script> Maria",
		Deadline:      &deadline,
	})
	if err != nil {
		t.Fatalf("Send retornou erro inesperado: %v", err)
	}
	if id != "re_123456" {
		t.Fatalf("id = %q, want re_123456", id)
	}
	if capturedAuth != "Bearer re_secret_key" {
		t.Fatalf("Authorization inesperado: %q", capturedAuth)
	}
	if capturedPayload.Subject != "Convite (CAND-ABC123)" {
		t.Fatalf("Subject = %q", capturedPayload.Subject)
	}
	if !strings.Contains(capturedPayload.Text, "03/12/2026 15:30 (BRT)") {
		t.Fatalf("deadline em BRT ausente no Text: %s", capturedPayload.Text)
	}
	if strings.Contains(capturedPayload.HTML, "<script>") {
		t.Fatalf("HTML não escapou tag perigosa: %s", capturedPayload.HTML)
	}
	if !strings.Contains(capturedPayload.HTML, "&lt;script&gt;alert(1)&lt;/script&gt; Maria") {
		t.Fatalf("HTML escapado ausente: %s", capturedPayload.HTML)
	}
	if !strings.Contains(capturedPayload.HTML, "<ul ") || !strings.Contains(capturedPayload.HTML, ">Acesse https://rh.in100tiva.com</li>") {
		t.Fatalf("lista <ul><li> esperada no HTML: %s", capturedPayload.HTML)
	}
	if !strings.Contains(capturedPayload.HTML, `href="https://rh.in100tiva.com"`) {
		t.Fatalf("botão CTA esperado para kind=invite: %s", capturedPayload.HTML)
	}
}

func TestResendServiceErrorsAndApprovedWithoutCTA(t *testing.T) {
	noKey := &ResendService{}
	if _, err := noKey.Send(context.Background(), ResendSendInput{To: "a@b.com"}); !errors.Is(err, actions.ErrResendNotConfigured) {
		t.Fatalf("esperava ErrResendNotConfigured, veio %v", err)
	}

	failSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusBadGateway)
		_, _ = w.Write([]byte(`{"message":"upstream error"}`))
	}))
	defer failSrv.Close()

	failing := &ResendService{
		APIKey:  "re_test",
		From:    "RH <rh@in100tiva.com>",
		AppURL:  "https://rh.in100tiva.com",
		BaseURL: failSrv.URL,
		Client:  failSrv.Client(),
	}
	if _, err := failing.Send(context.Background(), ResendSendInput{
		To:      "a@b.com",
		Subject: "Teste",
		Body:    "Oi",
		Kind:    "approved",
	}); !errors.Is(err, actions.ErrResendFailed) {
		t.Fatalf("esperava ErrResendFailed, veio %v", err)
	}

	var approvedHTML string
	okSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var p resendRequest
		_ = json.NewDecoder(r.Body).Decode(&p)
		approvedHTML = p.HTML
		_, _ = w.Write([]byte(`{"id":"re_ok"}`))
	}))
	defer okSrv.Close()

	failing.BaseURL = okSrv.URL
	failing.Client = okSrv.Client()
	if _, err := failing.Send(context.Background(), ResendSendInput{
		To:            "a@b.com",
		Subject:       "Resultado",
		Body:          "Parabéns, {{candidate_name}}!",
		Kind:          "approved",
		CandidateName: "Ana",
	}); err != nil {
		t.Fatalf("Send approved falhou: %v", err)
	}
	if strings.Contains(approvedHTML, "Acessar plataforma") {
		t.Fatalf("e-mail approved não deveria incluir CTA: %s", approvedHTML)
	}
}
