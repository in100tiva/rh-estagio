package feature_test

import (
	"testing"
	"time"

	"go.laravel.com/auth/social"

	"app/actions"
	"app/models"
	"app/tests"
)

func TestCandidateRegisterValidationAndDeadline(t *testing.T) {
	client := tests.New(t)
	now := time.Date(2026, 5, 11, 14, 30, 0, 0, time.UTC)
	client.TravelTo(now)

	admin := client.NewBrowser()
	admin.FakeSocial(social.GitHub, &social.Profile{ID: "1", Nickname: "in100tiva"}).
		WithoutRedirects().
		Get("/auth/github/callback").
		AssertRedirect("/")

	created := admin.PostJSON("/api/admin/tokens", map[string]any{
		"recipient_email": "maria@example.com",
		"note":            "Fluxo candidato",
	}).AssertOK().JSON[models.CreatedTokenWithEmail]()

	cand := client.NewBrowser()

	// Validações de nome, idade, telefone e e-mail.
	invalidCases := []struct {
		name     string
		payload  map[string]any
		wantCode string
	}{
		{
			name: "nome sem sobrenome",
			payload: map[string]any{
				"token": created.Token, "name": "Maria", "age": 20, "phone": "(11) 98765-4321", "email": "maria@example.com",
			},
			wantCode: actions.CodeInvalidName,
		},
		{
			name: "idade abaixo do mínimo",
			payload: map[string]any{
				"token": created.Token, "name": "Maria Silva", "age": 15, "phone": "(11) 98765-4321", "email": "maria@example.com",
			},
			wantCode: actions.CodeInvalidAge,
		},
		{
			name: "idade acima do máximo",
			payload: map[string]any{
				"token": created.Token, "name": "Maria Silva", "age": 81, "phone": "(11) 98765-4321", "email": "maria@example.com",
			},
			wantCode: actions.CodeInvalidAge,
		},
		{
			name: "telefone curto",
			payload: map[string]any{
				"token": created.Token, "name": "Maria Silva", "age": 20, "phone": "119999", "email": "maria@example.com",
			},
			wantCode: actions.CodeInvalidPhone,
		},
		{
			name: "e-mail inválido",
			payload: map[string]any{
				"token": created.Token, "name": "Maria Silva", "age": 20, "phone": "(11) 98765-4321", "email": "invalido",
			},
			wantCode: actions.CodeInvalidEmail,
		},
	}

	for _, tc := range invalidCases {
		t.Run(tc.name, func(t *testing.T) {
			cand.PostJSON("/api/candidate/register", tc.payload).
				AssertBadRequest().
				AssertExactJSON(map[string]string{"error": tc.wantCode})
		})
	}

	// Registro válido grava registered_at e deadline = registered_at + 7d exatamente.
	reg := cand.PostJSON("/api/candidate/register", map[string]any{
		"token": created.Token,
		"name":  "Maria  Silva ",
		"age":   21,
		"phone": "(11) 98765-4321",
		"email": "Maria.Silva@Example.com",
	}).AssertOK().JSON[models.RegisterResult]()

	wantDeadline := now.Add(7 * 24 * time.Hour).Format(time.RFC3339)
	if reg.CandidateID == "" {
		t.Fatal("esperava candidate_id preenchido")
	}
	if reg.Deadline != wantDeadline {
		t.Fatalf("deadline = %q, esperava %q", reg.Deadline, wantDeadline)
	}

	dash := cand.PostJSON("/api/candidate/dashboard", map[string]any{
		"token": created.Token,
	}).AssertOK().JSON[models.CandidateDashboard]()

	if dash.Profile == nil {
		t.Fatal("esperava profile preenchido após registro")
	}
	if dash.Profile.RegisteredAt != now.Format(time.RFC3339) {
		t.Fatalf("registered_at = %q, esperava %q", dash.Profile.RegisteredAt, now.Format(time.RFC3339))
	}
	if dash.Profile.Deadline != wantDeadline {
		t.Fatalf("profile.deadline = %q, esperava %q", dash.Profile.Deadline, wantDeadline)
	}
	if dash.Profile.Name != "Maria Silva" || dash.Profile.Email != "maria.silva@example.com" {
		t.Fatalf("perfil normalizado inesperado: %+v", dash.Profile)
	}

	// Segundo registro com o mesmo token é rejeitado com 409.
	cand.PostJSON("/api/candidate/register", map[string]any{
		"token": created.Token,
		"name":  "Maria Silva",
		"age":   21,
		"phone": "(11) 98765-4321",
		"email": "maria.silva@example.com",
	}).AssertConflict().AssertExactJSON(map[string]string{"error": actions.CodeCandidateAlreadyRegistered})
}

