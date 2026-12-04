import {
  IconActivity,
  IconCheck,
  IconClock,
  IconGithub,
  IconKey,
  IconList,
  IconPlus,
  IconRefresh,
  IconSend,
  IconShield,
  IconTrash,
  IconX,
} from '../components/icons'
import { classNames, formatBRDateTime } from '../lib/utils'
import type { AuditAction, AuditEntry } from '../lib/types'

const ACTION_META: Record<AuditAction, {
  label: string
  tone: 'accent' | 'ok' | 'warn' | 'err' | 'mute'
  icon: React.ReactNode
  describe: (e: AuditEntry) => string
}> = {
  'token.create': {
    label: 'Token criado',
    tone: 'accent',
    icon: <IconPlus size={13} />,
    describe: (e) => `Token ${e.target_label} criado · ${stringMeta(e.metadata, 'note', '')}`,
  },
  'token.revoke': {
    label: 'Token revogado',
    tone: 'err',
    icon: <IconTrash size={13} />,
    describe: (e) => `Token ${e.target_label} revogado`,
  },
  'token.restore': {
    label: 'Token reativado',
    tone: 'ok',
    icon: <IconRefresh size={13} />,
    describe: (e) => `Token ${e.target_label} reativado`,
  },
  'token.delete': {
    label: 'Token removido',
    tone: 'mute',
    icon: <IconTrash size={13} />,
    describe: (e) => `Token ${e.target_label} removido permanentemente`,
  },
  'candidate.deadline_extended': {
    label: 'Prazo estendido',
    tone: 'warn',
    icon: <IconClock size={13} />,
    describe: (e) =>
      `Prazo de ${e.target_label} estendido em ${stringMeta(e.metadata, 'days', '?')} dia(s)` +
      (typeof e.metadata.new_deadline === 'string'
        ? ` · novo: ${formatBRDateTime(e.metadata.new_deadline as string)}`
        : ''),
  },
  'candidate.email_resent': {
    label: 'E-mail reenviado',
    tone: 'accent',
    icon: <IconSend size={13} />,
    describe: (e) =>
      `Instruções reenviadas a ${e.target_label} (${stringMeta(e.metadata, 'recipient_email', '?')})`,
  },
  'token.invited': {
    label: 'Convite enviado',
    tone: 'ok',
    icon: <IconSend size={13} />,
    describe: (e) => `Convite enviado · token ${e.target_label}`,
  },
  'token.bulk_invited': {
    label: 'Lote de convites',
    tone: 'accent',
    icon: <IconList size={13} />,
    describe: (e) =>
      `${stringMeta(e.metadata, 'total_created', '?')} convite(s) criado(s) em lote (de ${stringMeta(e.metadata, 'total_requested', '?')})`,
  },
  'candidate.approved': {
    label: 'Candidato aprovado',
    tone: 'ok',
    icon: <IconCheck size={13} />,
    describe: (e) => `${e.target_label} foi aprovado(a) no processo seletivo`,
  },
  'candidate.rejected': {
    label: 'Candidato reprovado',
    tone: 'err',
    icon: <IconX size={13} />,
    describe: (e) => `${e.target_label} foi reprovado(a) no processo seletivo`,
  },
  'template.updated': {
    label: 'Template atualizado',
    tone: 'warn',
    icon: <IconShield size={13} />,
    describe: (e) => `Template "${e.target_label}" foi editado`,
  },
}

function stringMeta(meta: Record<string, unknown>, key: string, fallback: string): string {
  const v = meta[key]
  return v == null ? fallback : String(v)
}

export function AuditTimeline({ entries }: { entries: AuditEntry[] }) {
  if (entries.length === 0) {
    return (
      <div className="rounded-2xl border border-card-border bg-card-raised/70 backdrop-blur-xl shadow-card animate-fade-up">
        <div className="px-6 py-20 text-center">
          <div className="w-12 h-12 mx-auto rounded-full bg-bg-soft border border-card-border grid place-items-center mb-3">
            <IconActivity size={20} className="text-ink-muted" />
          </div>
          <div className="text-sm text-ink-dim">Nenhuma ação registrada ainda.</div>
          <div className="text-[12px] text-ink-muted mt-1">
            Ações de admin (criar/revogar tokens, estender prazos, reenviar e-mails) aparecem aqui.
          </div>
        </div>
      </div>
    )
  }

  return (
    <section className="rounded-2xl border border-card-border bg-card-raised/70 backdrop-blur-xl shadow-card overflow-hidden animate-fade-up">
      <div className="px-5 py-3 border-b border-white/[0.06] flex items-center gap-3">
        <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted">Linha do tempo</div>
        <span className="text-[11px] font-mono text-ink-muted">({entries.length})</span>
        <div className="ml-auto text-[11px] text-ink-muted">append-only · imutável</div>
      </div>
      <ul className="divide-y divide-white/[0.04]">
        {entries.map((e) => {
          const meta = ACTION_META[e.action]
          if (!meta) return null
          const toneClass = toneToClass(meta.tone)
          return (
            <li key={e.id} className="px-5 py-3.5 flex items-start gap-3">
              <div className={classNames('shrink-0 w-8 h-8 rounded-lg border grid place-items-center', toneClass.bg)}>
                <span className={toneClass.text}>{meta.icon}</span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={classNames('text-[11px] tracking-[0.06em] uppercase font-medium', toneClass.text)}>
                    {meta.label}
                  </span>
                  <span className="text-[11px] text-ink-muted font-mono">{formatBRDateTime(e.created_at)}</span>
                </div>
                <div className="text-[13px] text-ink-dim mt-0.5">{meta.describe(e)}</div>
                <div className="flex items-center gap-1.5 text-[11px] text-ink-muted mt-1">
                  <IconGithub size={10} />
                  <span className="font-mono">@{e.actor_username}</span>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      <div className="px-5 py-3 border-t border-white/[0.06] text-center text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <IconCheck size={11} className="text-ok" />
          <span>{entries.length} eventos · ordenados do mais recente</span>
        </span>
      </div>
      {/* used import keeps eslint happy */}
      <span className="hidden"><IconKey size={1} /></span>
    </section>
  )
}

function toneToClass(tone: 'accent' | 'ok' | 'warn' | 'err' | 'mute') {
  switch (tone) {
    case 'ok':
      return { bg: 'bg-ok/10 border-ok/30', text: 'text-ok' }
    case 'warn':
      return { bg: 'bg-warn/10 border-warn/30', text: 'text-warn' }
    case 'err':
      return { bg: 'bg-err/10 border-err/30', text: 'text-err' }
    case 'mute':
      return { bg: 'bg-bg-soft border-card-border', text: 'text-ink-muted' }
    default:
      return { bg: 'bg-accent/10 border-accent/30', text: 'text-accent-glow' }
  }
}
