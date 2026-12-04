import { useEffect, useRef, useState } from 'react'
import { IconLock, IconArrowRight, IconAlert, IconGithub, IconX } from '../components/icons'
import { Spinner } from '../components/ui'
import { signInWithGithub, validateToken } from '../lib/api'
import { friendlyRpcError } from '../lib/utils'
import { useAuth } from '../lib/auth'
import { classNames } from '../lib/utils'

export function LoginScreen() {
  const { loginCandidate } = useAuth()
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [shake, setShake] = useState(false)
  const [loading, setLoading] = useState(false)
  const [showAdminModal, setShowAdminModal] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const triggerShake = () => {
    setShake(true)
    setTimeout(() => setShake(false), 420)
  }

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault()
    const t = value.trim().toUpperCase()
    if (!t) {
      setError('Digite um token para continuar.')
      triggerShake()
      return
    }
    setLoading(true)
    setError('')
    try {
      const result = await validateToken(t)
      loginCandidate(t, result.has_profile)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(friendlyRpcError(msg))
      triggerShake()
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen relative grid-bg">
      <div className="absolute inset-0 radial-glow pointer-events-none" />

      <div className="absolute top-6 left-6 flex items-center gap-2.5 text-ink-dim text-xs tracking-[0.18em] uppercase animate-fade-in">
        <span className="w-2 h-2 rounded-full bg-accent shadow-[0_0_12px_2px_rgba(124,58,237,0.7)]" />
        Estágio 2026 · Plataforma do Candidato
      </div>
      <div className="absolute top-6 right-6 text-ink-muted text-xs font-mono animate-fade-in">v1.0 · pt-BR</div>

      <div className="min-h-screen flex items-center justify-center px-6 py-16 relative">
        <div className="w-full max-w-[440px] animate-fade-up">
          <div className="flex flex-col items-center text-center mb-10">
            <div className="relative w-14 h-14 rounded-2xl bg-card-raised border border-card-border grid place-items-center mb-5 shadow-card">
              <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-accent/30 via-transparent to-transparent" />
              <IconLock size={22} className="text-accent-glow relative" />
            </div>
            <div className="text-[11px] tracking-[0.22em] uppercase text-ink-muted mb-2">Processo Seletivo</div>
            <h1 className="text-3xl font-semibold tracking-tight text-ink">Estágio · 2026</h1>
            <p className="text-ink-dim text-sm mt-2 max-w-[320px]">Acesse a plataforma com o token enviado ao seu e-mail.</p>
          </div>

          <form
            onSubmit={submit}
            className={classNames(
              'relative rounded-2xl bg-card-raised/70 backdrop-blur-xl border border-card-border p-6 shadow-card',
              shake && 'animate-shake',
            )}
          >
            <label className="block text-[11px] tracking-[0.18em] uppercase text-ink-muted mb-2">Token de acesso</label>
            <div
              className={classNames(
                'flex items-center gap-3 rounded-xl border bg-bg-soft px-4 py-3.5 transition-colors focus-within:border-accent/70',
                error ? 'border-err/60' : 'border-card-border',
              )}
            >
              <IconLock size={16} className={error ? 'text-err' : 'text-ink-muted'} />
              <input
                ref={inputRef}
                type="text"
                value={value}
                onChange={(e) => {
                  setValue(e.target.value)
                  if (error) setError('')
                }}
                placeholder="CANDIDATO-XXX"
                className="flex-1 text-ink font-mono tracking-wider text-[15px] placeholder:font-mono"
                spellCheck={false}
                autoComplete="off"
              />
              {value && !error && <span className="text-ink-muted text-xs font-mono">{value.length}</span>}
            </div>

            <div className="min-h-[20px] mt-2.5">
              {error ? (
                <div className="flex items-center gap-1.5 text-err text-xs animate-fade-in">
                  <IconAlert size={13} />
                  <span>{error}</span>
                </div>
              ) : (
                <div className="text-ink-muted text-xs">Insira o token fornecido por e-mail.</div>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-5 w-full group relative rounded-xl bg-accent hover:bg-accent-soft disabled:opacity-70 disabled:cursor-not-allowed transition-colors text-white font-medium py-3.5 px-4 flex items-center justify-center gap-2 btn-press shadow-glow"
            >
              {loading ? (
                <>
                  <Spinner />
                  <span>Verificando…</span>
                </>
              ) : (
                <>
                  <span>Acessar Plataforma</span>
                  <IconArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
                </>
              )}
            </button>
          </form>

          <div className="mt-6 text-center text-ink-muted text-[11px]">
            Problemas com o acesso? Escreva para <span className="text-ink-dim">rh@in100tiva.com</span>
          </div>

          {/* Acesso admin — link discreto, fora do card, em rodape */}
          <div className="mt-10 text-center">
            <button
              type="button"
              onClick={() => setShowAdminModal(true)}
              className="text-ink-muted hover:text-ink-dim text-[11px] tracking-[0.04em] underline underline-offset-4 decoration-dotted decoration-ink-muted/40 transition-colors"
            >
              Área interna do recrutamento
            </button>
          </div>
        </div>
      </div>

      {showAdminModal && <AdminLoginModal onClose={() => setShowAdminModal(false)} />}
    </div>
  )
}

function AdminLoginModal({ onClose }: { onClose: () => void }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const start = async () => {
    setLoading(true)
    setError('')
    try {
      await signInWithGithub()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 animate-fade-in" onClick={onClose}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div className="absolute inset-0 grid place-items-center p-6" onClick={(e) => e.stopPropagation()}>
        <div className="max-w-[440px] w-full rounded-2xl border border-card-border bg-card-raised shadow-card animate-fade-up">
          <div className="px-6 py-5 border-b border-white/[0.06] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-accent/10 border border-accent/30 grid place-items-center">
                <IconLock size={15} className="text-accent-glow" />
              </div>
              <div className="leading-tight">
                <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted">Área interna</div>
                <div className="text-sm font-medium">Acesso restrito · Recrutamento</div>
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 grid place-items-center rounded-lg hover:bg-white/[0.06] text-ink-dim hover:text-ink transition-colors"
              aria-label="Fechar"
            >
              <IconX size={16} />
            </button>
          </div>

          <div className="p-6 space-y-4">
            <div className="rounded-xl border border-warn/30 bg-warn/[0.06] p-3.5 flex items-start gap-2.5">
              <IconAlert size={15} className="text-warn mt-0.5 shrink-0" />
              <div className="text-[12px] text-ink-dim leading-relaxed">
                <strong className="text-warn font-medium">Você é candidato?</strong> Esta área não é para você — volte e
                use o <span className="text-ink-dim">token recebido por e-mail</span>.
              </div>
            </div>

            <div className="text-sm text-ink-dim leading-relaxed">
              Login disponível apenas para contas <strong className="text-ink">GitHub previamente autorizadas</strong>
              {' '}pelo dono da plataforma. Tentativas de outros usuários são automaticamente bloqueadas.
            </div>

            {error && (
              <div className="rounded-lg border border-err/30 bg-err/10 px-3 py-2 text-err text-xs flex items-center gap-1.5">
                <IconAlert size={12} /> {error}
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 text-sm px-4 py-2.5 rounded-xl border border-card-border bg-bg-soft text-ink-dim hover:text-ink transition-colors btn-press"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={start}
                disabled={loading}
                className="flex-[1.5] inline-flex items-center justify-center gap-2 rounded-xl bg-card border border-card-border hover:border-ink-muted text-ink py-2.5 px-4 transition-colors btn-press disabled:opacity-70"
              >
                {loading ? (
                  <>
                    <Spinner />
                    <span className="text-sm">Redirecionando…</span>
                  </>
                ) : (
                  <>
                    <IconGithub size={15} />
                    <span className="text-sm font-medium">Entrar com GitHub</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
