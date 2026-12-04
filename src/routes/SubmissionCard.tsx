import { useState } from 'react'
import {
  IconAlert,
  IconCheck,
  IconClock,
  IconCopy,
  IconExternal,
  IconGitBranch,
  IconLock,
  IconSend,
} from '../components/icons'
import { Mini, Spinner } from '../components/ui'
import { classNames, formatBRDate, formatBRTime, friendlyRpcError } from '../lib/utils'
import { submitUrl } from '../lib/api'
import {
  CHALLENGE_RELEASE_LABEL_DATE,
  CHALLENGE_RELEASE_LABEL_TIME,
} from '../lib/challenge'
import type { Submission } from '../lib/types'

function validateRepoUrl(v: string): string {
  if (!v.trim()) return 'Cole o link do seu repositório.'
  let parsed: URL
  try {
    parsed = new URL(v.trim())
  } catch {
    return 'URL inválida — verifique se começa com https://'
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return 'Use uma URL http(s).'
  const host = parsed.hostname.toLowerCase()
  if (!/(github\.com|gitlab\.com|bitbucket\.org)$/.test(host)) {
    return 'Aceitamos apenas GitHub, GitLab ou Bitbucket.'
  }
  return ''
}

export function SubmissionCard({
  token,
  expired,
  released,
  submission,
  candidateName,
  onSubmitted,
}: {
  token: string
  expired: boolean
  released: boolean
  submission: Submission | null
  candidateName: string
  onSubmitted: (s: Submission) => void
}) {
  const [url, setUrl] = useState(submission?.url ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [editMode, setEditMode] = useState(!submission)
  const [justSent, setJustSent] = useState(false)
  const [prevSubmission, setPrevSubmission] = useState(submission)
  const [prevExpired, setPrevExpired] = useState(expired)

  if (submission !== prevSubmission) {
    setPrevSubmission(submission)
    if (submission) {
      setUrl(submission.url)
      setEditMode(false)
    }
  }

  // Se o prazo expira enquanto o candidato esta com edit mode aberto, fecha automaticamente
  if (expired !== prevExpired) {
    setPrevExpired(expired)
    if (expired && editMode && submission) {
      setEditMode(false)
    }
  }

  // 1) Antes da liberacao do desafio: nao mostra formulario.
  //    Quem ja entregou continua vendo o estado entregue normalmente.
  if (!released && !submission) {
    return <LockedState />
  }

  // 2) Prazo encerrado: bloqueio total do envio (defense in depth + clareza UX)
  if (expired) {
    return submission ? (
      <ExpiredWithSubmission submission={submission} candidateName={candidateName} />
    ) : (
      <ExpiredWithoutSubmission />
    )
  }

  // 3) Estado normal (dentro do prazo)
  const send = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (expired || !released) return
    const err = validateRepoUrl(url)
    if (err) {
      setError(err)
      return
    }
    setError('')
    setBusy(true)
    try {
      const result = await submitUrl(token, url.trim())
      onSubmitted({
        id: result.id,
        url: url.trim(),
        submitted_at: result.submitted_at,
        updated_at: result.updated_at,
      })
      setEditMode(false)
      setJustSent(true)
      setTimeout(() => setJustSent(false), 1800)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(friendlyRpcError(msg))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      className={classNames(
        'relative rounded-2xl border bg-card-raised/70 backdrop-blur-xl shadow-card overflow-hidden transition-colors',
        submission && !editMode ? 'border-ok/30' : 'border-card-border',
      )}
    >
      <div className="px-6 pt-5 pb-4 border-b border-white/[0.06] flex items-center gap-3">
        <div
          className={classNames(
            'w-10 h-10 rounded-xl border grid place-items-center',
            submission && !editMode ? 'bg-ok/10 border-ok/30' : 'bg-accent/10 border-accent/30',
          )}
        >
          {submission && !editMode ? (
            <IconCheck size={18} className="text-ok" />
          ) : (
            <IconSend size={17} className="text-accent-glow" />
          )}
        </div>
        <div className="flex-1 leading-tight">
          <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted">Entrega</div>
          <div className="text-sm font-medium">
            {submission && !editMode ? 'Entrega registrada' : 'Enviar entrega'}
          </div>
        </div>
        {submission && !editMode && (
          <button
            onClick={() => setEditMode(true)}
            className="text-xs text-ink-dim hover:text-ink transition-colors px-2.5 py-1.5 rounded-md hover:bg-white/[0.04]"
          >
            Atualizar link
          </button>
        )}
      </div>

      <div className="p-6">
        {submission && !editMode ? (
          <SubmittedState submission={submission} candidateName={candidateName} justSent={justSent} />
        ) : (
          <form onSubmit={send} className="space-y-3">
            <div
              className={classNames(
                'flex items-center gap-2.5 rounded-xl border bg-bg-soft px-3.5 py-3 transition-colors focus-within:border-accent/70',
                error ? 'border-err/60' : 'border-card-border',
              )}
            >
              <IconGitBranch size={15} className={error ? 'text-err' : 'text-ink-muted'} />
              <input
                type="text"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value)
                  if (error) setError('')
                }}
                placeholder="https://github.com/seu-usuario/seu-projeto"
                className="flex-1 text-ink text-[14px] font-mono"
                spellCheck={false}
                autoComplete="off"
                disabled={busy}
              />
            </div>
            <div className="min-h-[18px]">
              {error ? (
                <div className="text-err text-xs flex items-center gap-1.5 animate-fade-in">
                  <IconAlert size={12} /> {error}
                </div>
              ) : (
                <div className="text-ink-muted text-xs">Aceitamos GitHub, GitLab ou Bitbucket. URL pública ou com acesso.</div>
              )}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full group relative rounded-xl text-white font-medium py-3.5 px-4 flex items-center justify-center gap-2 btn-press transition-colors bg-accent hover:bg-accent-soft shadow-glow animate-pulse-glow disabled:opacity-70"
            >
              {busy ? (
                <>
                  <Spinner />
                  <span>Enviando…</span>
                </>
              ) : (
                <>
                  <IconSend size={15} />
                  <span>{submission ? 'Atualizar entrega' : 'Entregar Desafio'}</span>
                </>
              )}
            </button>

            {submission && (
              <button
                type="button"
                onClick={() => {
                  setEditMode(false)
                  setUrl(submission.url)
                  setError('')
                }}
                className="w-full text-ink-muted hover:text-ink-dim text-xs py-1 transition-colors"
              >
                Cancelar
              </button>
            )}
          </form>
        )}
      </div>
    </section>
  )
}

