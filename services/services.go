package services

import (
	"bytes"
	"context"
	"encoding/json"
	"html"
	"io"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/config"

	"app/actions"
)

const (
	defaultResendFrom    = "RH In100tiva <rh@in100tiva.com>"
	defaultAppURL        = "https://rh.in100tiva.com"
	defaultResendBaseURL = "https://api.resend.com"
	eventBufferSize      = 32
)

var (
	placeholderPattern = regexp.MustCompile(`\{\{\s*(token|app_url|deadline|candidate_name)\s*\}\}`)
	saoPauloLoc        = loadSaoPauloLocation()
	defaultHTTPClient  = &http.Client{Timeout: 15 * time.Second}
)

func loadSaoPauloLocation() *time.Location {
	loc, err := time.LoadLocation("America/Sao_Paulo")
	if err != nil {
		return time.FixedZone("BRT", -3*3600)
	}
	return loc
}

// Services agrupa as dependências compartilhadas inicializadas no boot da aplicação.
type Services struct {
	Events *EventHub
	Resend *ResendService
}

// New constrói os serviços da aplicação a partir das variáveis de ambiente.
func New(env *config.Env, app *laravel.App) Services {
	from := strings.TrimSpace(env.String("RESEND_FROM", defaultResendFrom))
	if from == "" {
		from = defaultResendFrom
	}

	appURL := strings.TrimRight(strings.TrimSpace(env.String("APP_URL", defaultAppURL)), "/")
	if appURL == "" {
		appURL = defaultAppURL
	}

	baseURL := strings.TrimRight(strings.TrimSpace(env.String("RESEND_BASE_URL", defaultResendBaseURL)), "/")
	if baseURL == "" {
		baseURL = defaultResendBaseURL
	}

	return Services{
		Events: NewEventHub(),
		Resend: &ResendService{
			APIKey:  strings.TrimSpace(env.String("RESEND_API_KEY", "")),
			From:    from,
			AppURL:  appURL,
			BaseURL: baseURL,
			Client:  &http.Client{Timeout: 15 * time.Second},
		},
	}
}

// From recupera os serviços associados ao contexto da requisição ou aplicação.
func From(ctx context.Context) *Services {
	return laravel.ServicesOf[*Services](ctx)
}

// DashboardEvent representa uma mutação publicada via SSE para o painel administrativo.
type DashboardEvent struct {
	Operation string `json:"operation"`
	Table     string `json:"table"`
}

// EventHub distribui eventos de atualização em memória para assinantes SSE sem bloquear clientes lentos.
type EventHub struct {
	mu          sync.RWMutex
	nextID      uint64
	subscribers map[uint64]chan DashboardEvent
}

// NewEventHub cria um hub de eventos pronto para uso concorrente.
func NewEventHub() *EventHub {
	return &EventHub{
		subscribers: make(map[uint64]chan DashboardEvent),
	}
}

// Publish envia um evento para todos os assinantes ativos sem bloquear caso algum buffer esteja cheio.
func (h *EventHub) Publish(op, table string) {
	if h == nil {
		return
	}

	ev := DashboardEvent{Operation: op, Table: table}

	h.mu.RLock()
	defer h.mu.RUnlock()

	for _, ch := range h.subscribers {
		select {
		case ch <- ev:
		default:
		}
	}
}

// Subscribe registra um canal bufferizado de eventos e devolve a função idempotente de cancelamento.
func (h *EventHub) Subscribe() (<-chan DashboardEvent, func()) {
	ch := make(chan DashboardEvent, eventBufferSize)

	h.mu.Lock()
	if h.subscribers == nil {
		h.subscribers = make(map[uint64]chan DashboardEvent)
	}
	h.nextID++
	id := h.nextID
	h.subscribers[id] = ch
	h.mu.Unlock()

	var once sync.Once
	unsub := func() {
		once.Do(func() {
			h.mu.Lock()
			if sub, ok := h.subscribers[id]; ok {
				delete(h.subscribers, id)
				close(sub)
			}
			h.mu.Unlock()
		})
	}

	return ch, unsub
}

// ResendSendInput agrupa os parâmetros de renderização e entrega de um e-mail via Resend.
type ResendSendInput struct {
	To            string
	Subject       string
	Body          string
	Kind          string
	Token         string
	CandidateName string
	Deadline      *time.Time
}

// ResendService envia e-mails transacionais pela API REST do Resend.
type ResendService struct {
	APIKey  string
	From    string
	AppURL  string
	BaseURL string
	Client  *http.Client
}

type resendRequest struct {
	From    string   `json:"from"`
	To      []string `json:"to"`
	Subject string   `json:"subject"`
	HTML    string   `json:"html"`
	Text    string   `json:"text"`
}

