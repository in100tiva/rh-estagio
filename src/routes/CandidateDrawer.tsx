import { useEffect, useRef, useState } from 'react'
import {
  IconAlert,
  IconCheck,
  IconClock,
  IconExternal,
  IconGitBranch,
  IconSend,
  IconWhatsapp,
  IconX,
} from '../components/icons'
import { Mini, Spinner } from '../components/ui'
import { classNames, formatBRDateTime, friendlyRpcError, phoneDigits } from '../lib/utils'
import {
  extendDeadlineAdmin,
  getEmailTemplate,
  sendDecisionEmail,
  sendTokenEmail,
  setCandidateDecision,
  updateEmailTemplate,
} from '../lib/api'
import type { AdminCandidateRow, Decision, EmailTemplate } from '../lib/types'

export function CandidateDrawer({ c, onClose }: { c: AdminCandidateRow; onClose: () => void }) {
  const [modal, setModal] = useState<null | 'extend' | 'resend'>(null)
  const [decideModal, setDecideModal] = useState<Decision | null>(null)
  const [quickSend, setQuickSend] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [quickSendError, setQuickSendError] = useState('')
  const [localDecision, setLocalDecision] = useState<{ decision: Decision; at: string } | null>(
    c.candidate.decision ? { decision: c.candidate.decision, at: c.candidate.decision_at ?? '' } : null,
  )

  const anyModalOpen = modal !== null || decideModal !== null

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (anyModalOpen) {
          setModal(null)
          setDecideModal(null)
        } else onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, anyModalOpen])

  // 1-click: envia para o email salvo do candidato sem abrir modal
  const sendToSavedEmail = async () => {
    setQuickSend('sending')
    setQuickSendError('')
    try {
      await sendTokenEmail({ targetToken: c.token }) // recipientEmail omitido = usa email salvo
      setQuickSend('sent')
      setTimeout(() => setQuickSend('idle'), 2200)
    } catch (err) {
      setQuickSend('error')
      setQuickSendError(friendlyRpcError(err instanceof Error ? err.message : String(err)))
      setTimeout(() => setQuickSend('idle'), 4000)
    }
  }

  return (
    <div className="fixed inset-0 z-50 animate-fade-in">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <aside className="absolute right-0 top-0 h-full w-full sm:w-[480px] bg-bg-soft border-l border-card-border shadow-2xl animate-fade-up overflow-y-auto">
        <div className="px-6 py-5 border-b border-white/[0.06] flex items-center justify-between sticky top-0 bg-bg-soft z-10">
          <div className="leading-tight">
            <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted">Candidato</div>
            <div className="text-sm font-medium">{c.candidate.name}</div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 grid place-items-center rounded-lg hover:bg-white/[0.06] text-ink-dim hover:text-ink transition-colors"
          >
            <IconX size={16} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 gap-2">
            <Mini label="Token" mono value={c.token} />
            <Mini label="Idade" value={`${c.candidate.age} anos`} />
            <Mini label="Cadastro" value={new Date(c.candidate.registered_at).toLocaleDateString('pt-BR')} />
            <Mini
              label="Status"
              value={
                c.submission ? <span className="text-ok">Entregue</span> : <span className="text-warn">Pendente</span>
              }
            />
          </div>

          <a
            href={`mailto:${c.candidate.email}`}
            className="flex items-center gap-3 rounded-xl border border-card-border bg-bg-soft hover:border-accent/40 hover:bg-white/[0.03] transition-colors px-4 py-3 group"
          >
            <div className="w-9 h-9 rounded-lg bg-accent/10 border border-accent/30 grid place-items-center shrink-0">
              <IconSend size={14} className="text-accent-glow" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted">E-mail principal</div>
              <div className="text-sm font-mono text-ink truncate">{c.candidate.email}</div>
            </div>
            <IconExternal size={14} className="text-ink-muted group-hover:text-ink transition-colors" />
          </a>

          <Mini label="Prazo" mono value={formatBRDateTime(c.candidate.deadline)} />

          {c.candidate.phone && (
            <a
              href={`https://wa.me/55${phoneDigits(c.candidate.phone)}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-3 rounded-xl border border-ok/30 bg-ok/[0.06] hover:bg-ok/[0.10] transition-colors px-4 py-3 group"
            >
              <div className="w-9 h-9 rounded-lg bg-ok/15 grid place-items-center shrink-0">
                <IconWhatsapp size={16} className="text-ok" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted">WhatsApp — contato 3ª etapa</div>
                <div className="text-sm font-mono text-ink">{c.candidate.phone}</div>
              </div>
              <IconExternal size={14} className="text-ink-muted group-hover:text-ok transition-colors" />
            </a>
          )}

          {c.submission ? (
            <div className="rounded-xl border border-ok/30 bg-ok/[0.06] p-4">
              <div className="flex items-center gap-2 mb-3">
                <IconCheck size={15} className="text-ok" />
                <div className="text-sm text-ok font-medium">Entrega registrada</div>
              </div>
              <div className="rounded-lg bg-bg/60 border border-card-border px-3 py-2.5 mb-3 flex items-center gap-2">
                <IconGitBranch size={13} className="text-ink-muted shrink-0" />
                <a
                  href={c.submission.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 truncate text-[12px] font-mono text-ink-dim hover:text-ink transition-colors"
                >
                  {c.submission.url}
                </a>
                <a
                  href={c.submission.url}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 p-1 rounded hover:bg-white/[0.06] text-ink-muted hover:text-ink"
                >
                  <IconExternal size={13} />
                </a>
              </div>
              <div className="text-[11px] text-ink-muted">
                Enviado em <span className="text-ink-dim">{formatBRDateTime(c.submission.updated_at)}</span>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-warn/30 bg-warn/[0.06] p-4 flex items-start gap-3">
              <IconAlert size={16} className="text-warn mt-0.5 shrink-0" />
              <div>
                <div className="text-sm text-warn font-medium">Sem entrega até o momento</div>
                <div className="text-[12px] text-ink-dim mt-0.5">
                  Candidato ainda não enviou o repositório do desafio.
                </div>
              </div>
            </div>
          )}

          <div>
            <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted mb-2">Resultado</div>
            {localDecision ? (
              <div
                className={classNames(
                  'rounded-xl border p-4',
                  localDecision.decision === 'approved'
                    ? 'border-ok/30 bg-ok/[0.06]'
                    : 'border-err/30 bg-err/[0.06]',
                )}
              >
                <div className="flex items-center gap-2">
                  {localDecision.decision === 'approved' ? (
                    <IconCheck size={15} className="text-ok" />
                  ) : (
                    <IconX size={15} className="text-err" />
                  )}
                  <div
                    className={classNames(
                      'text-sm font-medium',
                      localDecision.decision === 'approved' ? 'text-ok' : 'text-err',
                    )}
                  >
                    {localDecision.decision === 'approved'
                      ? 'Candidato aprovado'
                      : 'Candidato reprovado'}
                  </div>
                </div>
                <div className="text-[11px] text-ink-muted mt-1">
                  {localDecision.at
                    ? `Decisão registrada em ${formatBRDateTime(localDecision.at)}`
                    : 'Decisão registrada.'}{' '}
                  · não pode ser alterada.
                </div>
                <button
                  onClick={() => setDecideModal(localDecision.decision)}
                  className="mt-3 text-xs px-3 py-2 rounded-lg border border-card-border bg-card-raised hover:border-accent/40 text-ink-dim hover:text-ink transition-colors inline-flex items-center gap-1.5"
                >
                  <IconSend size={12} />
                  Reenviar e-mail de resultado
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  onClick={() => setDecideModal('approved')}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl py-2.5 px-4 border border-ok/40 bg-ok/10 text-ok hover:bg-ok/15 transition-colors btn-press"
                >
                  <IconCheck size={14} />
                  <span className="text-sm font-medium">Aprovar</span>
                </button>
                <button
                  onClick={() => setDecideModal('rejected')}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl py-2.5 px-4 border border-err/40 bg-err/10 text-err hover:bg-err/15 transition-colors btn-press"
                >
                  <IconX size={14} />
                  <span className="text-sm font-medium">Reprovar</span>
                </button>
              </div>
            )}
          </div>

          <div>
            <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted mb-2">Ações</div>

            {/* 1-click: envia para email salvo */}
            <button
              onClick={sendToSavedEmail}
              disabled={quickSend === 'sending'}
              className={classNames(
                'w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 px-4 mb-2 transition-colors btn-press border',
                quickSend === 'sent'
                  ? 'bg-ok/10 border-ok/40 text-ok'
                  : quickSend === 'error'
                    ? 'bg-err/10 border-err/40 text-err'
                    : 'bg-accent hover:bg-accent-soft border-transparent text-white shadow-glow disabled:opacity-70',
              )}
              title={`Envia para ${c.candidate.email}`}
            >
              {quickSend === 'sending' ? (
                <>
                  <Spinner /> <span className="text-sm">Enviando para {c.candidate.email}…</span>
                </>
              ) : quickSend === 'sent' ? (
                <>
                  <IconCheck size={14} /> <span className="text-sm font-medium">E-mail enviado</span>
                </>
              ) : quickSend === 'error' ? (
                <>
                  <IconAlert size={14} /> <span className="text-sm">Falhou — tente outro</span>
                </>
              ) : (
                <>
                  <IconSend size={14} />
                  <span className="text-sm font-medium">Enviar para {c.candidate.email}</span>
                </>
              )}
            </button>
            {quickSendError && (
              <div className="text-[11px] text-err mb-2 animate-fade-in">{quickSendError}</div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setModal('resend')}
                className="text-xs px-3 py-2 rounded-lg border border-card-border bg-card-raised hover:border-accent/40 text-ink-dim hover:text-ink transition-colors inline-flex items-center gap-1.5"
                title="Enviar para outro e-mail (override)"
              >
                <IconSend size={12} />
                Enviar para outro e-mail
              </button>
              <button
                onClick={() => setModal('extend')}
                className="text-xs px-3 py-2 rounded-lg border border-card-border bg-card-raised hover:border-accent/40 text-ink-dim hover:text-ink transition-colors inline-flex items-center gap-1.5"
              >
                <IconClock size={12} />
                Estender prazo
              </button>
            </div>
          </div>
        </div>
      </aside>

      {modal === 'extend' && (
        <ExtendDeadlineModal candidate={c} onClose={() => setModal(null)} />
      )}
      {modal === 'resend' && (
        <ResendInstructionsModal candidate={c} onClose={() => setModal(null)} />
      )}
      {decideModal && (
        <DecisionModal
          candidate={c}
          decision={decideModal}
          alreadyDecided={localDecision?.decision === decideModal}
          onDecided={(at) => setLocalDecision({ decision: decideModal, at })}
          onClose={() => setDecideModal(null)}
        />
      )}
    </div>
  )
}

function ExtendDeadlineModal({ candidate, onClose }: { candidate: AdminCandidateRow; onClose: () => void }) {
  const [days, setDays] = useState(3)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ newDeadline: string } | null>(null)

  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      const result = await extendDeadlineAdmin(candidate.token, days)
      setDone({ newDeadline: result.new_deadline })
    } catch (err) {
      setError(friendlyRpcError(err instanceof Error ? err.message : String(err)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalShell onClose={onClose} title="Estender prazo" subtitle={candidate.candidate.name}>
      {done ? (
        <SuccessPanel
          title="Prazo atualizado"
          description={`Novo prazo: ${formatBRDateTime(done.newDeadline)}`}
          onClose={onClose}
        />
      ) : (
        <>
          <div className="text-sm text-ink-dim mb-4">
            Atual: <span className="font-mono text-ink-dim">{formatBRDateTime(candidate.candidate.deadline)}</span>
          </div>

          <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted mb-1.5">Adicionar (dias)</div>
          <div className="flex items-center gap-2 mb-2">
            {[1, 3, 7, 14].map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={classNames(
                  'flex-1 text-sm py-2 rounded-lg border transition-colors',
                  days === d
                    ? 'border-accent bg-accent/10 text-accent-glow'
                    : 'border-card-border bg-bg-soft text-ink-dim hover:text-ink',
                )}
              >
                +{d}
              </button>
            ))}
          </div>
          <div className="rounded-xl border border-card-border bg-bg-soft px-3.5 py-2.5 focus-within:border-accent/70 transition-colors">
            <input
              type="number"
              min={1}
              max={60}
              value={days}
              onChange={(e) => setDays(Math.max(1, Math.min(60, parseInt(e.target.value || '1', 10))))}
              className="w-full text-ink text-[15px] font-mono"
            />
          </div>
          <div className="text-[11px] text-ink-muted mt-1.5">Mínimo 1 dia, máximo 60.</div>

          {error && (
            <div className="rounded-lg border border-err/30 bg-err/10 px-3 py-2 text-err text-xs mt-3 flex items-center gap-1.5">
              <IconAlert size={12} /> {error}
            </div>
          )}

          <ModalFooter
            onCancel={onClose}
            primaryLabel={busy ? 'Estendendo…' : `Estender +${days}d`}
            onPrimary={submit}
            busy={busy}
          />
        </>
      )}
    </ModalShell>
  )
}

function ResendInstructionsModal({ candidate, onClose }: { candidate: AdminCandidateRow; onClose: () => void }) {
  // Pre-preenche com email salvo (override de admin)
  const [email, setEmail] = useState(candidate.candidate.email)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  const isDifferent = email.trim().toLowerCase() !== candidate.candidate.email.toLowerCase()

  const validate = () => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())

  const submit = async () => {
    if (!validate()) {
      setError('E-mail inválido — verifique o formato.')
      return
    }
    setBusy(true)
    setError('')
    try {
      // Se for o mesmo email salvo, manda sem recipientEmail (backend usa salvo)
      await sendTokenEmail({
        targetToken: candidate.token,
        recipientEmail: isDifferent ? email.trim() : undefined,
      })
      setDone(true)
    } catch (err) {
      setError(friendlyRpcError(err instanceof Error ? err.message : String(err)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ModalShell onClose={onClose} title="Enviar instruções" subtitle={candidate.candidate.name}>
      {done ? (
        <SuccessPanel
          title="E-mail enviado"
          description={`Instruções entregues a ${email}.`}
          onClose={onClose}
        />
      ) : (
        <>
          <div className="text-sm text-ink-dim mb-4 leading-relaxed">
            Envia o token <span className="font-mono text-ink">{candidate.token}</span> + link da plataforma. Por padrão
            vai para o e-mail cadastrado.
          </div>

          <div className="flex items-center justify-between mb-1.5">
            <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted">E-mail destino</div>
            {isDifferent && (
              <button
                type="button"
                onClick={() => setEmail(candidate.candidate.email)}
                className="text-[11px] text-accent-glow hover:text-accent transition-colors"
              >
                Voltar ao salvo
              </button>
            )}
          </div>
          <div
            className={classNames(
              'rounded-xl border bg-bg-soft px-3.5 py-2.5 transition-colors focus-within:border-accent/70',
              error ? 'border-err/60' : 'border-card-border',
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
              className="w-full text-ink text-[15px]"
              autoFocus
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <div className="text-[11px] text-ink-muted mt-1.5">
            {isDifferent ? 'Você está enviando para um e-mail diferente do cadastrado.' : 'E-mail do cadastro do candidato.'}
          </div>

          {error && (
            <div className="rounded-lg border border-err/30 bg-err/10 px-3 py-2 text-err text-xs mt-3 flex items-center gap-1.5">
              <IconAlert size={12} /> {error}
            </div>
          )}

          <ModalFooter
            onCancel={onClose}
            primaryLabel={busy ? 'Enviando…' : 'Enviar'}
            onPrimary={submit}
            busy={busy}
          />
        </>
      )}
    </ModalShell>
  )
}

const APP_URL = (import.meta.env.VITE_APP_URL as string | undefined) ?? 'https://rh.in100tiva.com'

function DecisionModal({
  candidate,
  decision,
  alreadyDecided,
  onDecided,
  onClose,
}: {
  candidate: AdminCandidateRow
  decision: Decision
  alreadyDecided: boolean
  onDecided: (decisionAt: string) => void
  onClose: () => void
}) {
  const kind = decision === 'approved' ? 'result_approved' : 'result_rejected'
  const approved = decision === 'approved'

  const [tmpl, setTmpl] = useState<EmailTemplate | null>(null)
  const [loadErr, setLoadErr] = useState('')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [email, setEmail] = useState(candidate.candidate.email)
  const [saveDefault, setSaveDefault] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [stage, setStage] = useState<'compose' | 'done'>('compose')
  const [decided, setDecided] = useState(alreadyDecided)
  const savedRef = useRef(false)

  useEffect(() => {
    getEmailTemplate(kind)
      .then((t) => {
        setTmpl(t)
        setSubject(t.subject)
        setBody(t.body_text)
      })
      .catch((e) => setLoadErr(friendlyRpcError(e instanceof Error ? e.message : String(e))))
  }, [kind])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, busy])

  const dirty = !!tmpl && (subject !== tmpl.subject || body !== tmpl.body_text)
  const emailValid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())

  const fill = (s: string) =>
    s.replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g, (_, k: string) => {
      if (k === 'candidate_name') return candidate.candidate.name || 'Candidato(a)'
      if (k === 'deadline') return formatBRDateTime(candidate.candidate.deadline)
      if (k === 'app_url') return APP_URL
      if (k === 'token') return candidate.token
      return ''
    })

  const submit = async () => {
    const subj = subject.trim()
    const bod = body.trim()
    if (!subj || !bod) {
      setError('Assunto e corpo da mensagem não podem ficar vazios.')
      return
    }
    if (!emailValid) {
      setError('E-mail inválido — verifique o formato.')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (saveDefault && dirty && !savedRef.current) {
        const updated = await updateEmailTemplate(kind, subj, bod)
        setTmpl(updated)
        savedRef.current = true
      }
      if (!decided) {
        const res = await setCandidateDecision(candidate.token, decision)
        setDecided(true)
        onDecided(res.decision_at)
      }
      await sendDecisionEmail({
        targetToken: candidate.token,
        decision,
        recipientEmail: email.trim(),
        subject: subj,
        body: bod,
      })
      setStage('done')
    } catch (err) {
      setError(friendlyRpcError(err instanceof Error ? err.message : String(err)))
    } finally {
      setBusy(false)
    }
  }

  const title = alreadyDecided
    ? 'Reenviar e-mail de resultado'
    : approved
      ? 'Aprovar candidato'
      : 'Reprovar candidato'
  const primaryLabel = busy
    ? 'Enviando…'
    : decided
      ? 'Reenviar e-mail de resultado'
      : approved
        ? 'Aprovar e enviar e-mail'
        : 'Reprovar e enviar e-mail'

  return (
    <div className="fixed inset-0 z-[60] animate-fade-in" onClick={() => !busy && onClose()}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div
        className="absolute inset-0 grid place-items-center p-6 overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="max-w-[640px] w-full rounded-2xl border border-card-border bg-card-raised shadow-card animate-fade-up my-auto">
          <div className="px-6 py-4 border-b border-white/[0.06] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div
                className={classNames(
                  'w-9 h-9 rounded-xl border grid place-items-center',
                  approved ? 'bg-ok/10 border-ok/30' : 'bg-err/10 border-err/30',
                )}
              >
                {approved ? (
                  <IconCheck size={15} className="text-ok" />
                ) : (
                  <IconX size={15} className="text-err" />
                )}
              </div>
              <div className="leading-tight">
                <div className="text-sm font-medium">{title}</div>
                <div className="text-[11px] text-ink-muted mt-0.5">{candidate.candidate.name}</div>
              </div>
            </div>
            <button
              onClick={() => !busy && onClose()}
              className="w-8 h-8 grid place-items-center rounded-lg hover:bg-white/[0.06] text-ink-dim hover:text-ink transition-colors"
            >
              <IconX size={16} />
            </button>
          </div>

          <div className="p-6">
            {loadErr ? (
              <div className="text-err text-sm">{loadErr}</div>
            ) : !tmpl ? (
              <div className="py-10 text-center">
                <Spinner />
              </div>
            ) : stage === 'done' ? (
              <SuccessPanel
                title="E-mail de resultado enviado"
                description={`${approved ? 'Aprovação' : 'Reprovação'} registrada e e-mail entregue a ${email.trim()}.`}
                onClose={onClose}
              />
            ) : (
              <>
                <div
                  className={classNames(
                    'rounded-xl border p-3 mb-4 flex items-start gap-2 text-[12px] text-ink-dim',
                    approved ? 'border-ok/30 bg-ok/[0.06]' : 'border-err/30 bg-err/[0.06]',
                  )}
                >
                  <IconAlert
                    size={13}
                    className={classNames('shrink-0 mt-0.5', approved ? 'text-ok' : 'text-err')}
                  />
                  <div>
                    A decisão <strong className="text-ink">{approved ? 'Aprovado' : 'Reprovado'}</strong> é
                    definitiva e não poderá ser alterada depois. Revise o e-mail abaixo — você pode editá-lo
                    antes de enviar.
                  </div>
                </div>

                <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted mb-1.5">
                  E-mail destino
                </div>
                <div
                  className={classNames(
                    'rounded-xl border bg-bg-soft px-3.5 py-2.5 mb-3 transition-colors focus-within:border-accent/70',
                    error && !emailValid ? 'border-err/60' : 'border-card-border',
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

                <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted mb-1.5">Assunto</div>
                <div className="rounded-xl border border-card-border bg-bg-soft px-3.5 py-2.5 mb-3 focus-within:border-accent/70 transition-colors">
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full text-ink text-[14px]"
                  />
                </div>

                <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted mb-1.5">
                  Mensagem · suporta <span className="font-mono text-ink-dim">{'{{candidate_name}}'}</span>
                </div>
                <textarea
                  rows={12}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  className="w-full rounded-xl border border-card-border bg-bg-soft px-3.5 py-2.5 text-ink text-[13px] font-mono focus:outline-none focus:border-accent/70 transition-colors resize-y mb-3"
                  spellCheck={false}
                />

                <label
                  className={classNames(
                    'flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 mb-4 cursor-pointer transition-colors',
                    saveDefault ? 'border-accent/50 bg-accent/[0.06]' : 'border-card-border bg-bg-soft',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={saveDefault}
                    onChange={(e) => setSaveDefault(e.target.checked)}
                    className="accent-accent w-4 h-4"
                  />
                  <div className="leading-tight">
                    <div className="text-[13px] text-ink">Salvar como padrão</div>
                    <div className="text-[11px] text-ink-muted">
                      As edições viram o template para os próximos {approved ? 'aprovados' : 'reprovados'}.
                    </div>
                  </div>
                </label>

                <div className="rounded-xl border border-card-border bg-bg/60 p-4 mb-4">
                  <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted mb-2">
                    Pré-visualização
                  </div>
                  <div className="text-sm text-ink mb-3 pb-3 border-b border-white/[0.06]">
                    {fill(subject) || <span className="text-ink-muted italic">sem assunto</span>}
                  </div>
                  <div className="text-[13px] text-ink-dim whitespace-pre-wrap leading-relaxed max-h-[200px] overflow-y-auto">
                    {fill(body) || <span className="text-ink-muted italic">sem conteúdo</span>}
                  </div>
                </div>

                {error && (
                  <div className="rounded-lg border border-err/30 bg-err/10 px-3 py-2 text-err text-xs mb-3 flex items-start gap-1.5">
                    <IconAlert size={12} className="shrink-0 mt-0.5" />
                    <div>
                      {error}
                      {decided && (
                        <div className="text-ink-dim mt-0.5">
                          A decisão já foi registrada — só falta reenviar o e-mail.
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={busy}
                    className="flex-1 text-sm px-4 py-2.5 rounded-xl border border-card-border bg-bg-soft text-ink-dim hover:text-ink transition-colors btn-press disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={submit}
                    disabled={busy}
                    className={classNames(
                      'flex-[1.6] inline-flex items-center justify-center gap-2 rounded-xl py-2.5 px-4 transition-colors btn-press text-white disabled:opacity-70',
                      approved ? 'bg-ok hover:bg-ok/90' : 'bg-err hover:bg-err/90',
                    )}
                  >
                    {busy ? <Spinner /> : <IconSend size={14} />}
                    <span className="text-sm font-medium">{primaryLabel}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function ModalShell({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string
  subtitle?: string
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <div className="fixed inset-0 z-[60] animate-fade-in" onClick={onClose}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="absolute inset-0 grid place-items-center p-6" onClick={(e) => e.stopPropagation()}>
        <div className="max-w-[420px] w-full rounded-2xl border border-card-border bg-card-raised shadow-card animate-fade-up">
          <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
            <div className="leading-tight">
              <div className="text-sm font-medium">{title}</div>
              {subtitle && <div className="text-[11px] text-ink-muted mt-0.5">{subtitle}</div>}
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 grid place-items-center rounded-lg hover:bg-white/[0.06] text-ink-dim hover:text-ink transition-colors"
            >
              <IconX size={16} />
            </button>
          </div>
          <div className="p-5">{children}</div>
        </div>
      </div>
    </div>
  )
}

function ModalFooter({
  onCancel,
  onPrimary,
  primaryLabel,
  busy,
}: {
  onCancel: () => void
  onPrimary: () => void
  primaryLabel: string
  busy: boolean
}) {
  return (
    <div className="flex items-center gap-2 mt-5">
      <button
        type="button"
        onClick={onCancel}
        disabled={busy}
        className="flex-1 text-sm px-4 py-2.5 rounded-xl border border-card-border bg-bg-soft text-ink-dim hover:text-ink transition-colors btn-press disabled:opacity-50"
      >
        Cancelar
      </button>
      <button
        type="button"
        onClick={onPrimary}
        disabled={busy}
        className="flex-[1.5] inline-flex items-center justify-center gap-2 rounded-xl bg-accent hover:bg-accent-soft text-white py-2.5 px-4 transition-colors btn-press disabled:opacity-70 shadow-glow"
      >
        {busy && <Spinner />}
        <span className="text-sm font-medium">{primaryLabel}</span>
      </button>
    </div>
  )
}

function SuccessPanel({
  title,
  description,
  onClose,
}: {
  title: string
  description: string
  onClose: () => void
}) {
  return (
    <div className="text-center py-2 animate-fade-up">
      <div className="w-12 h-12 mx-auto rounded-full bg-ok/15 border border-ok/30 grid place-items-center mb-3">
        <IconCheck size={22} className="text-ok" />
      </div>
      <div className="text-sm font-medium text-ink">{title}</div>
      <div className="text-[12px] text-ink-dim mt-1 mb-5">{description}</div>
      <button
        onClick={onClose}
        className="text-xs px-4 py-2 rounded-lg border border-card-border bg-bg-soft text-ink-dim hover:text-ink transition-colors"
      >
        Fechar
      </button>
    </div>
  )
}
