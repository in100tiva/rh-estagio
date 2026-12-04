import { Block } from '../components/ui'
import {
  IconBolt,
  IconCircleDot,
  IconClock,
  IconCpu,
  IconExternal,
  IconGitBranch,
  IconList,
  IconTarget,
} from '../components/icons'
import {
  CHALLENGE_RELEASE_AT,
  CHALLENGE_RELEASE_LABEL_DATE,
  CHALLENGE_RELEASE_LABEL_TIME,
} from '../lib/challenge'

const TECH: [string, string][] = [
  ['Node.js (Express/Fastify)', 'Backend'],
  ['Python (Flask/FastAPI)', 'Backend'],
  ['PHP (Laravel), Go, etc.', 'Backend'],
  ['HTML/CSS/JS, React, Vue', 'Frontend'],
  ['Supabase / Firebase / SQLite', 'Banco'],
  ['Postgres / MongoDB / JSON', 'Banco'],
]

const BACKEND_REQUIREMENTS = [
  'Endpoint POST para criar uma tarefa (título, descrição opcional, status).',
  'Endpoint GET para listar todas as tarefas.',
  'Endpoint GET para buscar uma tarefa específica por ID.',
  'Endpoint PUT ou PATCH para atualizar uma tarefa.',
  'Endpoint DELETE para remover uma tarefa.',
  'Persistência real em algum banco.',
]

const FRONTEND_REQUIREMENTS = [
  'Tela que lista as tarefas vindas da API.',
  'Formulário para criar nova tarefa.',
  'Opção de marcar tarefa como concluída e desmarcar.',
  'Opção de editar e excluir tarefa.',
]

const EXTRAS = [
  'Validação de dados',
  'Testes automatizados',
  'Documentação dos endpoints',
  'Filtros de listagem',
  'Autenticação',
]

