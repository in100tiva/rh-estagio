import type {
  AdminCandidateRow,
  AdminTokenRow,
  AuditEntry,
  BulkCreateResult,
  CandidateDashboard,
  CandidateDecisionResult,
  CreatedTokenWithEmail,
  Decision,
  EmailTemplate,
  EmailTemplateKind,
  ExtendDeadlineResult,
  SendEmailResult,
  SubmitResult,
  ValidateTokenResult,
  WhoamiAdmin,
} from './types'

async function extractError(res: Response): Promise<Error> {
  let msg = `HTTP ${res.status}`
  try {
    const parsed = (await res.json()) as { error?: string }
    if (typeof parsed?.error === 'string' && parsed.error) msg = parsed.error
  } catch {
    /* corpo não-JSON; mantém status HTTP */
  }
  return new Error(msg)
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  })
  if (!res.ok) throw await extractError(res)
  const data = (await res.json()) as T | null | undefined
  if (data === null || data === undefined) {
    throw new Error('Resposta vazia do servidor.')
  }
  return data
}

async function requestVoid(path: string, init: RequestInit = {}): Promise<void> {
  const res = await fetch(path, { ...init, credentials: 'include' })
  if (!res.ok) throw await extractError(res)
}

function postJson<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, { method: 'POST', body: JSON.stringify(body) })
}

// ============================================================================
// Candidato — auth via token no corpo JSON
// ============================================================================

export function validateToken(token: string): Promise<ValidateTokenResult> {
  return postJson<ValidateTokenResult>('/api/candidate/validate', { token })
}

export function registerCandidate(input: {
  token: string
  name: string
  age: number
  phone: string
  email: string
}): Promise<{ candidate_id: string; deadline: string }> {
  return postJson<{ candidate_id: string; deadline: string }>('/api/candidate/register', {
    token: input.token,
    name: input.name,
    age: input.age,
    phone: input.phone,
    email: input.email,
  })
}

export function getCandidateDashboard(token: string): Promise<CandidateDashboard> {
  return postJson<CandidateDashboard>('/api/candidate/dashboard', { token })
}

export function submitUrl(token: string, url: string): Promise<SubmitResult> {
  return postJson<SubmitResult>('/api/candidate/submit', { token, url })
}

// ============================================================================
// Admin — auth via cookie de sessão HttpOnly (GitHub OAuth)
// ============================================================================

export function whoamiAdmin(): Promise<WhoamiAdmin> {
  return request<WhoamiAdmin>('/api/admin/whoami')
}

export function listCandidatesAdmin(): Promise<AdminCandidateRow[]> {
  return request<AdminCandidateRow[]>('/api/admin/candidates')
}

export function listTokensAdmin(): Promise<AdminTokenRow[]> {
  return request<AdminTokenRow[]>('/api/admin/tokens')
}

export function createCandidateToken(
  recipientEmail: string,
  note?: string,
): Promise<CreatedTokenWithEmail> {
  return postJson<CreatedTokenWithEmail>('/api/admin/tokens', {
    recipient_email: recipientEmail,
    note: note ?? '',
  })
}

export function bulkCreateCandidateTokens(
  emails: string[],
  note?: string,
): Promise<BulkCreateResult[]> {
  return postJson<BulkCreateResult[]>('/api/admin/tokens/bulk', {
    emails,
    note: note ?? '',
  })
}

export function getEmailTemplate(
  kind: EmailTemplateKind = 'token_invite',
): Promise<EmailTemplate> {
  return request<EmailTemplate>(`/api/admin/email-templates/${encodeURIComponent(kind)}`)
}

export function updateEmailTemplate(
  kind: EmailTemplateKind,
  subject: string,
  bodyText: string,
): Promise<EmailTemplate> {
  return request<EmailTemplate>(`/api/admin/email-templates/${encodeURIComponent(kind)}`, {
    method: 'PUT',
    body: JSON.stringify({ subject, body_text: bodyText }),
  })
}

export function revokeCandidateToken(targetToken: string): Promise<void> {
  return requestVoid(`/api/admin/tokens/${encodeURIComponent(targetToken)}/revoke`, {
    method: 'POST',
  })
}

export function restoreCandidateToken(targetToken: string): Promise<void> {
  return requestVoid(`/api/admin/tokens/${encodeURIComponent(targetToken)}/restore`, {
    method: 'POST',
  })
}

export function deleteCandidateToken(targetToken: string): Promise<void> {
  return requestVoid(`/api/admin/tokens/${encodeURIComponent(targetToken)}`, {
    method: 'DELETE',
  })
}

export function extendDeadlineAdmin(
  targetToken: string,
  days: number,
): Promise<ExtendDeadlineResult> {
  return postJson<ExtendDeadlineResult>(
    `/api/admin/candidates/${encodeURIComponent(targetToken)}/extend-deadline`,
    { days },
  )
}

export function listAuditLogAdmin(limit = 100): Promise<AuditEntry[]> {
  return request<AuditEntry[]>(`/api/admin/audit-log?limit=${limit}`)
}

// Envia e-mail via backend. Retry só para falhas de rede/transporte (sem resposta HTTP).
// Respostas 4xx/5xx com JSON NÃO sofrem retry e lançam `new Error(serverMsg)`.
async function invokeSendEmail(body: Record<string, unknown>): Promise<SendEmailResult> {
  const delays = [0, 500, 1500]
  let lastError: Error | null = null

  for (const delay of delays) {
    if (delay > 0) await new Promise((r) => setTimeout(r, delay))

    let res: Response
    try {
      res = await fetch('/api/admin/emails/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      })
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err))
      continue
    }

    if (!res.ok) throw await extractError(res)

    const data = (await res.json()) as SendEmailResult | null | undefined
    if (!data) throw new Error('Resposta vazia do servidor.')
    return data
  }

  throw lastError ?? new Error('Falha ao enviar e-mail (transporte).')
}

export async function sendTokenEmail(input: {
  targetToken: string
  recipientEmail?: string // se omitido, backend usa recipient_email do token (ou email salvo do candidato)
  kind?: 'invite' | 'resend' // 'invite' para 1o envio; 'resend' para reenvios
}): Promise<SendEmailResult> {
  return invokeSendEmail({
    target_token: input.targetToken,
    recipient_email: input.recipientEmail ?? null,
    kind: input.kind ?? 'resend',
  })
}

// Envia o e-mail de resultado (aprovado/reprovado). subject/body opcionais
// permitem disparar uma versão editada sem alterar o template salvo.
export async function sendDecisionEmail(input: {
  targetToken: string
  decision: Decision
  recipientEmail?: string
  subject?: string
  body?: string
}): Promise<SendEmailResult> {
  return invokeSendEmail({
    target_token: input.targetToken,
    recipient_email: input.recipientEmail ?? null,
    kind: input.decision,
    subject: input.subject ?? null,
    body: input.body ?? null,
  })
}

// Registra a decisão final do candidato. Imutável após definida.
export function setCandidateDecision(
  targetToken: string,
  decision: Decision,
): Promise<CandidateDecisionResult> {
  return postJson<CandidateDecisionResult>(
    `/api/admin/candidates/${encodeURIComponent(targetToken)}/decision`,
    { decision },
  )
}

// ============================================================================
// Auth helpers (GitHub OAuth via sessão cookie HttpOnly)
// ============================================================================

export async function signInWithGithub(): Promise<void> {
  window.location.assign('/auth/github')
}

export async function signOutGithub(): Promise<void> {
  await requestVoid('/api/admin/logout', { method: 'POST' })
}
