import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from './supabase'

type AuthContextValue = {
  session: Session | null
  user: User | null
  role: 'admin' | 'participant' | null
  accessAllowed: boolean
  loading: boolean
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [role, setRole] = useState<'admin' | 'participant' | null>(null)
  const [accessAllowed, setAccessAllowed] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }

    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!supabase || !session?.user) {
      setRole(null)
      setAccessAllowed(false)
      setLoading(false)
      return
    }

    setLoading(true)
    Promise.all([
      supabase
        .from('profiles')
        .select('role')
        .eq('id', session.user.id)
        .single(),
      supabase
        .from('game_settings')
        .select('participant_login_enabled')
        .eq('id', 1)
        .single(),
    ]).then(([profile, settings]) => {
      const currentRole = profile.data?.role === 'admin' ? 'admin' : 'participant'
      setRole(profile.error ? null : currentRole)
      setAccessAllowed(
        !profile.error &&
          (currentRole === 'admin' ||
            settings.data?.participant_login_enabled === true),
      )
      setLoading(false)
    })
  }, [session])

  async function signOut() {
    await supabase?.auth.signOut()
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        role,
        accessAllowed,
        loading,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