export function ChallengeCard({ released }: { released: boolean }) {
  if (!released) return <PendingCard />

  return (
    <section className="rounded-2xl border border-card-border bg-card-raised/70 backdrop-blur-xl shadow-card overflow-hidden">
      <div className="px-6 sm:px-7 pt-6 pb-5 border-b border-white/[0.06] flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-accent/10 border border-accent/30 grid place-items-center shrink-0">
          <IconBolt size={18} className="text-accent-glow" />
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold tracking-tight">Desafio Técnico</h2>
            <span className="text-[10px] tracking-[0.18em] uppercase px-2 py-0.5 rounded-md bg-accent/10 text-accent-glow border border-accent/30">
              Fullstack · estágio
            </span>
          </div>
          <p className="text-ink-dim text-sm mt-0.5">
            Construa uma aplicação completa, do zero ao funcionamento.
          </p>
        </div>
      </div>

      <div className="px-6 sm:px-7 py-6 space-y-7">
        <Block icon={<IconList size={14} />} title="O projeto">
          <p>
            Você deve construir uma <strong className="text-ink">mini-API de gerenciamento de tarefas (To-Do List)</strong>{' '}
            com uma interface simples para consumi-la.
          </p>
        </Block>

        <Block icon={<IconCpu size={14} />} title="Tecnologias">
          <p>
            <strong className="text-ink">Você escolhe.</strong> Qualquer linguagem, qualquer framework, qualquer banco.
          </p>
          <p className="text-ink-muted text-xs mt-1 mb-3">Sugestões caso esteja em dúvida:</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 not-prose">
            {TECH.map(([t, hint]) => (
              <div key={t} className="rounded-lg border border-card-border bg-bg-soft px-3 py-2.5">
                <div className="text-[13px] text-ink font-medium">{t}</div>
                <div className="text-[11px] text-ink-muted">{hint}</div>
              </div>
            ))}
          </div>
          <p className="text-ink-muted text-xs mt-3">
            Deploy: Vercel, Netlify, Railway, Render, Fly.io — ou o que você dominar.
          </p>
        </Block>

        <Block icon={<IconCircleDot size={14} />} title="Requisitos obrigatórios">
          <div className="not-prose space-y-5">
            <div>
              <div className="text-[11px] tracking-[0.18em] uppercase text-ink-muted mb-2">Backend (API REST)</div>
              <ul className="space-y-2 list-none pl-0">
                {BACKEND_REQUIREMENTS.map((r, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
                    <span className="text-ink-dim text-sm">{r}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="text-[11px] tracking-[0.18em] uppercase text-ink-muted mb-2">Frontend</div>
              <ul className="space-y-2 list-none pl-0">
                {FRONTEND_REQUIREMENTS.map((r, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
                    <span className="text-ink-dim text-sm">{r}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Block>

        <Block icon={<IconTarget size={14} />} title="Diferenciais (não obrigatórios)">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 not-prose">
            {EXTRAS.map((e) => (
              <div
                key={e}
                className="rounded-lg border border-card-border bg-bg-soft px-3 py-2 text-[13px] text-ink-dim"
              >
                {e}
              </div>
            ))}
          </div>
        </Block>

        <div className="pt-2 flex flex-wrap items-center gap-3 text-xs text-ink-muted">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-bg-soft border border-card-border">
            <IconClock size={11} /> Estimativa: 8–15h em até 7 dias corridos
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-bg-soft border border-card-border">
            <IconGitBranch size={11} /> Entrega: cole o link do repositório no campo dedicado
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-bg-soft border border-card-border">
            <IconExternal size={11} /> Se passar, agendamos uma conversa técnica
          </span>
        </div>
      </div>
    </section>
  )
}

function PendingCard() {
  return (
    <section className="rounded-2xl border border-card-border bg-card-raised/70 backdrop-blur-xl shadow-card overflow-hidden">
      <div className="px-6 sm:px-7 pt-6 pb-5 border-b border-white/[0.06] flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-accent/10 border border-accent/30 grid place-items-center shrink-0">
          <IconBolt size={18} className="text-accent-glow" />
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold tracking-tight">Desafio Técnico</h2>
            <span className="text-[10px] tracking-[0.18em] uppercase px-2 py-0.5 rounded-md bg-warn/10 text-warn border border-warn/30">
              Em breve
            </span>
          </div>
          <p className="text-ink-dim text-sm mt-0.5">
            As instruções completas serão liberadas em instantes — fique de olho nesta página.
          </p>
        </div>
      </div>

      <div className="px-6 sm:px-7 py-10">
        <div className="rounded-2xl border border-card-border bg-bg-soft/60 p-8 text-center">
          <div className="w-12 h-12 mx-auto rounded-full bg-accent/10 border border-accent/30 grid place-items-center mb-4">
            <IconClock size={20} className="text-accent-glow" />
          </div>
          <div className="text-[11px] tracking-[0.22em] uppercase text-ink-muted mb-2">Aguardando liberação</div>
          <h3 className="text-xl sm:text-2xl font-semibold tracking-tight text-ink">
            O desafio será liberado hoje,{' '}
            <span className="text-accent-glow">
              {CHALLENGE_RELEASE_LABEL_DATE} às {CHALLENGE_RELEASE_LABEL_TIME.replace(' (BRT)', '')}
            </span>
            .
          </h3>
          <p className="text-ink-dim text-sm mt-3 max-w-md mx-auto leading-relaxed">
            Assim que o horário chegar, as instruções, requisitos e critérios de avaliação aparecerão aqui
            automaticamente — não é preciso recarregar manualmente.
          </p>
          <time
            dateTime={CHALLENGE_RELEASE_AT}
            className="inline-flex items-center gap-2 mt-6 px-3.5 py-2 rounded-lg border border-card-border bg-card-raised text-[12px] font-mono text-ink-dim"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse-alert" />
            Liberação: {CHALLENGE_RELEASE_LABEL_DATE} · {CHALLENGE_RELEASE_LABEL_TIME}
          </time>
        </div>
      </div>
    </section>
  )
}
