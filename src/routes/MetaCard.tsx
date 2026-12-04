import { IconSend, IconUser, IconWhatsapp } from '../components/icons'
import { Row } from '../components/ui'
import { formatBRDateTime } from '../lib/utils'
import type { Profile } from '../lib/types'

export function MetaCard({ profile, token }: { profile: Profile; token: string }) {
  const dlStr = profile.deadline ? formatBRDateTime(profile.deadline) : '—'
  return (
    <section className="rounded-2xl border border-card-border bg-card-raised/70 backdrop-blur-xl shadow-card p-6">
      <div className="text-[10px] tracking-[0.22em] uppercase text-ink-muted mb-4 flex items-center gap-2">
        <IconUser size={12} /> Sobre você
      </div>
      <div className="space-y-2.5 text-sm">
        <Row k="Candidato" v={profile.name} />
        <Row k="Idade" v={`${profile.age} anos`} />
        <Row
          k="E-mail"
          v={
            <span className="font-mono inline-flex items-center gap-1.5 truncate">
              <IconSend size={11} className="text-accent-glow" />
              {profile.email}
            </span>
          }
        />
        <Row
          k="WhatsApp"
          v={
            <span className="font-mono inline-flex items-center gap-1.5">
              <IconWhatsapp size={11} className="text-ok" />
              {profile.phone}
            </span>
          }
        />
        <Row k="Token" v={<span className="font-mono">{token}</span>} />
        <Row k="Prazo" v={<span className="font-mono">{dlStr}</span>} />
      </div>
    </section>
  )
}