func TestCandidateSubmitURLProvidersSpoofsAndDeadlineExtension(t *testing.T) {
	client := tests.New(t)
	start := time.Date(2026, 5, 11, 14, 0, 0, 0, time.UTC)
	client.TravelTo(start)

	admin := client.NewBrowser()
	admin.FakeSocial(social.GitHub, &social.Profile{ID: "1", Nickname: "in100tiva"}).
		WithoutRedirects().
		Get("/auth/github/callback").
		AssertRedirect("/")

	tok := admin.PostJSON("/api/admin/tokens", map[string]any{
		"recipient_email": "joao@example.com",
	}).AssertOK().JSON[models.CreatedTokenWithEmail]()

	cand := client.NewBrowser()
	cand.PostJSON("/api/candidate/register", map[string]any{
		"token": tok.Token,
		"name":  "João Pereira",
		"age":   22,
		"phone": "(21) 99999-8888",
		"email": "joao@example.com",
	}).AssertOK()

	// Rejeita URLs inválidas e tentativas de spoof.
	spoofOrInvalid := []string{
		"https://evilgithub.com/a/b",
		"http://github.com/a/b",
		"https://user@github.com/a/b",
		"https://user:pass@gitlab.com/a/b",
		"https://sub.bitbucket.org/a/b",
		"https://github.com/",
		"",
	}
	for _, rawURL := range spoofOrInvalid {
		cand.PostJSON("/api/candidate/submit", map[string]any{
			"token": tok.Token,
			"url":   rawURL,
		}).AssertBadRequest().AssertExactJSON(map[string]string{"error": actions.CodeInvalidRepoURL})
	}

	// 1ª entrega (GitHub) -> is_new: true.
	sub1 := cand.PostJSON("/api/candidate/submit", map[string]any{
		"token": tok.Token,
		"url":   "https://github.com/joao/desafio",
	}).AssertOK().JSON[models.SubmitResult]()

	if !sub1.IsNew {
		t.Fatalf("esperava is_new=true na 1ª entrega: %+v", sub1)
	}
	if sub1.SubmittedAt != start.Format(time.RFC3339) || sub1.UpdatedAt != start.Format(time.RFC3339) {
		t.Fatalf("timestamps iniciais inesperados: %+v", sub1)
	}

	// 2ª entrega (GitLab) -> is_new: false preservando submitted_at.
	client.Travel(2 * time.Hour)
	sub2 := cand.PostJSON("/api/candidate/submit", map[string]any{
		"token": tok.Token,
		"url":   "https://gitlab.com/joao/desafio",
	}).AssertOK().JSON[models.SubmitResult]()

	if sub2.IsNew {
		t.Fatalf("esperava is_new=false na 2ª entrega: %+v", sub2)
	}
	if sub2.ID != sub1.ID || sub2.SubmittedAt != sub1.SubmittedAt {
		t.Fatalf("esperava mesmo ID e submitted_at preservado: sub1=%+v sub2=%+v", sub1, sub2)
	}
	if sub2.UpdatedAt != start.Add(2*time.Hour).Format(time.RFC3339) {
		t.Fatalf("updated_at = %q, esperava %q", sub2.UpdatedAt, start.Add(2*time.Hour).Format(time.RFC3339))
	}

	// Também aceita Bitbucket.
	client.Travel(1 * time.Hour)
	sub3 := cand.PostJSON("/api/candidate/submit", map[string]any{
		"token": tok.Token,
		"url":   "https://bitbucket.org/joao/desafio",
	}).AssertOK().JSON[models.SubmitResult]()

	if sub3.IsNew || sub3.SubmittedAt != sub1.SubmittedAt {
		t.Fatalf("entrega Bitbucket inesperada: %+v", sub3)
	}

	// Após expirar o prazo (8 dias depois), entrega é bloqueada com 403 DEADLINE_EXPIRED.
	client.Travel(8 * 24 * time.Hour)
	cand.PostJSON("/api/candidate/submit", map[string]any{
		"token": tok.Token,
		"url":   "https://github.com/joao/tardio",
	}).AssertForbidden().AssertExactJSON(map[string]string{"error": actions.CodeDeadlineExpired})

	// Admin autentica após o vencimento (sessão anterior de 120m expirou no salto de 8 dias) e estende o prazo.
	admin.FakeSocial(social.GitHub, &social.Profile{ID: "1", Nickname: "in100tiva"}).
		WithoutRedirects().
		Get("/auth/github/callback").
		AssertRedirect("/")

	ext := admin.PostJSON("/api/admin/candidates/"+tok.Token+"/extend-deadline", map[string]any{
		"days": 4,
	}).AssertOK().JSON[models.ExtendDeadlineResult]()

	wantNewDeadline := client.Now().UTC().Add(4 * 24 * time.Hour).Format(time.RFC3339)
	if ext.NewDeadline != wantNewDeadline || ext.CandidateName != "João Pereira" {
		t.Fatalf("extensão de prazo inesperada: %+v (want %q)", ext, wantNewDeadline)
	}

	sub4 := cand.PostJSON("/api/candidate/submit", map[string]any{
		"token": tok.Token,
		"url":   "https://github.com/joao/reaberto",
	}).AssertOK().JSON[models.SubmitResult]()

	if sub4.IsNew || sub4.SubmittedAt != sub1.SubmittedAt {
		t.Fatalf("entrega após extensão inesperada: %+v", sub4)
	}

	dash := cand.PostJSON("/api/candidate/dashboard", map[string]any{
		"token": tok.Token,
	}).AssertOK().JSON[models.CandidateDashboard]()

	if dash.Submission == nil || dash.Submission.URL != "https://github.com/joao/reaberto" {
		t.Fatalf("dashboard não refletiu URL atualizada: %+v", dash.Submission)
	}
}
