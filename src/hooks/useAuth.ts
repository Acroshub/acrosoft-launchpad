import { useEffect, useState } from 'react'
import { User, Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import type { CrmStaff } from '@/lib/supabase'
import { buildPermChecker, visibleNavItems, getAllowedItemIds, canAccessItem } from '@/lib/permissions'
import type { Section, Action, ItemSection } from '@/lib/permissions'
import { useAccount } from './accountContext'
import { knownCrmUser, resolveCrmUser, type CrmUser } from '@/lib/coAdmin'

/**
 * Returns the current authenticated Supabase user and session.
 * - `user`    → null while loading or not authenticated
 * - `loading` → true during initial session check
 */
export const useCurrentUser = () => {
  const [user, setUser]       = useState<CrmUser | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    let latest = 0
    // A un co-admin se le presenta como el superadmin; nunca se publica el usuario sin haberlo comprobado.
    const publish = (next: User | null) => {
      const turn = ++latest
      const ready = next ? knownCrmUser(next) : null
      const done = (value: CrmUser | null) => {
        if (!active || turn !== latest) return
        setUser(value)
        setLoading(false)
      }
      if (ready !== undefined) done(ready)
      // Fuera del callback de auth: llamar a Supabase dentro de él se queda bloqueado.
      else setTimeout(() => resolveCrmUser(next!).then(done), 0)
    }

    // Get initial session
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      publish(data.session?.user ?? null)
    })

    // Listen to auth state changes (login / logout / token refresh).
    // Use a short debounce so that a transient SIGNED_OUT fired immediately before
    // TOKEN_REFRESHED (which can happen on some Supabase versions during tab focus)
    // doesn't flash the entire component tree into an unauthenticated state.
    let signedOutTimer: ReturnType<typeof setTimeout> | null = null;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (signedOutTimer) { clearTimeout(signedOutTimer); signedOutTimer = null; }
      if (event === 'SIGNED_OUT') {
        // Delay clearing the user to absorb a quick SIGNED_OUT + TOKEN_REFRESHED pair
        signedOutTimer = setTimeout(() => {
          setSession(null)
          publish(null)
        }, 200)
      } else {
        setSession(newSession)
        publish(newSession?.user ?? null)
      }
    })

    return () => {
      active = false
      if (signedOutTimer) clearTimeout(signedOutTimer)
      subscription.unsubscribe()
    }
  }, [])

  return { user, session, loading }
}

export const SUPER_ADMIN_EMAIL = 'e.daniel.acero.r@gmail.com'

/** user_id dueño de los datos que se están viendo (la cuenta elegida en el CRM). */
export const useAccountId = (): string | null => {
  const { user } = useCurrentUser()
  const ctx = useAccount()
  return ctx?.account.id ?? user?.id ?? null
}

/**
 * Superadmin en su cuenta o dentro de una de sus subcuentas (nunca como staff): lo único que ve Automatizaciones
 * (las Automatizaciones). Ni el dueño de la subcuenta ni el staff las ven.
 */
export const useIsAgencyAdmin = (): boolean => {
  const { user } = useCurrentUser()
  const ctx = useAccount()
  if (user?.email !== SUPER_ADMIN_EMAIL) return false
  return !ctx || ctx.account.role === 'owner' || ctx.account.role === 'agency_admin'
}

/** Superadmin trabajando en su propia cuenta: lo único que ve Servicios, Ventas y WhatsApp IA. */
export const useIsMainAdmin = (): boolean => {
  const { user } = useCurrentUser()
  const ctx = useAccount()
  if (user?.email !== SUPER_ADMIN_EMAIL) return false
  return !ctx || ctx.account.role === 'owner'
}

/**
 * Permissions of the current user in the ACTIVE account.
 *
 * - `isStaff`      → true if the user is in that account as staff
 * - `staffRecord`  → the crm_staff row for that account (null if not staff)
 * - `can(section, action)` → permission check (always true for owners)
 * - `navItems`     → Set of nav ids visible to this user
 * - `ownerUserId`  → user_id of the active account
 */
export const useStaffPermissions = () => {
  const staffRecord: CrmStaff | null = useAccount()?.account.staff ?? null
  const ownerUserId = useAccountId()

  const can = (section: Section, action: Action) =>
    buildPermChecker(staffRecord)(section, action)

  const allowedIds = (section: ItemSection) =>
    getAllowedItemIds(staffRecord, section)

  const canItem = (section: ItemSection, itemId: string, action: "read" | "edit") =>
    canAccessItem(staffRecord, section, itemId, action)

  return {
    isStaff:     staffRecord !== null,
    staffRecord,
    ownerUserId,
    can,
    allowedIds,
    canItem,
    navItems:    visibleNavItems(staffRecord),
    loading:     false,
  }
}

/**
 * Sign in with email OR phone number, plus password.
 * - Contains "@" → email, signInWithPassword directo.
 * - Otherwise → número: la Edge Function login-with-phone lo resuelve a la cuenta en el servidor
 *   y devuelve la sesión (Auth no tiene proveedor de teléfono). Mismo contrato de error
 *   que signInWithPassword: `{ error }` con `code === 'user_banned'` si la cuenta está suspendida.
 */
export const signIn = async (identifier: string, password: string): Promise<{ error: { message: string; code?: string } | null }> => {
  const id = identifier.trim()
  if (id.includes('@')) {
    const { error } = await supabase.auth.signInWithPassword({ email: id, password })
    return { error }
  }

  let res: Response
  try {
    res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/login-with-phone`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY },
      body: JSON.stringify({ phone: id, password }),
    })
  } catch {
    return { error: { message: 'network_error', code: 'network_error' } }
  }
  const json = await res.json().catch(() => ({}))
  if (!res.ok || !json.access_token || !json.refresh_token) {
    const code = typeof json.error === 'string' ? json.error : 'invalid_credentials'
    return { error: { message: code, code } }
  }
  const { error } = await supabase.auth.setSession({
    access_token: json.access_token,
    refresh_token: json.refresh_token,
  })
  return { error }
}

/**
 * Sign out the current user.
 */
export const signOut = () => supabase.auth.signOut()

/**
 * Update the current user's password.
 */
export const updatePassword = (newPassword: string) =>
  supabase.auth.updateUser({ password: newPassword })

/**
 * Email a link to set a new password (Edge Function reset-password → /crm-setup).
 * Responds the same whether or not the account exists; throws only if sending failed.
 */
export const requestPasswordReset = async (email: string) => {
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY },
    body: JSON.stringify({ email: email.trim() }),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error ?? 'Error')
}
