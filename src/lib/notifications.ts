// Notificacoes para o admin dashboard:
// - som curto via Web Audio API (sem assets)
// - badge "(N) ..." no document.title
// - mute toggle persistido em localStorage

const MUTE_KEY = 'estagio2026.admin.muted.v1'
const BASE_TITLE = document.title || 'Painel · Estágio 2026'

let pendingCount = 0
let visibilityHandler: (() => void) | null = null
let audioCtx: AudioContext | null = null

export function isMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

export function setMuted(muted: boolean): void {
  try {
    if (muted) localStorage.setItem(MUTE_KEY, '1')
    else localStorage.removeItem(MUTE_KEY)
  } catch {
    /* ignore */
  }
}

function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (audioCtx && audioCtx.state !== 'closed') return audioCtx
  const Ctor = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  audioCtx = new Ctor()
  return audioCtx
}

// "Ding" curto: duas notas (E5, A5) com envelope ADSR rapido. ~250ms total.
export function playArrivalSound(): void {
  if (isMuted()) return
  const ctx = getAudioCtx()
  if (!ctx) return
  if (ctx.state === 'suspended') ctx.resume().catch(() => undefined)

  const now = ctx.currentTime
  const notes: Array<{ freq: number; offset: number; duration: number }> = [
    { freq: 659.25, offset: 0, duration: 0.16 },     // E5
    { freq: 880.0, offset: 0.08, duration: 0.18 },   // A5
  ]
  for (const n of notes) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = n.freq
    osc.connect(gain).connect(ctx.destination)
    const start = now + n.offset
    const end = start + n.duration
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.18, start + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, end)
    osc.start(start)
    osc.stop(end + 0.02)
  }
}

function applyTitleBadge(): void {
  document.title = pendingCount > 0 ? `(${pendingCount}) ${BASE_TITLE}` : BASE_TITLE
}

function ensureVisibilityHandler(): void {
  if (visibilityHandler) return
  visibilityHandler = () => {
    if (document.visibilityState === 'visible') {
      pendingCount = 0
      applyTitleBadge()
    }
  }
  document.addEventListener('visibilitychange', visibilityHandler)
}

// Disparado quando uma entrega NOVA chega (broadcast INSERT em submissions).
// - Toca som SE aba nao esta em foco OU se mutado=false
// - Incrementa badge SE aba nao em foco
export function notifyArrival(opts: { kind: 'submission_new' | 'candidate_registered' }): void {
  ensureVisibilityHandler()

  const hidden = document.visibilityState !== 'visible'

  // Som: sempre toca quando nao mutado (ate quando aba visivel — confirma chegada)
  // Mas se aba visivel ja com som anterior recente, pode ser barulhento. Por ora: sempre.
  if (opts.kind === 'submission_new') playArrivalSound()

  if (hidden) {
    pendingCount += 1
    applyTitleBadge()
  }
}

export function clearBadge(): void {
  pendingCount = 0
  applyTitleBadge()
}
