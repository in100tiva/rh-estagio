import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  IconActivity,
  IconBellOff,
  IconBellOn,
  IconGithub,
  IconKey,
  IconLayoutGrid,
  IconLock,
  IconLogOut,
  IconSearch,
} from '../components/icons'
import { Stat } from '../components/ui'
import { classNames } from '../lib/utils'
import { useAuth } from '../lib/auth'
import { listAuditLogAdmin, listCandidatesAdmin, listTokensAdmin } from '../lib/api'
import type { AdminCandidateRow, AdminTokenRow, AuditEntry } from '../lib/types'
import { clearBadge, isMuted, notifyArrival, setMuted } from '../lib/notifications'
import { CandidateRow } from './CandidateRow'
import { CandidateDrawer } from './CandidateDrawer'
import { TokenManager } from './TokenManager'
import { AuditTimeline } from './AuditTimeline'

type Tab = 'entries' | 'tokens' | 'activity'
type Filter = 'all' | 'submitted' | 'pending' | 'approved' | 'rejected'

type SsePayload = {
  operation?: string
  table?: string
}

export function AdminDashboard() {
  const { session, logout } = useAuth()
  const [tab, setTab] = useState<Tab>('entries')
  const [candidates, setCandidates] = useState<AdminCandidateRow[]>([])
  const [tokens, setTokens] = useState<AdminTokenRow[]>([])
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [selected, setSelected] = useState<AdminCandidateRow | null>(null)
  const [loadError, setLoadError] = useState('')
  const [muted, setMutedState] = useState(() => isMuted())

  const adminUsername = session?.kind === 'admin' ? session.githubUsername : null
  const [liveStatus, setLiveStatus] = useState<'connecting' | 'live' | 'offline'>('connecting')
  const [statsNow, setStatsNow] = useState(() => Date.now())
  const refreshTimer = useRef<number | null>(null)

  const refresh = useCallback(async () => {
    if (!adminUsername) return
    try {
      const [c, t, a] = await Promise.all([
        listCandidatesAdmin(),
        listTokensAdmin(),
        listAuditLogAdmin(100),
      ])
      setCandidates(c)
      setTokens(t)
      setAuditEntries(a)
      setStatsNow(Date.now())
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err))
    }
  }, [adminUsername])

  useEffect(() => {
    if (!adminUsername) return
    let alive = true
    Promise.all([
      listCandidatesAdmin(),
      listTokensAdmin(),
      listAuditLogAdmin(100),
    ])
      .then(([c, t, a]) => {
        if (!alive) return
        setCandidates(c)
        setTokens(t)
        setAuditEntries(a)
        setStatsNow(Date.now())
      })
      .catch((err) => {
        if (!alive) return
        setLoadError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      alive = false
    }
  }, [adminUsername])

  useEffect(() => {
    if (tab === 'entries') clearBadge()
  }, [tab])

  // Realtime: SSE em /api/admin/events. Debounce 400ms; disparo de notificacao por evento.
  useEffect(() => {
    if (!adminUsername) return

    const scheduleRefresh = () => {
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current)
      refreshTimer.current = window.setTimeout(() => {
        refreshTimer.current = null
        refresh()
      }, 400)
    }

    const es = new EventSource('/api/admin/events', { withCredentials: true })

    const handleEvent = (event: MessageEvent<string>) => {
      if (event.data === '</stream>') {
        es.close()
        setLiveStatus('offline')
        return
      }
      if (!event.data) return
      try {
        const parsed = JSON.parse(event.data) as SsePayload
        const op = parsed?.operation
        const table = parsed?.table
        if (op === 'INSERT' && table === 'submissions') notifyArrival({ kind: 'submission_new' })
        else if (op === 'INSERT' && table === 'candidates') notifyArrival({ kind: 'candidate_registered' })
        scheduleRefresh()
      } catch {
        /* ignora frames não-JSON */
      }
    }

    es.onopen = () => setLiveStatus('live')
    es.addEventListener('connected', () => setLiveStatus('live'))
    es.addEventListener('update', handleEvent)
    es.onmessage = handleEvent
    es.onerror = () => {
      setLiveStatus(es.readyState === EventSource.CONNECTING ? 'connecting' : 'offline')
    }

    return () => {
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current)
      es.close()
    }
  }, [adminUsername, refresh])

  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    setMutedState(next)
  }

  const filtered = useMemo(() => {
    return candidates
      .filter((c) => {
        if (filter === 'submitted' && !c.submission) return false
        if (filter === 'pending' && c.submission) return false
        if (filter === 'approved' && c.candidate.decision !== 'approved') return false
        if (filter === 'rejected' && c.candidate.decision !== 'rejected') return false
        if (!query.trim()) return true
        const q = query.trim().toLowerCase()
        return c.candidate.name.toLowerCase().includes(q) || c.token.toLowerCase().includes(q)
      })
      .sort((a, b) => {
        const at = a.submission ? new Date(a.submission.updated_at).getTime() : 0
        const bt = b.submission ? new Date(b.submission.updated_at).getTime() : 0
        return bt - at
      })
  }, [candidates, query, filter])

  const stats = useMemo(() => {
    const total = candidates.length
    const submitted = candidates.filter((c) => c.submission).length
    const pending = total - submitted
    const approved = candidates.filter((c) => c.candidate.decision === 'approved').length
    const rejected = candidates.filter((c) => c.candidate.decision === 'rejected').length
    const last24 = candidates.filter(
      (c) => c.submission && statsNow - new Date(c.submission.updated_at).getTime() < 24 * 3600 * 1000,
    ).length
    return {
      total, submitted, pending, approved, rejected, last24,
      rate: total ? Math.round((submitted / total) * 100) : 0,
    }
  }, [candidates, statsNow])

  return (
    <div className="min-h-screen relative">
      <div className="absolute inset-0 radial-glow-soft pointer-events-none" />

      <header className="relative border-b border-white/[0.06]">
        <div className="max-w-[1280px] mx-auto px-6 lg:px-8 py-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-accent/10 border border-accent/30 grid place-items-center">
              <IconLock size={15} className="text-accent-glow" />
            </div>
            <div className="leading-tight">
              <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted flex items-center gap-1.5">
                Admin <span className="w-1 h-1 rounded-full bg-ink-muted" /> Estágio 2026
              </div>
              <div className="text-sm font-medium">Painel de Entregas</div>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <LiveIndicator status={liveStatus} />
            <button
              onClick={toggleMute}
              title={muted ? 'Som desligado — clique para ativar' : 'Som ativado — clique para mutar'}
              className="hidden md:grid place-items-center w-9 h-9 rounded-lg border border-card-border bg-bg-soft text-ink-dim hover:text-ink hover:border-ink-muted transition-colors"
            >
              {muted ? <IconBellOff size={14} /> : <IconBellOn size={14} />}
            </button>
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full border border-accent/30 bg-accent/10">
              <IconGithub size={12} className="text-accent-glow" />
              <span className="text-[11px] text-accent-glow font-mono">@{adminUsername}</span>
            </div>
            <button
              onClick={logout}
              className="flex items-center gap-2 text-ink-dim hover:text-ink text-sm transition-colors px-3 py-1.5 rounded-lg hover:bg-white/[0.04]"
            >
              <IconLogOut size={15} />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative max-w-[1280px] mx-auto px-6 lg:px-8 py-10 animate-fade-up">
        {loadError && (
          <div className="rounded-xl border border-err/30 bg-err/10 text-err text-sm px-4 py-3 mb-6">{loadError}</div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
          <div>
            <div className="text-[11px] tracking-[0.22em] uppercase text-ink-muted mb-2">Visão geral</div>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">
              {tab === 'entries'
                ? 'Entregas dos candidatos'
                : tab === 'tokens'
                  ? 'Gerenciar tokens'
                  : 'Atividade'}
            </h1>
            <p className="text-ink-dim mt-1.5 max-w-2xl">
              {tab === 'entries'
                ? 'Acompanhe quem já enviou, abra os repositórios e exporte os dados quando o processo encerrar.'
                : tab === 'tokens'
                  ? 'Crie novos tokens de acesso, revogue convites e acompanhe o status de cada candidato.'
                  : 'Linha do tempo de todas as ações administrativas — auditoria append-only.'}
            </p>
          </div>
          <div className="text-xs text-ink-muted font-mono">
            {new Date().toLocaleString('pt-BR', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </div>
        </div>

        <div className="inline-flex items-center gap-1 rounded-xl border border-card-border bg-card-raised/70 backdrop-blur-xl p-1 mb-6">
          {([
            { k: 'entries', label: 'Entregas', icon: <IconLayoutGrid size={13} /> },
            { k: 'tokens', label: 'Tokens', icon: <IconKey size={13} /> },
            { k: 'activity', label: 'Atividade', icon: <IconActivity size={13} /> },
          ] as { k: Tab; label: string; icon: React.ReactNode }[]).map((t) => (
            <button
              key={t.k}
              onClick={() => setTab(t.k)}
              className={classNames(
                'text-xs px-3.5 py-2 rounded-lg transition-colors flex items-center gap-2',
                tab === t.k ? 'bg-accent text-white' : 'text-ink-dim hover:text-ink',
              )}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {tab === 'tokens' ? (
          adminUsername && <TokenManager tokens={tokens} onChange={refresh} />
        ) : tab === 'activity' ? (
          <AuditTimeline entries={auditEntries} />
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
              <Stat label="Candidatos" value={stats.total} hint="convites ativos" />
              <Stat label="Entregues" value={stats.submitted} hint={`${stats.rate}% do total`} tone="ok" />
              <Stat
                label="Pendentes"
                value={stats.pending}
                hint="ainda sem envio"
                tone={stats.pending > 0 ? 'warn' : 'mute'}
              />
              <Stat label="Últimas 24h" value={stats.last24} hint="novas entregas" />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
              <div className="flex-1 flex items-center gap-2.5 rounded-xl border border-card-border bg-card-raised/70 backdrop-blur-xl px-3.5 py-2.5">
                <IconSearch size={15} className="text-ink-muted" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar por nome ou token…"
                  className="flex-1 text-ink text-sm"
                />
                {query && (
                  <button onClick={() => setQuery('')} className="text-ink-muted hover:text-ink text-xs">
                    limpar
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-card-border bg-card-raised/70 backdrop-blur-xl p-1">
                {([
                  { k: 'all', label: 'Todos', n: stats.total },
                  { k: 'submitted', label: 'Entregues', n: stats.submitted },
                  { k: 'pending', label: 'Pendentes', n: stats.pending },
                  { k: 'approved', label: 'Aprovados', n: stats.approved },
                  { k: 'rejected', label: 'Reprovados', n: stats.rejected },
                ] as { k: Filter; label: string; n: number }[]).map((opt) => (
                  <button
                    key={opt.k}
                    onClick={() => setFilter(opt.k)}
                    className={classNames(
                      'text-xs px-3 py-1.5 rounded-lg transition-colors flex items-center gap-2',
                      filter === opt.k ? 'bg-accent text-white' : 'text-ink-dim hover:text-ink',
                    )}
                  >
                    <span>{opt.label}</span>
                    <span
                      className={classNames(
                        'text-[10px] font-mono px-1.5 py-0.5 rounded',
                        filter === opt.k ? 'bg-white/20' : 'bg-white/[0.06]',
                      )}
                    >
                      {opt.n}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <section className="rounded-2xl border border-card-border bg-card-raised/70 backdrop-blur-xl shadow-card overflow-hidden">
              <div className="grid grid-cols-[1.6fr_0.9fr_1fr_1.05fr_1.7fr_auto] gap-4 px-5 py-3 border-b border-white/[0.06] text-[10px] tracking-[0.2em] uppercase text-ink-muted">
                <div>Candidato</div>
                <div>WhatsApp</div>
                <div>Status</div>
                <div>Repositório</div>
                <div>Enviado em</div>
                <div></div>
              </div>

              {filtered.length === 0 ? (
                <div className="px-5 py-16 text-center text-ink-muted text-sm">
                  Nenhum candidato encontrado para os filtros atuais.
                </div>
              ) : (
                <ul className="divide-y divide-white/[0.04]">
                  {filtered.map((c) => (
                    <CandidateRow key={c.token} c={c} onOpen={() => setSelected(c)} />
                  ))}
                </ul>
              )}
            </section>

            <p className="mt-6 text-center text-ink-muted text-[11px]">
              Painel administrativo · {filtered.length} de {candidates.length} candidatos exibidos
            </p>
          </>
        )}
      </main>

      {selected && <CandidateDrawer c={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}

function LiveIndicator({ status }: { status: 'connecting' | 'live' | 'offline' }) {
  const cfg =
    status === 'live'
      ? { dot: 'bg-ok', text: 'text-ok', label: 'Ao vivo', glow: 'shadow-[0_0_8px_rgba(16,185,129,0.6)]', pulse: true }
      : status === 'connecting'
        ? { dot: 'bg-warn', text: 'text-warn', label: 'Conectando…', glow: '', pulse: false }
        : { dot: 'bg-ink-muted', text: 'text-ink-muted', label: 'Offline', glow: '', pulse: false }
  return (
    <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full border border-card-border bg-bg-soft">
      <span className={classNames('w-1.5 h-1.5 rounded-full', cfg.dot, cfg.glow, cfg.pulse && 'animate-pulse')} />
      <span className={classNames('text-[11px] font-mono', cfg.text)}>{cfg.label}</span>
    </div>
  )
}
