package feature_test

import (
	"strconv"
	"strings"
	"testing"
	"time"

	"go.laravel.com/auth/social"

	"app/actions"
	"app/models"
	"app/tests"
)

func TestCandidateValidateTokenStates(t *testing.T) {
	client := tests.New(t)

	admin := client.NewBrowser()
	admin.FakeSocial(social.GitHub, &social.Profile{ID: "1", Nickname: "in100tiva"}).
		WithoutRedirects().
		Get("/auth/github/callback").
		AssertRedirect("/")

	tokUnused := admin.PostJSON("/api/admin/tokens", map[string]any{
		"recipient_email": "sem-perfil@example.com",
		"note":            "Sem perfil",
	}).AssertOK().JSON[models.CreatedTokenWithEmail]()

	tokWithProfile := admin.PostJSON("/api/admin/tokens", map[string]any{
		"recipient_email": "com-perfil@example.com",
		"note":            "Com perfil",
	}).AssertOK().JSON[models.CreatedTokenWithEmail]()

	tokRevoked := admin.PostJSON("/api/admin/tokens", map[string]any{
		"recipient_email": "revogado@example.com",
		"note":            "Revogado",
	}).AssertOK().JSON[models.CreatedTokenWithEmail]()
	admin.PostJSON("/api/admin/tokens/"+tokRevoked.Token+"/revoke", nil).AssertNoContent()

	cand := client.NewBrowser()
	reg := cand.PostJSON("/api/candidate/register", map[string]any{
		"token": tokWithProfile.Token,
		"name":  "Carla Souza",
		"age":   21,
		"phone": "(11) 98888-7777",
		"email": "com-perfil@example.com",
	}).AssertOK().JSON[models.RegisterResult]()

	// Token vazio -> 400 TOKEN_REQUIRED.
	cand.WithIP("198.51.100.1").
		PostJSON("/api/candidate/validate", map[string]any{"token": "   "}).
		AssertBadRequest().
		AssertExactJSON(map[string]string{"error": actions.CodeTokenRequired})

	// Token inexistente -> 401 TOKEN_INVALID.
	cand.WithIP("198.51.100.2").
		PostJSON("/api/candidate/validate", map[string]any{"token": "CAND-NAOEXS"}).
		AssertUnauthorized().
		AssertExactJSON(map[string]string{"error": actions.CodeTokenInvalid})

	// Token revogado -> 403 TOKEN_REVOKED.
	cand.WithIP("198.51.100.3").
		PostJSON("/api/candidate/validate", map[string]any{"token": tokRevoked.Token}).
		AssertForbidden().
		AssertExactJSON(map[string]string{"error": actions.CodeTokenRevoked})

	// Token válido sem perfil (aceita lowercase + espaços) -> has_profile: false.
	resUnused := cand.WithIP("198.51.100.4").
		PostJSON("/api/candidate/validate", map[string]any{
			"token": " " + strings.ToLower(tokUnused.Token) + " ",
		}).
		AssertOK().
		JSON[models.ValidateTokenResult]()

	if resUnused.TokenID != tokUnused.ID || resUnused.HasProfile || resUnused.CandidateID != nil {
		t.Fatalf("esperava has_profile=false e candidate_id=nil, obteve %+v", resUnused)
	}

	// Token válido com perfil -> has_profile: true e candidate_id preenchido.
	resProfile := cand.WithIP("198.51.100.5").
		PostJSON("/api/candidate/validate", map[string]any{"token": tokWithProfile.Token}).
		AssertOK().
		JSON[models.ValidateTokenResult]()

	if resProfile.TokenID != tokWithProfile.ID || !resProfile.HasProfile || resProfile.CandidateID == nil || *resProfile.CandidateID != reg.CandidateID {
		t.Fatalf("esperava has_profile=true para candidate_id=%q, obteve %+v", reg.CandidateID, resProfile)
	}
}

func TestCandidateValidateRateLimitAndRecovery(t *testing.T) {
	client := tests.New(t)

	admin := client.NewBrowser()
	admin.FakeSocial(social.GitHub, &social.Profile{ID: "1", Nickname: "in100tiva"}).
		WithoutRedirects().
		Get("/auth/github/callback").
		AssertRedirect("/")

	tok := admin.PostJSON("/api/admin/tokens", map[string]any{
		"recipient_email": "ratelimit@example.com",
	}).AssertOK().JSON[models.CreatedTokenWithEmail]()

	ip1 := client.NewBrowser().WithIP("203.0.113.10")
	for i := range 10 {
		ip1.PostJSON("/api/candidate/validate", map[string]any{"token": tok.Token}).
			AssertOK()
		_ = i
	}

	// 11ª tentativa no mesmo minuto para o mesmo IP -> 429 RATE_LIMITED + Retry-After.
	blocked := ip1.PostJSON("/api/candidate/validate", map[string]any{"token": tok.Token})
	blocked.AssertTooManyRequests().AssertExactJSON(map[string]string{"error": actions.CodeRateLimited})

	retryAfter := blocked.Header.Get("Retry-After")
	secs, err := strconv.Atoi(retryAfter)
	if err != nil || secs < 1 {
		t.Fatalf("esperava header Retry-After inteiro positivo, obteve %q (err=%v)", retryAfter, err)
	}

	// Outro IP continua passando normalmente.
	ip2 := client.NewBrowser().WithIP("203.0.113.11")
	ip2.PostJSON("/api/candidate/validate", map[string]any{"token": tok.Token}).
		AssertOK().
		AssertJSONPath("has_profile", false)

	// Após avançar 2 minutos, o IP bloqueado volta a passar.
	client.Travel(2 * time.Minute)
	ip1.PostJSON("/api/candidate/validate", map[string]any{"token": tok.Token}).
		AssertOK().
		AssertJSONPath("has_profile", false)
}