// Send interpola os placeholders, gera HTML seguro + fallback texto e envia via API do Resend.
func (s *ResendService) Send(ctx context.Context, in ResendSendInput) (string, error) {
	if s == nil || strings.TrimSpace(s.APIKey) == "" {
		return "", actions.ErrResendNotConfigured
	}

	to := strings.TrimSpace(in.To)
	if to == "" {
		return "", actions.ErrInvalidEmail
	}

	appURL := strings.TrimRight(strings.TrimSpace(s.AppURL), "/")
	if appURL == "" {
		appURL = defaultAppURL
	}

	candidateName := strings.TrimSpace(in.CandidateName)
	if candidateName == "" {
		candidateName = "Candidato(a)"
	}

	deadlineText := formatDeadlineBRT(in.Deadline)
	subject := renderPlaceholders(in.Subject, in.Token, appURL, deadlineText, candidateName)
	textBody := renderPlaceholders(in.Body, in.Token, appURL, deadlineText, candidateName)
	includeCTA := in.Kind == "invite" || in.Kind == "resend"
	htmlBody := buildEmailHTML(subject, textBody, appURL, includeCTA)

	from := strings.TrimSpace(s.From)
	if from == "" {
		from = defaultResendFrom
	}

	baseURL := strings.TrimRight(strings.TrimSpace(s.BaseURL), "/")
	if baseURL == "" {
		baseURL = defaultResendBaseURL
	}

	payload, err := json.Marshal(resendRequest{
		From:    from,
		To:      []string{to},
		Subject: subject,
		HTML:    htmlBody,
		Text:    textBody,
	})
	if err != nil {
		return "", actions.ErrResendFailed
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL+"/emails", bytes.NewReader(payload))
	if err != nil {
		return "", actions.ErrResendFailed
	}
	req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(s.APIKey))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")

	client := s.Client
	if client == nil {
		client = defaultHTTPClient
	}

	resp, err := client.Do(req)
	if err != nil {
		return "", actions.ErrResendFailed
	}
	defer resp.Body.Close()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil || resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", actions.ErrResendFailed
	}

	var parsed struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(respBytes, &parsed); err != nil {
		return "", actions.ErrResendFailed
	}

	return parsed.ID, nil
}

func formatDeadlineBRT(deadline *time.Time) string {
	if deadline == nil || deadline.IsZero() {
		return "a definir após cadastro"
	}

	local := deadline.In(saoPauloLoc)
	zone, _ := local.Zone()
	if zone == "" || strings.HasPrefix(zone, "-") || strings.HasPrefix(zone, "+") {
		zone = "BRT"
	}
	return local.Format("02/01/2006 15:04") + " (" + zone + ")"
}

func renderPlaceholders(input, token, appURL, deadline, candidateName string) string {
	return placeholderPattern.ReplaceAllStringFunc(input, func(match string) string {
		sub := placeholderPattern.FindStringSubmatch(match)
		if len(sub) < 2 {
			return match
		}
		switch sub[1] {
		case "token":
			return token
		case "app_url":
			return appURL
		case "deadline":
			return deadline
		case "candidate_name":
			return candidateName
		default:
			return match
		}
	})
}

func buildEmailHTML(subject, bodyText, appURL string, includeCTA bool) string {
	normalized := strings.ReplaceAll(strings.ReplaceAll(bodyText, "\r\n", "\n"), "\r", "\n")
	blocks := splitParagraphBlocks(normalized)

	var content strings.Builder
	for _, block := range blocks {
		renderHTMLBlock(&content, block)
	}

	if includeCTA && appURL != "" {
		escapedURL := html.EscapeString(appURL)
		content.WriteString(`<div style="margin:24px 0 8px 0;">`)
		content.WriteString(`<a href="`)
		content.WriteString(escapedURL)
		content.WriteString(`" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:8px;">Acessar plataforma</a>`)
		content.WriteString(`</div>`)
	}

	return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>` +
		html.EscapeString(subject) +
		`</title></head><body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#18181b;">` +
		`<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:12px;padding:28px;">` +
		content.String() +
		`</div></body></html>`
}

func splitParagraphBlocks(text string) [][]string {
	rawLines := strings.Split(text, "\n")
	var blocks [][]string
	var current []string

	for _, line := range rawLines {
		if strings.TrimSpace(line) == "" {
			if len(current) > 0 {
				blocks = append(blocks, current)
				current = nil
			}
			continue
		}
		current = append(current, line)
	}
	if len(current) > 0 {
		blocks = append(blocks, current)
	}
	return blocks
}

func renderHTMLBlock(out *strings.Builder, lines []string) {
	var paragraph []string
	var listItems []string

	flushParagraph := func() {
		if len(paragraph) == 0 {
			return
		}
		out.WriteString(`<p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#27272a;">`)
		for i, line := range paragraph {
			if i > 0 {
				out.WriteString("<br/>")
			}
			out.WriteString(html.EscapeString(line))
		}
		out.WriteString("</p>")
		paragraph = nil
	}

	flushList := func() {
		if len(listItems) == 0 {
			return
		}
		out.WriteString(`<ul style="margin:0 0 16px 0;padding-left:20px;font-size:15px;line-height:1.6;color:#27272a;">`)
		for _, item := range listItems {
			out.WriteString(`<li style="margin:0 0 6px 0;">`)
			out.WriteString(html.EscapeString(item))
			out.WriteString("</li>")
		}
		out.WriteString("</ul>")
		listItems = nil
	}

	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "- ") {
			flushParagraph()
			listItems = append(listItems, strings.TrimSpace(strings.TrimPrefix(trimmed, "- ")))
			continue
		}
		flushList()
		paragraph = append(paragraph, trimmed)
	}

	flushParagraph()
	flushList()
}
