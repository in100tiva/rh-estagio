// Momento em que o conteudo do desafio fica visivel para o candidato.
// O Dashboard recalcula `released` a cada tick do cronometro (1s), entao
// quando o relogio do navegador cruzar essa marca o conteudo aparece sozinho
// sem precisar de reload nem deploy.
export const CHALLENGE_RELEASE_AT = '2026-05-11T00:00:00-03:00'
export const CHALLENGE_RELEASE_AT_MS = new Date(CHALLENGE_RELEASE_AT).getTime()

export const CHALLENGE_RELEASE_LABEL_DATE = '11/05/2026'
export const CHALLENGE_RELEASE_LABEL_TIME = '14:00 (BRT)'

export function isChallengeReleased(nowMs: number): boolean {
  return nowMs >= CHALLENGE_RELEASE_AT_MS
}