/* ──────────────────────────────────────────────────────────────────────────
 * EXPIRED STATES — sem entrega vs com entrega
 * ────────────────────────────────────────────────────────────────────────── */

function ExpiredWithSubmission({
  submission,
  candidateName,
}: {
  submission: Submission
  candidateName: string
}) {
  const dateStr = formatBRDate(submission.updated_at)
  const timeStr = formatBRTime(submission.updated_at)
  const protocol = `EST26-${String(new Date(submission.submitted_at).getTime()).slice(-6)}`

  return (
    <section className="relative rounded-2xl border border-err/40 bg-card-raised/70 backdrop-blur-xl shadow-card overflow-hidden">
      <div className="px-6 pt-5 pb-4 border-b border-err/20 flex items-center gap-3 bg-err/[0.04]">
        <div className="w-10 h-10 rounded-xl bg-err/10 border border-err/40 grid place-items-center">
          <IconLock size={17} className="text-err" />
        </div>
        <div className="flex-1 leading-tight">
          <div className="text-[10px] tracking-[0.22em] uppercase text-err">Entregas bloqueadas</div>
          <div className="text-sm font-medium text-err">Prazo encerrado</div>
        </div>
      </div>

      <div className="p-6 space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-ok/30 bg-ok/[0.06] p-3.5">
          <IconCheck size={18} className="text-ok mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-ok text-sm font-medium">Sua entrega foi recebida dentro do prazo.</div>
            <div className="text-ink-dim text-xs mt-0.5">
              Obrigada{candidateName ? `, ${candidateName.split(/\s+/)[0]}` : ''}. Você receberá um retorno em até 5 dias úteis.
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-card-border bg-bg-soft overflow-hidden">
          <div className="flex items-center gap-2 px-3.5 py-2.5 border-b border-white/[0.06]">
            <IconGitBranch size={13} className="text-ink-muted" />
            <span className="text-[10px] tracking-[0.2em] uppercase text-ink-muted">Repositório enviado</span>
          </div>
          <div className="flex items-center gap-2 px-3.5 py-3">
            <div className="flex-1 truncate text-[13px] font-mono text-ink-dim">{submission.url}</div>
            <a
              href={submission.url}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 p-1.5 rounded-md hover:bg-white/[0.06] text-ink-muted hover:text-ink transition-colors"
              title="Abrir em nova aba"
            >
              <IconExternal size={14} />
            </a>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <Mini label="Data" value={dateStr} />
          <Mini label="Hora" value={timeStr} />
          <Mini label="Protocolo" mono value={protocol} />
          <Mini label="Status" value={<span className="text-ok">Confirmada</span>} />
        </div>

        <div className="rounded-lg border border-card-border bg-bg-soft/60 px-3.5 py-2.5 text-[11px] text-ink-muted flex items-start gap-2">
          <IconLock size={12} className="text-ink-muted mt-0.5 shrink-0" />
          <span>O prazo encerrou. Atualizações no link do repositório não são mais aceitas. Sua entrega está congelada para avaliação.</span>
        </div>
      </div>
    </section>
  )
}

