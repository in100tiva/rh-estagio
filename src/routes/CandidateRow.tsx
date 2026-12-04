import { IconArrowRight, IconGitBranch, IconWhatsapp } from '../components/icons'
import type { AdminCandidateRow } from '../lib/types'

export function CandidateRow({ c, onOpen }: { c: AdminCandidateRow; onOpen: () => void }) {
  const submitted = !!c.submission
  const date = c.submission ? new Date(c.submission.updated_at) : null
  const dateStr = date
    ? date.toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '—'
  const url = c.submission?.url ?? ''
  const initials = c.candidate.name
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase()
  return (
    <li>
      <button
        onClick={onOpen}
        className="w-full grid grid-cols-[1.6fr_0.9fr_1fr_1.05fr_1.7fr_auto] gap-4 px-5 py-3.5 items-center text-left hover:bg-white/[0.025] transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-bg-soft border border-card-border grid place-items-center text-[11px] font-medium text-ink-dim shrink-0">
            {initials}
          </div>
          <div className="min-w-0">
            <div className="text-sm text-ink truncate">{c.candidate.name}</div>
            <div className="text-[11px] text-ink-muted font-mono">{c.token}</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 min-w-0">
          <IconWhatsapp size={12} className="text-ok/80 shrink-0" />
          <span className="text-[12px] font-mono text-ink-dim truncate">{c.candidate.phone || '—'}</span>
        </div>
        <div>
          {c.candidate.decision === 'approved' ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-md bg-ok/10 border border-ok/30 text-ok">
              <span className="w-1.5 h-1.5 rounded-full bg-ok" /> Aprovado
            </span>
          ) : c.candidate.decision === 'rejected' ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-md bg-err/10 border border-err/30 text-err">
              <span className="w-1.5 h-1.5 rounded-full bg-err" /> Reprovado
            </span>
          ) : submitted ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-md bg-ok/10 border border-ok/30 text-ok">
              <span className="w-1.5 h-1.5 rounded-full bg-ok" /> Entregue
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-md bg-warn/10 border border-warn/30 text-warn">
              <span className="w-1.5 h-1.5 rounded-full bg-warn" /> Pendente
            </span>
          )}
        </div>
        <div className="min-w-0">
          {submitted ? (
            <div className="flex items-center gap-1.5 min-w-0">
              <IconGitBranch size={12} className="text-ink-muted shrink-0" />
              <span className="text-[12px] font-mono text-ink-dim truncate">{url.replace(/^https?:\/\//, '')}</span>
            </div>
          ) : (
            <span className="text-[12px] text-ink-muted italic">sem envio</span>
          )}
        </div>
        <div className="text-[12px] font-mono text-ink-muted truncate">{dateStr}</div>
        <div className="text-ink-muted">
          <IconArrowRight size={14} />
        </div>
      </button>
    </li>
  )
}
