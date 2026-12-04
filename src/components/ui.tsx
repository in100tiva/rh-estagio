import type { ReactNode } from 'react'
import { IconAlert } from './icons'
import { classNames } from '../lib/utils'

export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string
  error?: string
  hint?: string
  children: ReactNode
}) {
  return (
    <label className="block">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[11px] tracking-[0.18em] uppercase text-ink-muted">{label}</span>
        {error && (
          <span className="text-err text-[11px] animate-fade-in flex items-center gap-1">
            <IconAlert size={11} /> {error}
          </span>
        )}
      </div>
      <div
        className={classNames(
          'rounded-xl border bg-bg-soft px-4 py-3 transition-colors focus-within:border-accent/70',
          error ? 'border-err/60' : 'border-card-border',
        )}
      >
        {children}
      </div>
      {hint && !error && <div className="text-ink-muted text-[11px] mt-1.5">{hint}</div>}
    </label>
  )
}

export function Stepper({
  current,
  total,
  labels,
}: {
  current: number
  total: number
  labels: string[]
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="text-[11px] tracking-[0.22em] uppercase text-ink-muted">
        Etapa <span className="text-ink">{String(current).padStart(2, '0')}</span> de {String(total).padStart(2, '0')}
      </div>
      <div className="flex-1 flex items-center gap-1.5">
        {Array.from({ length: total }).map((_, i) => (
          <div
            key={i}
            className={classNames(
              'h-[3px] flex-1 rounded-full transition-colors',
              i < current ? 'bg-accent' : 'bg-card-border',
            )}
          />
        ))}
      </div>
      <div className="flex items-center gap-1.5 text-[11px] text-ink-dim">
        {labels.map((l, i) => (
          <span key={l} className={i === current - 1 ? 'text-ink' : 'text-ink-muted'}>
            {l}
            {i < labels.length - 1 ? ' ›' : ''}
          </span>
        ))}
      </div>
    </div>
  )
}

export function Block({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <span className="w-6 h-6 rounded-md bg-bg-soft border border-card-border grid place-items-center text-ink-dim">
          {icon}
        </span>
        <h3 className="text-[11px] tracking-[0.22em] uppercase text-ink-muted">{title}</h3>
        <span className="flex-1 h-px bg-white/[0.06]" />
      </div>
      <div className="text-[14px] leading-relaxed text-ink-dim space-y-3 [&_strong]:font-medium">{children}</div>
    </div>
  )
}

export function Stat({
  label,
  value,
  hint,
  tone = 'default',
}: {
  label: string
  value: number | string
  hint: string
  tone?: 'default' | 'ok' | 'warn' | 'mute'
}) {
  const accent =
    tone === 'ok' ? 'text-ok' : tone === 'warn' ? 'text-warn' : tone === 'mute' ? 'text-ink-dim' : 'text-ink'
  return (
    <div className="rounded-2xl border border-card-border bg-card-raised/70 backdrop-blur-xl p-4 shadow-card">
      <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted mb-1.5">{label}</div>
      <div className={classNames('text-3xl font-semibold tracking-tight', accent)}>{value}</div>
      <div className="text-[11px] text-ink-muted mt-1">{hint}</div>
    </div>
  )
}

export function Mini({ label, value, mono = false }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="rounded-lg border border-card-border bg-bg-soft px-3 py-2.5">
      <div className="text-[10px] tracking-[0.18em] uppercase text-ink-muted">{label}</div>
      <div className={classNames('text-[13px] text-ink mt-0.5', mono && 'font-mono')}>{value}</div>
    </div>
  )
}

export function Row({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5 border-b border-white/[0.04] last:border-b-0">
      <span className="text-ink-muted text-xs uppercase tracking-[0.14em]">{k}</span>
      <span className="text-ink-dim text-right truncate">{v}</span>
    </div>
  )
}

export function Spinner({ size = 16 }: { size?: number }) {
  return (
    <span
      className="rounded-full border-2 border-white/40 border-t-white animate-spin"
      style={{ width: size, height: size }}
    />
  )
}
