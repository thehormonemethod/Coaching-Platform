import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { clearSwap } from './swap'
import type { Profile } from './types'
import { viewAs } from './viewAs'

interface AuthState { session: Session | null; profile: Profile | null; loading: boolean; refresh: () => Promise<void> }
const Ctx = createContext<AuthState>({ session: null, profile: null, loading: true, refresh: async () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const profileRef = useRef<Profile | null>(null)
  profileRef.current = profile

  async function load(s: Session | null) {
    if (!s) { setSession(null); setProfile(null); setLoading(false); return }
    // Keep the loading screen up until the profile is in, so "can't find your account" never flashes
    if (!profileRef.current || profileRef.current.id !== (viewAs ?? s.user.id)) setLoading(true)
    let { data } = await supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle()
    if (!data) { await new Promise((r) => setTimeout(r, 800)); ({ data } = await supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle()) }
    if (viewAs) {
      // Only a coach can look, and the database only hands over her own clients.
      data = data?.role === 'coach' ? (await supabase.from('profiles').select('*').eq('id', viewAs).eq('role', 'client').maybeSingle()).data : null
      setSession(s); setProfile(data as Profile | null); setLoading(false)
      return
    }
    setSession(s)
    setProfile(data as Profile | null)
    setLoading(false)
    supabase.from('profiles').update({ last_active_at: new Date().toISOString() }).eq('id', s.user.id).then(() => {})
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => load(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      // Logging out leaves nothing behind, including the other account from the swap button
      if (event === 'SIGNED_OUT') clearSwap()
      // Run outside the auth callback: querying inside it can stall supabase-js
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') setTimeout(() => load(s), 0)
      else setSession(s)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  return <Ctx.Provider value={{ session, profile, loading, refresh: () => load(session) }}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)