function ExpiredWithoutSubmission() {
  return (
    <section className="relative rounded-2xl border border-err/40 bg-card-raised/70 backdrop-blur-xl shadow-card overflow-hidden">
      <div className="px-6 pt-5 pb-4 border-b border-err/20 flex items-center gap-3 bg-err/[0.04]">
        <div className="w-10 h-10 rounded-xl bg-err/10 border border-err/40 grid place-items-center">
          <IconLock size={17} className="text-err" />
        </div>
        <div className="flex-1 leading-tight">
          <div className="text-[10px] tracking-[0.22em] uppercase text-err">Entregas bloqueadas</div>
          <div className="text-sm font-medium text-err">Prazo encerrado</div>
        </div>
      </div>

      <div className="p-6 space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-err/30 bg-err/[0.08] p-4">
          <IconAlert size={18} className="text-err mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-err text-sm font-medium">Entrega não recebida dentro do prazo</div>
            <div className="text-ink-dim text-xs mt-1 leading-relaxed">
              O prazo de 7 dias para envio do desafio terminou. O envio do repositório está bloqueado nesta plataforma a
              partir de agora.
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-card-border bg-bg-soft/60 px-4 py-3">
          <div className="flex items-center gap-2 mb-2">
            <IconLock size={13} className="text-ink-muted" />
            <span className="text-[10px] tracking-[0.2em] uppercase text-ink-muted">Envio bloqueado</span>
          </div>
          <div className="text-[12px] text-ink-muted leading-relaxed">
            Se você acredita que houve um equívoco com o prazo, entre em contato com o time de recrutamento por e-mail
            informando seu token. Apenas a equipe pode reabrir um envio em casos excepcionais.
          </div>
        </div>
      </div>
    </section>
  )
}

/* ──────────────────────────────────────────────────────────────────────────
 * NORMAL SUBMITTED STATE
 * ────────────────────────────────────────────────────────────────────────── */

