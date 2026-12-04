import { IconClock } from '../components/icons'
import { classNames } from '../lib/utils'

const FALLBACK_TOTAL_MS = 7 * 24 * 3600 * 1000

export function Countdown({
  remaining,
  urgent,
  expired,
  loading = false,
  totalMs,
  deadlineMs,
}: {
  remaining: number
  urgent: boolean
  expired: boolean
  loading?: boolean
  /** Janela total de prazo em ms, usada APENAS para a barra de progresso.
   *  Default = 7 dias quando indefinido (caso o registered_at do candidato falte). */
  totalMs?: number
  /** Timestamp absoluto do deadline. Quando presente, exibimos como subtitulo do card. */
  deadlineMs?: number | null
}) {
  const deadlineLabel = deadlineMs
    ? new Date(deadlineMs).toLocaleString('pt-BR', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null
  const days = Math.floor(remaining / (24 * 3600 * 1000))
  const hours = Math.floor((remaining / 3600000) % 24)
  const minutes = Math.floor((remaining / 60000) % 60)
  const seconds = Math.floor((remaining / 1000) % 60)
  const effectiveTotal = Math.max(1, totalMs ?? FALLBACK_TOTAL_MS)
  const consumed = Math.min(1, Math.max(0, 1 - remaining / effectiveTotal))

  const tone = loading
    ? {
        ring: 'border-card-border',
        label: 'Carregando prazo…',
        dot: 'bg-ink-muted',
        accent: 'text-ink-muted',
      }
    : expired
      ? { ring: 'border-err/40', label: 'Prazo encerrado', dot: 'bg-err', accent: 'text-err' }
      : urgent
        ? { ring: 'border-err/50', label: 'Atenção: menos de 24h', dot: 'bg-err', accent: 'text-err' }
        : {
            ring: 'border-card-border',
            label: 'Tempo restante para entrega',
            dot: 'bg-accent',
            accent: 'text-accent-glow',
          }

  return (
    <section
      className={classNames(
        'relative rounded-2xl border bg-card-raised/70 backdrop-blur-xl shadow-card overflow-hidden',
        tone.ring,
      )}
    >
      <div
        className={classNames(
          'absolute -inset-px rounded-2xl pointer-events-none',
          loading
            ? 'bg-gradient-to-r from-white/0 via-white/[0.04] to-white/0'
            : urgent || expired
              ? 'bg-gradient-to-r from-err/0 via-err/15 to-err/0'
              : 'bg-gradient-to-r from-accent/0 via-accent/10 to-accent/0',
        )}
      />
      <div className="relative p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-3 mb-5">
          <div
            className={classNames(
              'w-9 h-9 rounded-xl border grid place-items-center',
              loading
                ? 'border-card-border bg-bg-soft'
                : urgent || expired
                  ? 'border-err/40 bg-err/10'
                  : 'border-accent/30 bg-accent/10',
            )}
          >
            <IconClock size={16} className={tone.accent} />
          </div>
          <div className="leading-tight">
            <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted">Cronômetro</div>
            <div
              className={classNames(
                'text-sm font-medium',
                loading ? 'text-ink-muted' : urgent || expired ? 'text-err' : 'text-ink',
              )}
            >
              {tone.label}
            </div>
            {deadlineLabel && !loading && (
              <div className="text-[11px] text-ink-muted mt-0.5">
                Até <span className={classNames('font-medium', urgent || expired ? 'text-err' : 'text-ink-dim')}>{deadlineLabel}</span>
              </div>
            )}
          </div>
          <div className="ml-auto flex items-center gap-2 text-xs">
            <span
              className={classNames(
                'w-1.5 h-1.5 rounded-full',
                tone.dot,
                (urgent || loading) && 'animate-pulse-alert',
              )}
            />
            <span
              className={classNames(
                'font-mono',
                loading ? 'text-ink-muted' : urgent || expired ? 'text-err' : 'text-ink-dim',
              )}
            >
              {loading ? 'SINCRONIZANDO' : expired ? 'EXPIRADO' : urgent ? 'URGENTE' : 'EM ANDAMENTO'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2 sm:gap-4">
          <TimeSeg value={days} label="dias" big urgent={urgent || expired} loading={loading} />
          <TimeSeg value={hours} label="horas" big urgent={urgent || expired} loading={loading} />
          <TimeSeg value={minutes} label="minutos" urgent={urgent || expired} loading={loading} />
          <TimeSeg value={seconds} label="segundos" urgent={urgent || expired} ticking loading={loading} />
        </div>

        <div className="mt-6">
          <div className="flex items-center justify-between text-[11px] text-ink-muted mb-1.5">
            <span>Progresso do prazo</span>
            <span className="font-mono">{loading ? '—' : `${Math.round(consumed * 100)}%`}</span>
          </div>
          <div className="relative h-1.5 rounded-full bg-card-border overflow-hidden">
            {loading ? (
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent animate-pulse-alert" />
            ) : (
              <>
                <div
                  className={classNames(
                    'absolute inset-y-0 left-0 transition-[width] duration-500',
                    urgent || expired ? 'bg-err' : 'bg-accent',
                  )}
                  style={{ width: `${consumed * 100}%` }}
                />
                {!expired && (
                  <div
                    className="absolute inset-y-0 w-12 bg-gradient-to-r from-transparent via-white/15 to-transparent"
                    style={{ left: `${consumed * 100}%`, transform: 'translateX(-50%)' }}
                  />
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

function TimeSeg({
  value,
  label,
  big = false,
  urgent,
  ticking = false,
  loading = false,
}: {
  value: number
  label: string
  big?: boolean
  urgent: boolean
  ticking?: boolean
  loading?: boolean
}) {
  const padded = String(Math.max(0, value)).padStart(2, '0')
  return (
    <div
      className={classNames(
        'relative rounded-xl border px-3 py-4 sm:py-5 text-center overflow-hidden',
        loading ? 'border-card-border bg-bg-soft' : urgent ? 'border-err/30 bg-err/5' : 'border-card-border bg-bg-soft',
      )}
    >
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
      <div
        key={ticking && !loading ? value : undefined}
        className={classNames(
          'font-mono tracking-tighter font-semibold',
          big ? 'text-4xl sm:text-5xl' : 'text-3xl sm:text-4xl',
          loading ? 'text-ink-muted/60 animate-pulse-alert' : urgent ? 'text-err' : 'text-ink',
          ticking && !loading && 'animate-tick',
        )}
      >
        {loading ? '--' : padded}
      </div>
      <div
        className={classNames(
          'text-[10px] tracking-[0.22em] uppercase mt-1.5',
          urgent ? 'text-err/70' : 'text-ink-muted',
        )}
      >
        {label}
      </div>
    </div>
  )
}
