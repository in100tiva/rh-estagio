import { useEffect, useRef, useState } from 'react'
import { IconArrowLeft, IconArrowRight, IconSend, IconUser, IconWhatsapp } from '../components/icons'
import { Field, Spinner, Stepper } from '../components/ui'
import { classNames, friendlyRpcError, maskPhoneBR, phoneDigits } from '../lib/utils'
import { registerCandidate } from '../lib/api'
import { useAuth } from '../lib/auth'

export function RegisterScreen() {
  const { session, setCandidateHasProfile, logout } = useAuth()
  const [name, setName] = useState('')
  const [age, setAge] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [shake, setShake] = useState(false)
  const [busy, setBusy] = useState(false)
  const [globalError, setGlobalError] = useState('')
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    nameRef.current?.focus()
  }, [])

  const triggerShake = () => {
    setShake(true)
    setTimeout(() => setShake(false), 420)
  }

  const validate = () => {
    const e: Record<string, string> = {}
    if (!name.trim() || name.trim().split(/\s+/).length < 2) e.name = 'Informe seu nome completo.'
    const n = parseInt(age, 10)
    if (!age) e.age = 'Informe sua idade.'
    else if (Number.isNaN(n) || n < 16 || n > 80) e.age = 'Idade entre 16 e 80 anos.'
    const pd = phoneDigits(phone)
    if (!pd) e.phone = 'Informe seu WhatsApp para contato.'
    else if (pd.length < 10 || pd.length > 11) e.phone = 'Número incompleto — inclua DDD + número.'
    const em = email.trim()
    if (!em) e.email = 'Informe seu e-mail principal.'
    else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) e.email = 'E-mail inválido — verifique o formato.'
    setErrors(e)
    if (Object.keys(e).length) triggerShake()
    return Object.keys(e).length === 0
  }

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault()
    if (!session || session.kind !== 'candidate') return
    if (!validate()) return
    setBusy(true)
    setGlobalError('')
    try {
      await registerCandidate({
        token: session.token,
        name: name.trim(),
        age: parseInt(age, 10),
        phone: maskPhoneBR(phone),
        email: email.trim().toLowerCase(),
      })
      setCandidateHasProfile(true)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setGlobalError(friendlyRpcError(msg))
      triggerShake()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen relative grid-bg">
      <div className="absolute inset-0 radial-glow-soft pointer-events-none" />

      <div className="relative px-6 py-5 flex items-center justify-between animate-fade-in">
        <button
          onClick={logout}
          className="flex items-center gap-2 text-ink-dim hover:text-ink text-sm transition-colors"
        >
          <IconArrowLeft size={16} />
          <span>Voltar</span>
        </button>
        <div className="flex items-center gap-2 text-xs">
          <span className="font-mono text-ink-muted">
            {session?.kind === 'candidate' ? session.token : ''}
          </span>
          <span className="w-1.5 h-1.5 rounded-full bg-ok shadow-[0_0_8px_rgba(16,185,129,0.6)]" />
        </div>
      </div>

      <div className="min-h-[calc(100vh-72px)] flex items-center justify-center px-6 pb-16">
        <div className="w-full max-w-[560px] animate-fade-up">
          <Stepper current={1} total={2} labels={['Cadastro', 'Desafio']} />

          <div
            className={classNames(
              'mt-8 rounded-2xl bg-card-raised/70 backdrop-blur-xl border border-card-border p-7 shadow-card',
              shake && 'animate-shake',
            )}
          >
            <div className="flex items-start gap-3 mb-6">
              <div className="w-10 h-10 shrink-0 rounded-xl bg-accent/10 border border-accent/30 grid place-items-center">
                <IconUser size={18} className="text-accent-glow" />
              </div>
              <div>
                <h2 className="text-xl font-semibold tracking-tight">Vamos te conhecer</h2>
                <p className="text-ink-dim text-sm mt-0.5">
                  Esses dados ficam disponíveis para o time de recrutamento durante o processo.
                </p>
              </div>
            </div>

            <form onSubmit={submit} className="space-y-5">
              <Field label="Nome completo" error={errors.name} hint="Como aparece no seu RG ou documento oficial.">
                <input
                  ref={nameRef}
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value)
                    if (errors.name) setErrors({ ...errors, name: '' })
                  }}
                  placeholder="Ex.: Mariana Soares de Oliveira"
                  className="w-full text-ink text-[15px]"
                />
              </Field>

              <Field
                label="E-mail principal"
                error={errors.email}
                hint="Usaremos para enviar atualizações do processo e o próprio token, caso precise."
              >
                <div className="flex items-center gap-2 w-full">
                  <IconSend size={14} className="text-ink-muted" />
                  <input
                    type="email"
                    inputMode="email"
                    autoCapitalize="off"
                    autoComplete="email"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value)
                      if (errors.email) setErrors({ ...errors, email: '' })
                    }}
                    placeholder="seu.email@exemplo.com"
                    className="flex-1 text-ink text-[15px]"
                  />
                </div>
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-4">
                <Field label="Idade" error={errors.age} hint="16 a 80.">
                  <input
                    type="number"
                    inputMode="numeric"
                    value={age}
                    onChange={(e) => {
                      setAge(e.target.value)
                      if (errors.age) setErrors({ ...errors, age: '' })
                    }}
                    placeholder="22"
                    className="w-full text-ink text-[15px]"
                    min={16}
                    max={80}
                  />
                </Field>

                <Field
                  label="WhatsApp para contato"
                  error={errors.phone}
                  hint="Usaremos apenas para chamar você para a 3ª etapa, caso aprovada."
                >
                  <div className="flex items-center gap-2 w-full">
                    <IconWhatsapp size={15} className="text-ok" />
                    <span className="text-ink-muted text-[13px] font-mono select-none">+55</span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={phone}
                      onChange={(e) => {
                        setPhone(maskPhoneBR(e.target.value))
                        if (errors.phone) setErrors({ ...errors, phone: '' })
                      }}
                      placeholder="(11) 91234-5678"
                      className="flex-1 text-ink text-[15px] font-mono tracking-wider"
                      maxLength={16}
                    />
                  </div>
                </Field>
              </div>

              {globalError && <div className="text-err text-xs animate-fade-in">{globalError}</div>}

              <div className="pt-2 flex items-center justify-between gap-4">
                <div className="text-ink-muted text-xs flex items-center gap-1.5">
                  <span className="w-1 h-1 rounded-full bg-ink-muted" />
                  Levou cerca de 30 segundos.
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="group inline-flex items-center gap-2 rounded-xl bg-accent hover:bg-accent-soft disabled:opacity-70 transition-colors text-white font-medium py-3 px-5 btn-press shadow-glow"
                >
                  {busy ? (
                    <>
                      <Spinner />
                      <span>Enviando…</span>
                    </>
                  ) : (
                    <>
                      <span>Continuar</span>
                      <IconArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>

          <p className="text-center text-ink-muted text-[11px] mt-5">
            Ao continuar você concorda com a divulgação interna desses dados ao time de recrutamento.
          </p>
        </div>
      </div>
    </div>
  )
}
