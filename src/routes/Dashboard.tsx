import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { IconLock, IconLogOut, IconSparkle } from '../components/icons'
import { greeting, parseTimestamp } from '../lib/utils'
import { useAuth } from '../lib/auth'
import { getCandidateDashboard } from '../lib/api'
import { isChallengeReleased } from '../lib/challenge'
import type { CandidateDashboard, Submission } from '../lib/types'
import { Countdown } from './Countdown'
import { ChallengeCard } from './ChallengeCard'
import { SubmissionCard } from './SubmissionCard'
import { MetaCard } from './MetaCard'

export function Dashboard() {
  const { session, logout } = useAuth()
  const [data, setData] = useState<CandidateDashboard | null>(null)
  const [loadError, setLoadError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const aliveRef = useRef(true)

  const token = session?.kind === 'candidate' ? session.token : null

  const reload = useCallback(async () => {
    if (!token) return
    try {
      const d = await getCandidateDashboard(token)
      if (aliveRef.current) {
        setData(d)
        setLoadError('')
      }
    } catch (err) {
      if (aliveRef.current) setLoadError(err instanceof Error ? err.message : String(err))
    }
  }, [token])

  useEffect(() => {
    if (!token) return
    aliveRef.current = true
    getCandidateDashboard(token)
      .then((d) => {
        if (aliveRef.current) {
          setData(d)
          setLoadError('')
        }
      })
      .catch((err) => {
        if (aliveRef.current) setLoadError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      aliveRef.current = false
    }
  }, [token])

  // Refetch when the tab regains focus so a deadline extended by admin
  // shows up without the candidate having to manually reload.
  useEffect(() => {
    if (!token) return
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload()
    }
    window.addEventListener('focus', reload)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('focus', reload)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [reload, token])

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const loading = data === null && !loadError
  const parsedDeadline = data?.profile?.deadline ? parseTimestamp(data.profile.deadline) : NaN
  const deadlineMs = Number.isFinite(parsedDeadline) ? parsedDeadline : null
  const parsedRegistered = data?.profile?.registered_at ? parseTimestamp(data.profile.registered_at) : NaN
  const registeredMs = Number.isFinite(parsedRegistered) ? parsedRegistered : null
  // Total da janela = entre o cadastro do candidato e o deadline global.
  // Usado APENAS para a barra de progresso visual.
  const totalMs = deadlineMs != null && registeredMs != null
    ? Math.max(deadlineMs - registeredMs, 60_000)
    : undefined

  const remaining = useMemo(() => {
    if (deadlineMs == null) return 0
    let ms = deadlineMs - now
    if (ms < 0) ms = 0
    return ms
  }, [deadlineMs, now])

  // When the timer reaches zero while the page is open, refetch once to
  // catch a deadline that was just extended by an admin.
  const justHitZeroRef = useRef(false)
  useEffect(() => {
    if (loading || deadlineMs == null) return
    if (remaining === 0 && !justHitZeroRef.current) {
      justHitZeroRef.current = true
      reload()
    } else if (remaining > 0) {
      justHitZeroRef.current = false
    }
  }, [remaining, deadlineMs, loading, reload])

  const urgent = remaining <= 24 * 3600 * 1000 && remaining > 0
  const expired = !loading && deadlineMs != null && remaining === 0
  const released = isChallengeReleased(now)

  const firstName = data?.profile?.name.split(/\s+/)[0] ?? 'Candidato'

  return (
    <div className="min-h-screen relative">
      <div className="absolute inset-0 radial-glow-soft pointer-events-none" />

      <header className="relative border-b border-white/[0.06]">
        <div className="max-w-[1180px] mx-auto px-6 lg:px-8 py-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-card-raised border border-card-border grid place-items-center">
              <IconLock size={15} className="text-accent-glow" />
            </div>
            <div className="leading-tight">
              <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted">Estágio 2026</div>
              <div className="text-sm font-medium">Plataforma do Candidato</div>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full border border-card-border bg-bg-soft">
              <span className="w-1.5 h-1.5 rounded-full bg-ok shadow-[0_0_8px_rgba(16,185,129,0.6)]" />
              <span className="text-[11px] text-ink-dim font-mono">{token}</span>
            </div>
            <button
              onClick={logout}
              className="flex items-center gap-2 text-ink-dim hover:text-ink text-sm transition-colors px-3 py-1.5 rounded-lg hover:bg-white/[0.04]"
              title="Sair da plataforma"
            >
              <IconLogOut size={15} />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative max-w-[1180px] mx-auto px-6 lg:px-8 py-10 animate-fade-up">
        {loadError && (
          <div className="rounded-xl border border-err/30 bg-err/10 text-err text-sm px-4 py-3 mb-6">{loadError}</div>
        )}

        <div className="mb-8">
          <div className="text-[11px] tracking-[0.22em] uppercase text-ink-muted mb-2 flex items-center gap-2">
            <IconSparkle size={12} className="text-accent-glow" />
            <span>Bem-vindo · {greeting()}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">
            Olá, <span className="text-ink">{firstName}</span>.
          </h1>
          <p className="text-ink-dim mt-1.5 max-w-xl">
            Esse é o painel do seu desafio técnico. Acompanhe o prazo, leia as instruções e envie sua entrega quando
            estiver pronta.
          </p>
        </div>

        <Countdown
          remaining={remaining}
          urgent={urgent}
          expired={!!expired}
          loading={loading}
          totalMs={totalMs}
          deadlineMs={deadlineMs}
        />

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 mt-6">
          <div className="lg:col-span-3">
            <ChallengeCard released={released} />
          </div>
          <div className="lg:col-span-2 flex flex-col gap-6">
            {token && data?.profile && (
              <SubmissionCard
                token={token}
                expired={!!expired}
                released={released}
                submission={data.submission}
                candidateName={data.profile.name}
                onSubmitted={(s: Submission) =>
                  setData((prev) => (prev ? { ...prev, submission: s } : prev))
                }
              />
            )}
            {data?.profile && token && <MetaCard profile={data.profile} token={token} />}
          </div>
        </div>

        <footer className="mt-12 pt-6 border-t border-white/[0.06] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-ink-muted text-xs">
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-accent" />
            <span>Plataforma do Candidato · Estágio 2026 · Sessão privada</span>
          </div>
          <div className="font-mono">© 2026 · Recrutamento &amp; Talentos</div>
        </footer>
      </main>
    </div>
  )
}
