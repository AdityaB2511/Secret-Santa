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
  participantAccessOpensAt: string | null
  accessScheduleError: string | null
  profileComplete: boolean
  refreshAccess: (options?: { background?: boolean }) => Promise<void>
  loading: boolean
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [role, setRole] = useState<'admin' | 'participant' | null>(null)
  const [profileName, setProfileName] = useState<string | null>(null)
  const [accessAllowed, setAccessAllowed] = useState(false)
  const [participantAccessOpensAt, setParticipantAccessOpensAt] = useState<string | null>(null)
  const [accessScheduleError, setAccessScheduleError] = useState<string | null>(null)
  const [profileComplete, setProfileComplete] = useState(false)
  const [loading, setLoading] = useState(true)
  const userId = session?.user.id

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

  const refreshAccess = useCallback(async (options?: { background?: boolean }) => {
    if (!supabase || !userId) {
      setRole(null)
      setProfileName(null)
      setAccessAllowed(false)
      setParticipantAccessOpensAt(null)
      setAccessScheduleError(null)
      setProfileComplete(false)
      if (!options?.background) setLoading(false)
      return
    }

    if (!options?.background) setLoading(true)
    try {
      const [profile, settings, accessStatus, details] = await Promise.all([
        supabase
          .from('profiles')
          .select('role,full_name')
          .eq('id', userId)
          .single(),
        supabase
          .from('game_settings')
          .select('participant_access_opens_at')
          .eq('id', 1)
          .single(),
        supabase.rpc('participant_access_is_open'),
        supabase
          .from('participant_details')
          .select('delivery_address,delivery_address_link,city,state,postal_code,delivery_contact_number')
          .eq('user_id', userId)
          .maybeSingle(),
      ])

      const currentRole =
        profile.data?.role === 'admin'
          ? 'admin'
          : profile.data?.role === 'participant'
            ? 'participant'
            : null
      const opensAt = settings.error
        ? null
        : settings.data?.participant_access_opens_at ?? null
      setRole(profile.error ? null : currentRole)
      setProfileName(profile.error ? null : profile.data?.full_name?.trim() || null)
      setParticipantAccessOpensAt(opensAt)
      setAccessScheduleError(
        settings.error || (currentRole === 'participant' && accessStatus.error)
          ? 'Could not verify when participant access opens. Please try again.'
          : null,
      )
      setAccessAllowed(
        !profile.error &&
          currentRole !== null &&
          (currentRole === 'admin' ||
            (!settings.error && !accessStatus.error && accessStatus.data === true)),
      )
      setProfileComplete(
        !profile.error &&
          !details.error &&
          Boolean(
            profile.data?.full_name?.trim() &&
              (details.data?.delivery_address_link?.trim() ||
                (details.data?.delivery_address?.trim() &&
                  details.data?.city?.trim() &&
                  details.data?.state?.trim() &&
                  /^[1-9]\d{5}$/.test(details.data?.postal_code ?? '') &&
                  details.data?.delivery_contact_number?.trim())),
          ),
      )
    } catch {
      setAccessAllowed(false)
      setAccessScheduleError('Could not verify when participant access opens. Please try again.')
      if (!options?.background) {
        setRole(null)
        setProfileName(null)
        setParticipantAccessOpensAt(null)
        setProfileComplete(false)
      }
    } finally {
      if (!options?.background) setLoading(false)
    }
  }, [userId])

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
        participantAccessOpensAt,
        accessScheduleError,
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