function SubmittedState({
  submission,
  candidateName,
  justSent,
}: {
  submission: Submission
  candidateName: string
  justSent: boolean
}) {
  const [copied, setCopied] = useState(false)
  const dateStr = formatBRDate(submission.updated_at)
  const timeStr = formatBRTime(submission.updated_at)
  const protocol = `EST26-${String(new Date(submission.submitted_at).getTime()).slice(-6)}`

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(submission.url)
      setCopied(true)
      setTimeout(() => setCopied(false), 1400)
    } catch {
      /* noop */
    }
  }

  return (
    <div className={classNames('space-y-4', justSent ? 'animate-fade-up' : 'animate-fade-in')}>
      <div className="flex items-start gap-3 rounded-xl border border-ok/30 bg-ok/[0.06] p-3.5">
        <IconCheck size={18} className="text-ok mt-0.5 shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="text-ok text-sm font-medium">Recebemos sua entrega.</div>
          <div className="text-ink-dim text-xs mt-0.5">
            Obrigada{candidateName ? `, ${candidateName.split(/\s+/)[0]}` : ''}. Você receberá um retorno em até 5 dias úteis.
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-card-border bg-bg-soft overflow-hidden">
        <div className="flex items-center gap-2 px-3.5 py-2.5 border-b border-white/[0.06]">
          <IconGitBranch size={13} className="text-ink-muted" />
          <span className="text-[10px] tracking-[0.2em] uppercase text-ink-muted">Repositório enviado</span>
        </div>
        <div className="flex items-center gap-2 px-3.5 py-3">
          <div className="flex-1 truncate text-[13px] font-mono text-ink-dim">{submission.url}</div>
          <button
            onClick={copy}
            className="shrink-0 p-1.5 rounded-md hover:bg-white/[0.06] text-ink-muted hover:text-ink transition-colors"
            title="Copiar link"
          >
            {copied ? <IconCheck size={14} className="text-ok" /> : <IconCopy size={14} />}
          </button>
          <a
            href={submission.url}
            target="_blank"
            rel="noreferrer"
            className="shrink-0 p-1.5 rounded-md hover:bg-white/[0.06] text-ink-muted hover:text-ink transition-colors"
            title="Abrir em nova aba"
          >
            <IconExternal size={14} />
          </a>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <Mini label="Data" value={dateStr} />
        <Mini label="Hora" value={timeStr} />
        <Mini label="Protocolo" mono value={protocol} />
        <Mini label="Status" value={<span className="text-ok">Confirmada</span>} />
      </div>
    </div>
  )
}

/* ──────────────────────────────────────────────────────────────────────────
 * LOCKED STATE — antes da liberacao do desafio
 * ────────────────────────────────────────────────────────────────────────── */

function LockedState() {
  return (
    <section className="rounded-2xl border border-card-border bg-card-raised/70 backdrop-blur-xl shadow-card overflow-hidden">
      <div className="px-6 pt-5 pb-4 border-b border-white/[0.06] flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-warn/10 border border-warn/30 grid place-items-center">
          <IconClock size={17} className="text-warn" />
        </div>
        <div className="flex-1 leading-tight">
          <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted">Entrega</div>
          <div className="text-sm font-medium">Aguardando liberação</div>
        </div>
      </div>
      <div className="p-6">
        <div className="rounded-xl border border-card-border bg-bg-soft px-4 py-4 text-center">
          <p className="text-ink-dim text-sm leading-relaxed">
            O envio do repositório será liberado junto com o desafio em{' '}
            <span className="text-ink font-medium">{CHALLENGE_RELEASE_LABEL_DATE}</span> às{' '}
            <span className="text-ink font-medium">{CHALLENGE_RELEASE_LABEL_TIME}</span>.
          </p>
          <p className="text-ink-muted text-xs mt-2">
            Assim que o relógio chegar lá, o formulário aparece aqui — sem precisar recarregar.
          </p>
        </div>
      </div>
    </section>
  )
}
