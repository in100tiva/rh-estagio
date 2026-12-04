export function maskPhoneBR(raw: string): string {
  const d = (raw || '').replace(/\D/g, '').slice(0, 11)
  if (d.length <= 2) return d.length ? `(${d}` : ''
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}

export function phoneDigits(raw: string): string {
  return (raw || '').replace(/\D/g, '')
}

export function greeting(): string {
  const h = new Date().getHours()
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
}

export function classNames(...xs: (string | false | null | undefined)[]): string {
  return xs.filter(Boolean).join(' ')
}

// Postgres devolve timestamptz como "2026-05-19 10:07:07.131399+00", que o
// Safari (e versoes antigas de outros browsers) recusa em new Date().
// Normaliza para ISO 8601 antes de parsear e retorna NaN em vez de Invalid Date.
export function parseTimestamp(value: string): number {
  if (!value) return NaN
  let s = value.trim().replace(' ', 'T')
  // "+00" -> "+00:00"; "-03" -> "-03:00"
  s = s.replace(/([+-]\d{2})$/, '$1:00')
  const ms = new Date(s).getTime()
  return Number.isNaN(ms) ? NaN : ms
}

export function formatBRDateTime(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  return d.toLocaleString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function formatBRDate(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })
}

export function formatBRTime(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

export function friendlyRpcError(message: string): string {
  const lookup: Record<string, string> = {
    TOKEN_REQUIRED: 'Digite um token para continuar.',
    TOKEN_INVALID: 'Token inválido ou expirado. Verifique seu e-mail de convite.',
    TOKEN_REVOKED: 'Esse token foi revogado pelo RH. Procure o recrutador.',
    TOKEN_ROLE_MISMATCH: 'Esse token não tem permissão para essa ação.',
    TOKEN_NOT_FOUND: 'Token não encontrado.',
    TOKEN_NOT_REVOKED: 'Só é possível remover tokens revogados.',
    TOKEN_HAS_CANDIDATE: 'Esse token já foi usado por um candidato — apenas revogue.',
    TOKEN_GENERATION_FAILED: 'Não conseguimos gerar um token único. Tente novamente.',
    CANDIDATE_ALREADY_REGISTERED: 'Já existe um cadastro para esse token.',
    CANDIDATE_NOT_REGISTERED: 'Você ainda não completou o cadastro.',
    DEADLINE_EXPIRED: 'Prazo encerrado — entrega não aceita.',
    INVALID_REPO_URL: 'URL inválida. Aceitamos apenas GitHub, GitLab ou Bitbucket via https.',
    INVALID_DAYS: 'Informe entre 1 e 60 dias para estender o prazo.',
    INVALID_EMAIL: 'E-mail inválido — verifique o formato.',
    NOT_AUTHENTICATED: 'Sessão expirada — entre novamente.',
    NOT_AUTHORIZED: 'Sua conta não tem permissão para essa ação.',
    RESEND_NOT_CONFIGURED: 'Envio de e-mail ainda não foi configurado pelo owner (RESEND_API_KEY ausente).',
    RESEND_FAILED: 'O provedor de e-mail rejeitou o envio. Verifique o domínio verificado no Resend.',
    EMAIL_ALREADY_HAS_ACTIVE_TOKEN: 'Esse e-mail já tem um token ativo. Revogue o anterior antes de criar outro.',
    INVALID_EMAILS_ARRAY: 'Lista de e-mails inválida.',
    INVALID_SUBJECT: 'O assunto não pode ficar vazio.',
    INVALID_BODY: 'O corpo da mensagem não pode ficar vazio.',
    TEMPLATE_NOT_FOUND: 'Template de e-mail não encontrado.',
    INVALID_DECISION: 'Decisão inválida — use Aprovar ou Reprovar.',
    CANDIDATE_ALREADY_DECIDED: 'Este candidato já foi avaliado — a decisão não pode ser alterada.',
    CANDIDATE_NOT_FOUND: 'Candidato não encontrado.',
    RATE_LIMITED: 'Muitas tentativas seguidas. Aguarde um minuto e tente novamente.',
  }
  for (const code of Object.keys(lookup)) {
    if (message.includes(code)) return lookup[code]
  }
  return message || 'Algo deu errado. Tente novamente.'
}
