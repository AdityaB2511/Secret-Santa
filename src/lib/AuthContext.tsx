import {
  createContext,
  useContext,
  useCallback,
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
  profileName: string | null
  accessAllowed: boolean
  profileComplete: boolean
  refreshAccess: () => Promise<void>
  loading: boolean
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [role, setRole] = useState<'admin' | 'participant' | null>(null)
  const [profileName, setProfileName] = useState<string | null>(null)
  const [accessAllowed, setAccessAllowed] = useState(false)
  const [profileComplete, setProfileComplete] = useState(false)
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

  const refreshAccess = useCallback(async () => {
    if (!supabase || !session?.user) {
      setRole(null)
      setProfileName(null)
      setAccessAllowed(false)
      setProfileComplete(false)
      setLoading(false)
      return
    }

    setLoading(true)
    try {
      const [profile, settings, details] = await Promise.all([
        supabase
          .from('profiles')
          .select('role,full_name')
          .eq('id', session.user.id)
          .single(),
        supabase
          .from('game_settings')
          .select('participant_login_enabled')
          .eq('id', 1)
          .single(),
        supabase
          .from('participant_details')
          .select('delivery_address,city,state,postal_code,delivery_contact_number')
          .eq('user_id', session.user.id)
          .maybeSingle(),
      ])

      const currentRole =
        profile.data?.role === 'admin'
          ? 'admin'
          : profile.data?.role === 'participant'
            ? 'participant'
            : null
      setRole(profile.error ? null : currentRole)
      setProfileName(profile.error ? null : profile.data?.full_name?.trim() || null)
      setAccessAllowed(
        !profile.error &&
          currentRole !== null &&
          (currentRole === 'admin' ||
            (!settings.error &&
              settings.data?.participant_login_enabled === true)),
      )
      setProfileComplete(
        !profile.error &&
          !details.error &&
          Boolean(
            profile.data?.full_name?.trim() &&
              details.data?.delivery_address?.trim() &&
              details.data?.city?.trim() &&
              details.data?.state?.trim() &&
              /^[1-9]\d{5}$/.test(details.data?.postal_code ?? '') &&
              details.data?.delivery_contact_number?.trim(),
          ),
      )
    } catch {
      setRole(null)
      setProfileName(null)
      setAccessAllowed(false)
      setProfileComplete(false)
    } finally {
      setLoading(false)
    }
  }, [session])

  useEffect(() => {
    void refreshAccess()
  }, [refreshAccess])

  async function signOut() {
    await supabase?.auth.signOut()
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        role,
        profileName,
        accessAllowed,
        profileComplete,
        refreshAccess,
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
