import { useEffect, useMemo, useState } from 'react'
import {
  IconAlert,
  IconCheck,
  IconCopy,
  IconExternal,
  IconKey,
  IconList,
  IconPlus,
  IconRefresh,
  IconSend,
  IconShield,
  IconTrash,
  IconX,
} from '../components/icons'
import { Spinner, Stat } from '../components/ui'
import { classNames, friendlyRpcError } from '../lib/utils'
import {
  bulkCreateCandidateTokens,
  createCandidateToken,
  deleteCandidateToken,
  getEmailTemplate,
  restoreCandidateToken,
  revokeCandidateToken,
  sendTokenEmail,
  updateEmailTemplate,
} from '../lib/api'
import type { AdminTokenRow, BulkCreateResult, EmailTemplate } from '../lib/types'

const APP_URL = (import.meta.env.VITE_APP_URL as string | undefined) ?? 'https://rh.in100tiva.com'

export function TokenManager({
  tokens,
  onChange,
}: {
  tokens: AdminTokenRow[]
  onChange: () => Promise<void>
}) {
  const [modal, setModal] = useState<null | 'bulk' | 'template' | 'resend-pending'>(null)
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null)
  const [copied, setCopied] = useState('')
  const [globalError, setGlobalError] = useState('')

  const active = tokens.filter((t) => !t.revoked)
  const revoked = tokens.filter((t) => t.revoked)
  const used = active.filter((t) => t.usage !== null)
  const unused = active.length - used.length
  const pending = useMemo(
    () => tokens.filter((t) => !t.revoked && !t.email_sent_at && !!t.recipient_email),
    [tokens],
  )

  const sortedTokens = useMemo(
    () =>
      [...tokens].sort((a, b) => {
        if (a.revoked !== b.revoked) return a.revoked ? 1 : -1
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      }),
    [tokens],
  )

  const revoke = async (token: string) => {
    setGlobalError('')
    try {
      await revokeCandidateToken(token)
      await onChange()
    } catch (err) {
      setGlobalError(friendlyRpcError(err instanceof Error ? err.message : String(err)))
    } finally {
      setConfirmRevoke(null)
    }
  }

  const restore = async (token: string) => {
    setGlobalError('')
    try {
      await restoreCandidateToken(token)
      await onChange()
    } catch (err) {
      setGlobalError(friendlyRpcError(err instanceof Error ? err.message : String(err)))
    }
  }

  const remove = async (token: string) => {
    setGlobalError('')
    try {
      await deleteCandidateToken(token)
      await onChange()
    } catch (err) {
      setGlobalError(friendlyRpcError(err instanceof Error ? err.message : String(err)))
    }
  }

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(text)
      setTimeout(() => setCopied(''), 1400)
    } catch {
      /* noop */
    }
  }

  return (
    <div className="animate-fade-up">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <Stat label="Tokens ativos" value={active.length} hint="liberados para login" />
        <Stat label="Já utilizados" value={used.length} hint="acessaram a plataforma" tone="ok" />
        <Stat
          label="Sem uso"
          value={unused}
          hint="aguardando candidato"
          tone={unused > 0 ? 'warn' : 'mute'}
        />
        <Stat label="Revogados" value={revoked.length} hint="sem acesso" tone="mute" />
      </div>

      {globalError && (
        <div className="rounded-xl border border-err/30 bg-err/10 text-err text-sm px-4 py-3 mb-4">
          {globalError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="lg:col-span-1 flex flex-col gap-3">
          <SingleInviteForm onCreated={onChange} />

          <button
            onClick={() => setModal('bulk')}
            className="rounded-2xl border border-card-border bg-card-raised/70 backdrop-blur-xl shadow-card p-5 text-left hover:border-accent/40 transition-colors group"
          >
            <div className="flex items-center gap-3 mb-1">
              <div className="w-9 h-9 rounded-xl bg-accent/10 border border-accent/30 grid place-items-center">
                <IconList size={16} className="text-accent-glow" />
              </div>
              <div>
                <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted">Em lote</div>
                <div className="text-sm font-medium">Convites em massa</div>
              </div>
            </div>
            <p className="text-[12px] text-ink-muted leading-relaxed mt-2">
              Cole vários e-mails de uma vez (vírgula ou linha). Cada um recebe um token único e o e-mail de boas-vindas.
            </p>
          </button>

          <button
            onClick={() => setModal('template')}
            className="rounded-2xl border border-card-border bg-card-raised/70 backdrop-blur-xl shadow-card p-5 text-left hover:border-accent/40 transition-colors group"
          >
            <div className="flex items-center gap-3 mb-1">
              <div className="w-9 h-9 rounded-xl bg-bg-soft border border-card-border grid place-items-center">
                <IconShield size={16} className="text-ink-dim" />
              </div>
              <div>
                <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted">Mensagem</div>
                <div className="text-sm font-medium">Editar template do convite</div>
              </div>
            </div>
            <p className="text-[12px] text-ink-muted leading-relaxed mt-2">
              Personalize o assunto e o corpo do e-mail enviado a cada novo candidato. Inclui pré-visualização.
            </p>
          </button>
        </section>

        <section className="lg:col-span-2">
          <div className="rounded-2xl border border-card-border bg-card-raised/70 backdrop-blur-xl shadow-card overflow-hidden">
            <div className="px-5 py-3 border-b border-white/[0.06] flex items-center gap-3">
              <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted">Tokens emitidos</div>
              <span className="text-[11px] font-mono text-ink-muted">({tokens.length})</span>
              {pending.length > 0 && (
                <button
                  onClick={() => setModal('resend-pending')}
                  className="ml-auto inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1.5 rounded-md border border-warn/40 bg-warn/10 text-warn hover:bg-warn/15 transition-colors btn-press"
                  title="Disparar e-mail para tokens com destinatario mas sem envio confirmado"
                >
                  <IconAlert size={11} />
                  <span>
                    Reenviar pendentes ({pending.length})
                  </span>
                </button>
              )}
            </div>
            {sortedTokens.length === 0 ? (
              <div className="px-5 py-16 text-center text-ink-muted text-sm">Nenhum token emitido ainda.</div>
            ) : (
              <ul className="divide-y divide-white/[0.04]">
                {sortedTokens.map((t) => (
                  <TokenRow
                    key={t.id}
                    t={t}
                    copied={copied}
                    onCopy={copy}
                    onConfirmRevoke={setConfirmRevoke}
                    onRestore={restore}
                    onRemove={remove}
                  />
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      {confirmRevoke && (
        <ConfirmRevokeModal token={confirmRevoke} onCancel={() => setConfirmRevoke(null)} onConfirm={() => revoke(confirmRevoke)} />
      )}
      {modal === 'bulk' && <BulkInviteModal onClose={() => setModal(null)} onDone={onChange} />}
      {modal === 'template' && <TemplateEditorModal onClose={() => setModal(null)} />}
      {modal === 'resend-pending' && (
        <ResendPendingModal
          pending={pending}
          onClose={() => setModal(null)}
          onDone={onChange}
        />
      )}
    </div>
  )
}

/* ─────────────────────────── ROW ─────────────────────────── */
function TokenRow({
  t,
  copied,
  onCopy,
  onConfirmRevoke,
  onRestore,
  onRemove,
}: {
  t: AdminTokenRow
  copied: string
  onCopy: (s: string) => void
  onConfirmRevoke: (token: string) => void
  onRestore: (token: string) => Promise<void>
  onRemove: (token: string) => Promise<void>
}) {
  return (
    <li
      className={classNames(
        'px-5 py-3.5 grid grid-cols-[1.5fr_1.7fr_1fr_auto] gap-4 items-center',
        t.revoked && 'opacity-60',
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-mono tracking-wider text-ink">{t.token}</span>
          {t.revoked && <span className="text-[10px] uppercase tracking-[0.18em] text-err">Revogado</span>}
          {!t.revoked && t.email_sent_at && (
            <span
              title={`E-mail enviado em ${new Date(t.email_sent_at).toLocaleString('pt-BR')}`}
              className="inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.18em] text-ok"
            >
              <IconCheck size={9} /> enviado
            </span>
          )}
          {!t.revoked && !t.email_sent_at && t.recipient_email && (
            <span
              title="E-mail destino registrado mas nao enviado ainda"
              className="inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.18em] text-warn"
            >
              <IconAlert size={9} /> pendente
            </span>
          )}
        </div>
        <div className="text-[11px] text-ink-muted truncate">{t.note}</div>
      </div>
      <div className="min-w-0">
        {t.recipient_email ? (
          <div>
            <div className="text-[12px] text-ink truncate font-mono">{t.recipient_email}</div>
            {t.usage ? (
              <div className="text-[11px] text-ink-muted truncate">
                {t.usage.has_submission ? <span className="text-ok">entregou · </span> : <span className="text-warn">cadastrou · </span>}
                {t.usage.name}
              </div>
            ) : (
              <div className="text-[11px] text-ink-muted italic">aguardando cadastro</div>
            )}
          </div>
        ) : (
          <span className="text-[12px] text-ink-muted italic">sem e-mail (token legado)</span>
        )}
      </div>
      <div className="text-[11px] font-mono text-ink-muted">
        {new Date(t.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}
      </div>
      <div className="flex items-center gap-1 justify-end">
        <button
          onClick={() => onCopy(t.token)}
          className="p-1.5 rounded-md hover:bg-white/[0.06] text-ink-muted hover:text-ink transition-colors"
          title="Copiar token"
        >
          {copied === t.token ? <IconCheck size={14} className="text-ok" /> : <IconCopy size={14} />}
        </button>
        {t.revoked ? (
          <>
            <button
              onClick={() => onRestore(t.token)}
              className="p-1.5 rounded-md hover:bg-white/[0.06] text-ink-muted hover:text-ok transition-colors"
              title="Reativar"
            >
              <IconRefresh size={14} />
            </button>
            {!t.usage && (
              <button
                onClick={() => onRemove(t.token)}
                className="p-1.5 rounded-md hover:bg-err/10 text-ink-muted hover:text-err transition-colors"
                title="Remover permanentemente"
              >
                <IconTrash size={14} />
              </button>
            )}
          </>
        ) : (
          <button
            onClick={() => onConfirmRevoke(t.token)}
            className="p-1.5 rounded-md hover:bg-err/10 text-ink-muted hover:text-err transition-colors"
            title="Revogar"
          >
            <IconTrash size={14} />
          </button>
        )}
      </div>
    </li>
  )
}

/* ─────────────────────────── SINGLE INVITE FORM ─────────────────────────── */
function SingleInviteForm({ onCreated }: { onCreated: () => Promise<void> }) {
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [justCreated, setJustCreated] = useState<{ token: string; email: string } | null>(null)
  const [sending, setSending] = useState(false)
  const [sentOk, setSentOk] = useState(false)

  const validate = () => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())

  const create = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!validate()) {
      setError('E-mail inválido.')
      return
    }
    setBusy(true)
    setError('')
    setSentOk(false)
    try {
      const created = await createCandidateToken(email.trim(), note.trim() || undefined)
      setJustCreated({ token: created.token, email: created.recipient_email })
      setEmail('')
      setNote('')
      await onCreated()

      // dispara email automatico de convite
      setSending(true)
      try {
        await sendTokenEmail({ targetToken: created.token, kind: 'invite' })
        setSentOk(true)
        await onCreated()
      } catch (sendErr) {
        // criou token mas falhou envio — admin pode reenviar manualmente
        setError(`Token criado mas e-mail falhou: ${friendlyRpcError(sendErr instanceof Error ? sendErr.message : String(sendErr))}`)
      } finally {
        setSending(false)
      }
    } catch (err) {
      setError(friendlyRpcError(err instanceof Error ? err.message : String(err)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-2xl border border-card-border bg-card-raised/70 backdrop-blur-xl shadow-card p-5">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-9 h-9 rounded-xl bg-accent/10 border border-accent/30 grid place-items-center">
          <IconPlus size={16} className="text-accent-glow" />
        </div>
        <div className="leading-tight">
          <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted">Novo convite</div>
          <div className="text-sm font-medium">Token + e-mail individual</div>
        </div>
      </div>

      <form onSubmit={create} className="space-y-3">
        <div>
          <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted mb-1.5">E-mail do candidato</div>
          <div
            className={classNames(
              'rounded-xl border bg-bg-soft px-3.5 py-2.5 focus-within:border-accent/70 transition-colors',
              error && !email ? 'border-err/60' : 'border-card-border',
            )}
          >
            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                if (error) setError('')
              }}
              placeholder="candidato@email.com"
              className="w-full text-ink text-[14px]"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        </div>

        <div>
          <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted mb-1.5">Observação (opcional)</div>
          <div className="rounded-xl border border-card-border bg-bg-soft px-3.5 py-2.5 focus-within:border-accent/70 transition-colors">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex.: Indicação do Lucas · RH"
              className="w-full text-ink text-[14px]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={busy || sending}
          className="w-full rounded-xl bg-accent hover:bg-accent-soft disabled:opacity-70 transition-colors text-white font-medium py-3 px-4 flex items-center justify-center gap-2 btn-press shadow-glow"
        >
          {busy ? (
            <>
              <Spinner /> <span>Criando token…</span>
            </>
          ) : sending ? (
            <>
              <Spinner /> <span>Enviando convite…</span>
            </>
          ) : (
            <>
              <IconSend size={14} />
              <span>Criar e enviar convite</span>
            </>
          )}
        </button>
      </form>

      {error && (
        <div className="mt-3 rounded-lg border border-err/30 bg-err/10 px-3 py-2 text-err text-xs flex items-center gap-1.5">
          <IconAlert size={12} /> {error}
        </div>
      )}

      {justCreated && (
        <div className="mt-4 rounded-xl border border-ok/30 bg-ok/[0.06] p-3.5 animate-fade-up">
          <div className="flex items-center gap-2 mb-2">
            <IconCheck size={14} className="text-ok" />
            <div className="text-[12px] text-ok font-medium">
              {sentOk ? 'Token criado e e-mail enviado' : sending ? 'Token criado — enviando…' : 'Token criado'}
            </div>
          </div>
          <div className="rounded-lg bg-bg/60 border border-card-border px-3 py-2 text-[12px] font-mono">
            <div className="text-ink">{justCreated.token}</div>
            <div className="text-ink-muted text-[11px]">→ {justCreated.email}</div>
          </div>
        </div>
      )}
    </div>
  )
}

/* ─────────────────────────── BULK INVITE MODAL ─────────────────────────── */
function BulkInviteModal({
  onClose,
  onDone,
}: {
  onClose: () => void
  onDone: () => Promise<void>
}) {
  const [raw, setRaw] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<BulkCreateResult[] | null>(null)
  const [error, setError] = useState('')
  const [stage, setStage] = useState<'compose' | 'preview' | 'sending' | 'done'>('compose')
  const [sendingProgress, setSendingProgress] = useState({ current: 0, total: 0 })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stage !== 'sending') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, stage])

  // Parse: split por virgula, ponto-virgula, newline, espaço; dedup; lowercase; valid
  const parsed = useMemo(() => {
    const tokens = raw.split(/[,;\n\r\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean)
    const seen = new Set<string>()
    const valid: string[] = []
    const invalid: string[] = []
    for (const t of tokens) {
      if (seen.has(t)) continue
      seen.add(t)
      if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t)) valid.push(t)
      else invalid.push(t)
    }
    return { valid, invalid }
  }, [raw])

  const create = async () => {
    if (parsed.valid.length === 0) return
    setBusy(true)
    setError('')
    setStage('sending')
    setSendingProgress({ current: 0, total: parsed.valid.length })
    try {
      const created = await bulkCreateCandidateTokens(parsed.valid, note.trim() || undefined)
      setResults(created)

      // dispara emails individualmente em sequência para nao explodir o Resend rate limit
      const successful = created.filter((r) => r.status === 'created' && r.token)
      for (let i = 0; i < successful.length; i++) {
        setSendingProgress({ current: i + 1, total: successful.length })
        try {
          await sendTokenEmail({ targetToken: successful[i].token!, kind: 'invite' })
        } catch {
          // mantém o token criado; admin pode reenviar manualmente
        }
      }
      await onDone()
      setStage('done')
    } catch (err) {
      setError(friendlyRpcError(err instanceof Error ? err.message : String(err)))
      setStage('compose')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] animate-fade-in" onClick={() => stage !== 'sending' && onClose()}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div className="absolute inset-0 grid place-items-center p-6 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="max-w-[640px] w-full rounded-2xl border border-card-border bg-card-raised shadow-card animate-fade-up">
          <div className="px-6 py-4 border-b border-white/[0.06] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-accent/10 border border-accent/30 grid place-items-center">
                <IconList size={15} className="text-accent-glow" />
              </div>
              <div>
                <div className="text-sm font-medium">Convites em massa</div>
                <div className="text-[11px] text-ink-muted">Cole vários e-mails — separados por vírgula, ponto-vírgula ou nova linha</div>
              </div>
            </div>
            {stage !== 'sending' && (
              <button
                onClick={onClose}
                className="w-8 h-8 grid place-items-center rounded-lg hover:bg-white/[0.06] text-ink-dim hover:text-ink transition-colors"
              >
                <IconX size={16} />
              </button>
            )}
          </div>

          <div className="p-6">
            {stage === 'compose' && (
              <>
                <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted mb-1.5">E-mails dos candidatos</div>
                <textarea
                  rows={6}
                  value={raw}
                  onChange={(e) => setRaw(e.target.value)}
                  placeholder={'candidato1@email.com, candidato2@email.com\ncandidato3@email.com'}
                  className="w-full rounded-xl border border-card-border bg-bg-soft px-3.5 py-2.5 text-ink text-[14px] font-mono focus:outline-none focus:border-accent/70 transition-colors resize-y"
                  spellCheck={false}
                />
                <div className="flex items-center justify-between text-[11px] mt-2">
                  <span className="text-ok">
                    {parsed.valid.length} válido{parsed.valid.length !== 1 ? 's' : ''}
                  </span>
                  {parsed.invalid.length > 0 && (
                    <span className="text-err">
                      {parsed.invalid.length} inválido{parsed.invalid.length !== 1 ? 's' : ''}: {parsed.invalid.slice(0, 3).join(', ')}
                      {parsed.invalid.length > 3 && '…'}
                    </span>
                  )}
                </div>

                <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted mt-4 mb-1.5">Observação (opcional)</div>
                <div className="rounded-xl border border-card-border bg-bg-soft px-3.5 py-2.5 focus-within:border-accent/70 transition-colors">
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Ex.: Lote indicações — Lucas RH"
                    className="w-full text-ink text-[14px]"
                  />
                </div>

                {error && (
                  <div className="mt-3 rounded-lg border border-err/30 bg-err/10 px-3 py-2 text-err text-xs">{error}</div>
                )}

                <div className="flex items-center gap-2 mt-5">
                  <button
                    onClick={onClose}
                    className="flex-1 text-sm px-4 py-2.5 rounded-xl border border-card-border bg-bg-soft text-ink-dim hover:text-ink transition-colors btn-press"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={() => setStage('preview')}
                    disabled={parsed.valid.length === 0}
                    className="flex-[1.5] inline-flex items-center justify-center gap-2 rounded-xl bg-accent hover:bg-accent-soft disabled:opacity-40 disabled:cursor-not-allowed text-white py-2.5 px-4 transition-colors btn-press shadow-glow"
                  >
                    <IconExternal size={14} />
                    <span className="text-sm font-medium">Pré-visualizar e-mail ({parsed.valid.length})</span>
                  </button>
                </div>
              </>
            )}

            {stage === 'preview' && (
              <BulkPreviewStage
                emails={parsed.valid}
                note={note}
                onBack={() => setStage('compose')}
                onConfirm={create}
                busy={busy}
              />
            )}

            {stage === 'sending' && (
              <div className="text-center py-10">
                <Spinner size={28} />
                <div className="text-sm text-ink mt-3">
                  Enviando convite {sendingProgress.current} de {sendingProgress.total}…
                </div>
                <div className="text-[11px] text-ink-muted mt-1">Não feche essa janela.</div>
              </div>
            )}

            {stage === 'done' && results && (
              <BulkDoneStage results={results} onClose={onClose} />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function BulkPreviewStage({
  emails,
  note,
  onBack,
  onConfirm,
  busy,
}: {
  emails: string[]
  note: string
  onBack: () => void
  onConfirm: () => void
  busy: boolean
}) {
  const [tmpl, setTmpl] = useState<EmailTemplate | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    getEmailTemplate()
      .then(setTmpl)
      .catch((e) => setErr(friendlyRpcError(e instanceof Error ? e.message : String(e))))
  }, [])

  if (err) return <div className="text-err text-sm">{err}</div>
  if (!tmpl) return <div className="text-center py-10"><Spinner /></div>

  const preview = renderTemplatePreview(tmpl, { token: 'CAND-XXXXXX', appUrl: APP_URL })

  return (
    <div className="animate-fade-in">
      <div className="rounded-xl border border-warn/30 bg-warn/[0.06] p-3 mb-4 flex items-start gap-2 text-[12px] text-ink-dim">
        <IconAlert size={13} className="text-warn shrink-0 mt-0.5" />
        <div>
          Você vai disparar <strong className="text-ink">{emails.length}</strong> convite{emails.length !== 1 ? 's' : ''}.
          Cada candidato recebe um <strong className="text-ink">token único</strong> e este e-mail.
          {note && (
            <>
              {' '}Observação interna do lote: <span className="font-mono text-ink-dim">{note}</span>.
            </>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-card-border bg-bg/60 p-4 mb-4 max-h-[400px] overflow-y-auto">
        <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted mb-2">Assunto</div>
        <div className="text-sm text-ink mb-4">{preview.subject}</div>
        <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted mb-2">Corpo</div>
        <div className="text-[13px] text-ink-dim whitespace-pre-wrap leading-relaxed">{preview.body}</div>
      </div>

      <details className="rounded-lg border border-card-border bg-bg-soft mb-4">
        <summary className="text-[11px] text-ink-muted px-3 py-2 cursor-pointer hover:text-ink">
          Ver lista de destinatários ({emails.length})
        </summary>
        <ul className="px-3 pb-3 text-[11px] font-mono text-ink-dim space-y-0.5 max-h-[150px] overflow-y-auto">
          {emails.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </details>

      <div className="flex items-center gap-2">
        <button
          onClick={onBack}
          className="flex-1 text-sm px-4 py-2.5 rounded-xl border border-card-border bg-bg-soft text-ink-dim hover:text-ink transition-colors btn-press"
        >
          Voltar
        </button>
        <button
          onClick={onConfirm}
          disabled={busy}
          className="flex-[1.5] inline-flex items-center justify-center gap-2 rounded-xl bg-accent hover:bg-accent-soft text-white py-2.5 px-4 transition-colors btn-press shadow-glow disabled:opacity-70"
        >
          <IconSend size={14} />
          <span className="text-sm font-medium">Disparar {emails.length} convite{emails.length !== 1 ? 's' : ''}</span>
        </button>
      </div>
    </div>
  )
}

function BulkDoneStage({ results, onClose }: { results: BulkCreateResult[]; onClose: () => void }) {
  const created = results.filter((r) => r.status === 'created')
  const errors = results.filter((r) => r.status === 'error')
  return (
    <div className="animate-fade-up">
      <div className="text-center mb-5">
        <div className="w-12 h-12 mx-auto rounded-full bg-ok/15 border border-ok/30 grid place-items-center mb-3">
          <IconCheck size={22} className="text-ok" />
        </div>
        <div className="text-base font-medium">Lote concluído</div>
        <div className="text-[13px] text-ink-dim mt-1">
          {created.length} criado{created.length !== 1 ? 's' : ''} · {errors.length} erro{errors.length !== 1 ? 's' : ''}
        </div>
      </div>

      {errors.length > 0 && (
        <div className="rounded-xl border border-warn/30 bg-warn/[0.06] p-3 mb-4">
          <div className="text-[11px] tracking-[0.18em] uppercase text-warn mb-2">Não criados</div>
          <ul className="text-[12px] font-mono text-ink-dim space-y-1">
            {errors.map((r) => (
              <li key={r.email}>
                {r.email} <span className="text-ink-muted">— {errorCodeLabel(r.error_code)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <button
        onClick={onClose}
        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-accent hover:bg-accent-soft text-white py-2.5 px-4 transition-colors btn-press shadow-glow"
      >
        Fechar
      </button>
    </div>
  )
}

function errorCodeLabel(code: string | null): string {
  switch (code) {
    case 'EMPTY':
      return 'vazio'
    case 'INVALID_FORMAT':
      return 'e-mail inválido'
    case 'ALREADY_INVITED':
      return 'já tem token ativo'
    default:
      return code ?? 'erro desconhecido'
  }
}

/* ─────────────────────────── TEMPLATE EDITOR ─────────────────────────── */
function TemplateEditorModal({ onClose }: { onClose: () => void }) {
  const [tmpl, setTmpl] = useState<EmailTemplate | null>(null)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [savedTick, setSavedTick] = useState(false)
  const [loadErr, setLoadErr] = useState('')

  useEffect(() => {
    getEmailTemplate()
      .then((t) => {
        setTmpl(t)
        setSubject(t.subject)
        setBody(t.body_text)
      })
      .catch((e) => setLoadErr(friendlyRpcError(e instanceof Error ? e.message : String(e))))
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const dirty = tmpl && (subject !== tmpl.subject || body !== tmpl.body_text)

  const save = async () => {
    setBusy(true)
    setError('')
    try {
      const updated = await updateEmailTemplate('token_invite', subject, body)
      setTmpl(updated)
      setSavedTick(true)
      setTimeout(() => setSavedTick(false), 1600)
    } catch (err) {
      setError(friendlyRpcError(err instanceof Error ? err.message : String(err)))
    } finally {
      setBusy(false)
    }
  }

  const preview = renderTemplatePreview(
    { subject, body_text: body },
    { token: 'CAND-XXXXXX', appUrl: APP_URL },
  )

  return (
    <div className="fixed inset-0 z-[60] animate-fade-in" onClick={onClose}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div className="absolute inset-0 grid place-items-center p-6 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="max-w-[900px] w-full rounded-2xl border border-card-border bg-card-raised shadow-card animate-fade-up">
          <div className="px-6 py-4 border-b border-white/[0.06] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-accent/10 border border-accent/30 grid place-items-center">
                <IconKey size={15} className="text-accent-glow" />
              </div>
              <div>
                <div className="text-sm font-medium">Mensagem do convite</div>
                <div className="text-[11px] text-ink-muted">Personalize e veja o preview ao vivo</div>
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 grid place-items-center rounded-lg hover:bg-white/[0.06] text-ink-dim hover:text-ink transition-colors"
            >
              <IconX size={16} />
            </button>
          </div>

          {loadErr ? (
            <div className="p-6 text-err text-sm">{loadErr}</div>
          ) : !tmpl ? (
            <div className="p-10 text-center"><Spinner /></div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-0 max-h-[70vh]">
              {/* Editor */}
              <div className="p-6 border-b lg:border-b-0 lg:border-r border-white/[0.06] flex flex-col gap-3 overflow-y-auto">
                <div>
                  <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted mb-1.5">Assunto</div>
                  <div className="rounded-xl border border-card-border bg-bg-soft px-3.5 py-2.5 focus-within:border-accent/70 transition-colors">
                    <input
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      className="w-full text-ink text-[14px]"
                    />
                  </div>
                </div>

                <div className="flex-1 flex flex-col">
                  <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted mb-1.5">
                    Corpo · suporta <span className="font-mono text-ink-dim">{'{{token}}'}</span>{' '}
                    <span className="font-mono text-ink-dim">{'{{app_url}}'}</span>{' '}
                    <span className="font-mono text-ink-dim">{'{{deadline}}'}</span>{' '}
                    <span className="font-mono text-ink-dim">{'{{candidate_name}}'}</span>
                  </div>
                  <textarea
                    rows={18}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    className="flex-1 w-full rounded-xl border border-card-border bg-bg-soft px-3.5 py-2.5 text-ink text-[13px] font-mono focus:outline-none focus:border-accent/70 transition-colors resize-y"
                    spellCheck={false}
                  />
                  <div className="text-[10px] text-ink-muted mt-1.5">
                    Listas com hífen (<span className="font-mono">- item</span>) viram bullets. Linhas em branco viram parágrafos.
                  </div>
                </div>

                {error && (
                  <div className="rounded-lg border border-err/30 bg-err/10 px-3 py-2 text-err text-xs">{error}</div>
                )}

                <div className="flex items-center gap-2 pt-2">
                  <button
                    onClick={onClose}
                    className="flex-1 text-sm px-4 py-2.5 rounded-xl border border-card-border bg-bg-soft text-ink-dim hover:text-ink transition-colors btn-press"
                  >
                    Fechar
                  </button>
                  <button
                    onClick={save}
                    disabled={busy || !dirty}
                    className={classNames(
                      'flex-[1.5] inline-flex items-center justify-center gap-2 rounded-xl py-2.5 px-4 transition-colors btn-press text-white shadow-glow',
                      savedTick ? 'bg-ok' : 'bg-accent hover:bg-accent-soft',
                      'disabled:opacity-40',
                    )}
                  >
                    {busy ? <Spinner /> : savedTick ? <IconCheck size={14} /> : <IconCheck size={14} />}
                    <span className="text-sm font-medium">
                      {busy ? 'Salvando…' : savedTick ? 'Salvo!' : dirty ? 'Salvar alterações' : 'Sem alterações'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Preview */}
              <div className="p-6 bg-bg overflow-y-auto">
                <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted mb-2">Pré-visualização</div>
                <div className="rounded-xl border border-card-border bg-bg-soft p-4">
                  <div className="pb-3 border-b border-white/[0.06] mb-3">
                    <div className="text-[11px] text-ink-muted mb-1">Assunto</div>
                    <div className="text-sm text-ink">{preview.subject}</div>
                  </div>
                  <div className="text-[13px] text-ink-dim whitespace-pre-wrap leading-relaxed">{preview.body}</div>
                  <div className="mt-4 pt-4 border-t border-white/[0.06]">
                    <a
                      href="#"
                      onClick={(e) => e.preventDefault()}
                      className="inline-block rounded-lg bg-accent text-white px-4 py-2 text-[13px] font-medium"
                    >
                      Acessar plataforma →
                    </a>
                  </div>
                </div>
                <p className="text-[11px] text-ink-muted mt-3">
                  Placeholders são substituídos no envio real. Aqui usamos <span className="font-mono">CAND-XXXXXX</span> como exemplo.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function renderTemplatePreview(
  tmpl: Pick<EmailTemplate, 'subject' | 'body_text'>,
  vars: { token: string; appUrl: string },
): { subject: string; body: string } {
  const interp = (s: string) =>
    s.replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g, (_, key) => {
      if (key === 'token') return vars.token
      if (key === 'app_url') return vars.appUrl
      if (key === 'deadline') return 'a definir após cadastro'
      if (key === 'candidate_name') return 'Candidato(a)'
      return ''
    })
  return { subject: interp(tmpl.subject), body: interp(tmpl.body_text) }
}

/* ─────────────────────────── CONFIRM REVOKE ─────────────────────────── */
function ConfirmRevokeModal({
  token,
  onCancel,
  onConfirm,
}: {
  token: string
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 animate-fade-in" onClick={onCancel}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="absolute inset-0 grid place-items-center p-6" onClick={(e) => e.stopPropagation()}>
        <div className="max-w-[400px] w-full rounded-2xl border border-err/30 bg-card-raised shadow-card p-5 animate-fade-up">
          <div className="flex items-start gap-3 mb-4">
            <div className="w-9 h-9 rounded-xl bg-err/10 border border-err/30 grid place-items-center shrink-0">
              <IconAlert size={16} className="text-err" />
            </div>
            <div>
              <div className="text-sm font-medium">Revogar token?</div>
              <div className="text-[12px] text-ink-dim mt-0.5">
                O token <span className="font-mono text-ink">{token}</span> deixará de funcionar imediatamente. O e-mail
                associado fica liberado para um novo convite.
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              onClick={onCancel}
              className="text-xs px-3 py-2 rounded-lg border border-card-border bg-bg-soft text-ink-dim hover:text-ink transition-colors"
            >
              Cancelar
            </button>
            <button
              onClick={onConfirm}
              className="text-xs px-3 py-2 rounded-lg bg-err text-white hover:bg-err/90 transition-colors btn-press"
            >
              Revogar acesso
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ─────────────────────── RESEND PENDING MODAL ─────────────────────── */
type ResendResult = {
  token: string
  email: string
  ok: boolean
  error?: string
}

function ResendPendingModal({
  pending,
  onClose,
  onDone,
}: {
  pending: AdminTokenRow[]
  onClose: () => void
  onDone: () => Promise<void>
}) {
  const [stage, setStage] = useState<'confirm' | 'sending' | 'done'>('confirm')
  const [progress, setProgress] = useState({ current: 0, total: pending.length })
  const [results, setResults] = useState<ResendResult[]>([])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stage !== 'sending') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, stage])

  const dispatch = async () => {
    setStage('sending')
    setProgress({ current: 0, total: pending.length })
    const collected: ResendResult[] = []
    for (let i = 0; i < pending.length; i++) {
      const row = pending[i]
      setProgress({ current: i + 1, total: pending.length })
      try {
        // 'invite' = ainda nao foi enviado pela primeira vez (caso do lote
        // interrompido); para tokens que ja receberam o convite original
        // o backend nao distingue — kind so altera o assunto.
        await sendTokenEmail({ targetToken: row.token, kind: 'invite' })
        collected.push({ token: row.token, email: row.recipient_email ?? '', ok: true })
      } catch (err) {
        collected.push({
          token: row.token,
          email: row.recipient_email ?? '',
          ok: false,
          error: friendlyRpcError(err instanceof Error ? err.message : String(err)),
        })
      }
    }
    setResults(collected)
    await onDone()
    setStage('done')
  }

  const okCount = results.filter((r) => r.ok).length
  const errCount = results.length - okCount

  return (
    <div className="fixed inset-0 z-[60] animate-fade-in" onClick={() => stage !== 'sending' && onClose()}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div className="absolute inset-0 grid place-items-center p-6 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="max-w-[560px] w-full rounded-2xl border border-card-border bg-card-raised shadow-card animate-fade-up">
          <div className="px-6 py-4 border-b border-white/[0.06] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-warn/10 border border-warn/30 grid place-items-center">
                <IconAlert size={15} className="text-warn" />
              </div>
              <div>
                <div className="text-sm font-medium">Reenviar pendentes</div>
                <div className="text-[11px] text-ink-muted">
                  Tokens com destinatário mas sem envio confirmado
                </div>
              </div>
            </div>
            {stage !== 'sending' && (
              <button
                onClick={onClose}
                className="w-8 h-8 grid place-items-center rounded-lg hover:bg-white/[0.06] text-ink-dim hover:text-ink transition-colors"
              >
                <IconX size={16} />
              </button>
            )}
          </div>

          <div className="p-6">
            {stage === 'confirm' && (
              <div>
                <div className="rounded-xl border border-warn/30 bg-warn/[0.06] p-3 mb-4 flex items-start gap-2 text-[12px] text-ink-dim">
                  <IconAlert size={13} className="text-warn shrink-0 mt-0.5" />
                  <div>
                    Vou disparar o convite para <strong className="text-ink">{pending.length}</strong> destinatário
                    {pending.length !== 1 ? 's' : ''}. São tokens criados (ex.: lote interrompido por refresh) cujo{' '}
                    <span className="font-mono text-ink-dim">email_sent_at</span> está vazio. Cada um recebe o mesmo
                    template de convite que o lote original.
                  </div>
                </div>

                <details className="rounded-lg border border-card-border bg-bg-soft mb-4" open={pending.length <= 8}>
                  <summary className="text-[11px] text-ink-muted px-3 py-2 cursor-pointer hover:text-ink">
                    Ver destinatários ({pending.length})
                  </summary>
                  <ul className="px-3 pb-3 text-[11px] font-mono text-ink-dim space-y-0.5 max-h-[220px] overflow-y-auto">
                    {pending.map((t) => (
                      <li key={t.id} className="flex items-center justify-between gap-3">
                        <span className="text-ink">{t.token}</span>
                        <span className="text-ink-muted truncate">{t.recipient_email}</span>
                      </li>
                    ))}
                  </ul>
                </details>

                <div className="flex items-center gap-2">
                  <button
                    onClick={onClose}
                    className="flex-1 text-sm px-4 py-2.5 rounded-xl border border-card-border bg-bg-soft text-ink-dim hover:text-ink transition-colors btn-press"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={dispatch}
                    className="flex-[1.5] inline-flex items-center justify-center gap-2 rounded-xl bg-accent hover:bg-accent-soft text-white py-2.5 px-4 transition-colors btn-press shadow-glow"
                  >
                    <IconSend size={14} />
                    <span className="text-sm font-medium">
                      Reenviar {pending.length} convite{pending.length !== 1 ? 's' : ''}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {stage === 'sending' && (
              <div className="text-center py-10">
                <Spinner size={28} />
                <div className="text-sm text-ink mt-3">
                  Enviando convite {progress.current} de {progress.total}…
                </div>
                <div className="text-[11px] text-ink-muted mt-1">Não feche essa janela.</div>
                <div className="mt-5 max-w-[300px] mx-auto h-1.5 rounded-full bg-card-border overflow-hidden">
                  <div
                    className="h-full bg-accent transition-[width] duration-300"
                    style={{
                      width: `${progress.total === 0 ? 0 : (progress.current / progress.total) * 100}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {stage === 'done' && (
              <div className="animate-fade-up">
                <div className="text-center mb-5">
                  <div
                    className={classNames(
                      'w-12 h-12 mx-auto rounded-full border grid place-items-center mb-3',
                      errCount === 0 ? 'bg-ok/15 border-ok/30' : 'bg-warn/15 border-warn/30',
                    )}
                  >
                    {errCount === 0 ? (
                      <IconCheck size={22} className="text-ok" />
                    ) : (
                      <IconAlert size={22} className="text-warn" />
                    )}
                  </div>
                  <div className="text-base font-medium">
                    {errCount === 0 ? 'Convites enviados' : 'Lote concluído com erros'}
                  </div>
                  <div className="text-[13px] text-ink-dim mt-1">
                    {okCount} enviado{okCount !== 1 ? 's' : ''} · {errCount} falha{errCount !== 1 ? 's' : ''}
                  </div>
                </div>

                {errCount > 0 && (
                  <div className="rounded-xl border border-err/30 bg-err/[0.06] p-3 mb-4">
                    <div className="text-[11px] tracking-[0.18em] uppercase text-err mb-2">
                      Falharam — abra um por um para reenviar manual
                    </div>
                    <ul className="text-[12px] font-mono text-ink-dim space-y-1 max-h-[180px] overflow-y-auto">
                      {results
                        .filter((r) => !r.ok)
                        .map((r) => (
                          <li key={r.token}>
                            <span className="text-ink">{r.token}</span>{' '}
                            <span className="text-ink-muted">→ {r.email}</span>
                            <div className="text-[11px] text-err pl-3">{r.error}</div>
                          </li>
                        ))}
                    </ul>
                  </div>
                )}

                <button
                  onClick={onClose}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-accent hover:bg-accent-soft text-white py-2.5 px-4 transition-colors btn-press shadow-glow"
                >
                  Fechar
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
