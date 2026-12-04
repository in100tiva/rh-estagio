import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { signOutGithub, whoamiAdmin } from './api'

const CANDIDATE_STORAGE_KEY = 'estagio2026.candidate.v1'

type CandidateSession = {
  kind: 'candidate'
  token: string
  hasProfile: boolean
}

type AdminSession = {
  kind: 'admin'
  githubUsername: string
}

export type Session = CandidateSession | AdminSession

type AuthContextValue = {
  session: Session | null
  ready: boolean
  loginCandidate: (token: string, hasProfile: boolean) => void
  setCandidateHasProfile: (v: boolean) => void
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function readCandidate(): CandidateSession | null {
  try {
    const raw = sessionStorage.getItem(CANDIDATE_STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as CandidateSession
  } catch {
    return null
  }
}

function writeCandidate(s: CandidateSession | null) {
  if (s) sessionStorage.setItem(CANDIDATE_STORAGE_KEY, JSON.stringify(s))
  else sessionStorage.removeItem(CANDIDATE_STORAGE_KEY)
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [candidate, setCandidate] = useState<CandidateSession | null>(() => readCandidate())
  const [admin, setAdmin] = useState<AdminSession | null>(null)
  const [ready, setReady] = useState(false)

  // Detecta erro de OAuth na URL e resolve sessao admin via cookie HttpOnly
  useEffect(() => {
    let alive = true

    const params = new URLSearchParams(window.location.search)
    if (params.get('auth_error') === 'not_authorized') {
      const githubUser = params.get('github_user')?.trim() || ''
      params.delete('auth_error')
      params.delete('github_user')
      const qs = params.toString()
      window.history.replaceState(
        null,
        '',
        window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash,
      )
      window.alert(
        githubUser
          ? `Conta @${githubUser} sem acesso de admin. Procure o owner.`
          : 'Sessão sem usuário GitHub válido.',
      )
    }

    const resolveAdmin = async () => {
      try {
        const me = await whoamiAdmin()
        if (!alive) return
        if (me.is_admin && me.github_username) {
          setAdmin({ kind: 'admin', githubUsername: me.github_username })
        } else {
          setAdmin(null)
          if (me.github_username) {
            await signOutGithub().catch(() => {})
            if (!alive) return
            window.alert(`Conta @${me.github_username} sem acesso de admin. Procure o owner.`)
          }
        }
      } catch {
        if (!alive) return
        setAdmin(null)
      }
    }

    resolveAdmin().finally(() => alive && setReady(true))

    return () => {
      alive = false
    }
  }, [])

  // Sincroniza candidato com sessionStorage
  useEffect(() => {
    writeCandidate(candidate)
  }, [candidate])

  const session: Session | null = admin ?? candidate

  const value: AuthContextValue = {
    session,
    ready,
    loginCandidate: (token, hasProfile) =>
      setCandidate({ kind: 'candidate', token, hasProfile }),
    setCandidateHasProfile: (v) =>
      setCandidate((c) => (c ? { ...c, hasProfile: v } : c)),
    logout: async () => {
      setCandidate(null)
      if (admin) {
        try {
          await signOutGithub()
        } finally {
          setAdmin(null)
        }
      }
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
