package seeders

import (
	"context"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/db"
)

var seedTimestamp = time.Date(2026, 12, 3, 0, 0, 0, 0, time.UTC)

// All lista os seeders da aplicação executados por db:seed.
var All = []laravel.Seeder{
	{Name: "defaults", Run: SeedDefaults},
}

const defaultTokenInviteBody = `Olá, {{candidate_name}}!

Você foi convidado(a) para participar do desafio técnico do processo seletivo de Estágio 2026.

Seu token exclusivo de acesso é: {{token}}

Acesse a plataforma para concluir seu cadastro e visualizar as instruções:
{{app_url}}

Como funciona:
- Acesse {{app_url}} e entre com o token {{token}}
- Preencha seus dados de cadastro
- Leia os requisitos do desafio e envie o link do repositório até {{deadline}}

Em caso de dúvidas, escreva para rh@in100tiva.com.

Boa sorte!
Equipe de Recrutamento`

const defaultResultApprovedBody = `Olá, {{candidate_name}}!

Temos uma ótima notícia: você foi aprovado(a) na etapa técnica do processo seletivo de Estágio 2026.

Nossa equipe analisou a sua entrega e entrará em contato pelo WhatsApp nos próximos dias para agendar a próxima conversa.

Parabéns e até breve!
Equipe de Recrutamento`

const defaultResultRejectedBody = `Olá, {{candidate_name}}!

Agradecemos muito pelo interesse, tempo e dedicação no desafio técnico do nosso processo seletivo de Estágio 2026.

Desta vez, optamos por seguir com outros perfis para esta vaga, mas valorizamos a sua participação e manteremos seu contato para futuras oportunidades.

Desejamos muito sucesso na sua jornada!
Equipe de Recrutamento`

// SeedDefaults insere de forma idempotente o admin inicial e os templates padrão em pt-BR.
func SeedDefaults(ctx context.Context) error {
	now := seedTimestamp

	if _, err := db.Table("admins").InsertOrIgnore(ctx, db.Values{
		"github_username": "in100tiva",
		"note":            "Owner padrão",
		"created_at":      now,
	}); err != nil {
		return err
	}

	_, err := db.Table("email_templates").InsertOrIgnore(ctx,
		db.Values{
			"kind":       "token_invite",
			"subject":    "Convite · Desafio Técnico Estágio 2026 ({{token}})",
			"body_text":  defaultTokenInviteBody,
			"updated_at": now,
			"updated_by": nil,
		},
		db.Values{
			"kind":       "result_approved",
			"subject":    "Resultado do Processo Seletivo · Estágio 2026",
			"body_text":  defaultResultApprovedBody,
			"updated_at": now,
			"updated_by": nil,
		},
		db.Values{
			"kind":       "result_rejected",
			"subject":    "Retorno do Processo Seletivo · Estágio 2026",
			"body_text":  defaultResultRejectedBody,
			"updated_at": now,
			"updated_by": nil,
		},
	)
	return err
}
