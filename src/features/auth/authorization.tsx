import type { createClient } from '@supabase/supabase-js'
import type { OwnerIdentity } from './types'
import { isGuestUser } from '../../domain/guest'

type AccessState = 'loading' | 'revalidating' | 'login' | 'owner' | 'noCompany' | 'forbidden' | 'error' | 'guestBusy'
export type AccessResult = { state: Exclude<AccessState, 'owner' | 'revalidating'> } | { state: 'owner' | 'revalidating'; identity: OwnerIdentity }
type AuthView = 'config' | AccessState
export function authEventAccess(previous: AccessResult, event: string, userId: string | undefined): AccessResult {
  return (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && (previous.state === 'owner' || previous.state === 'revalidating') && userId === previous.identity.userId ? { state: 'revalidating', identity: previous.identity } : { state: 'loading' }
}
export function authView(configured: boolean, state: AccessState): AuthView {
  return configured ? state : 'config'
}
export async function resolveAccess(client: ReturnType<typeof createClient>): Promise<AccessResult> {
  const { data, error } = await client.auth.getUser()
  if (error) return { state: error.name === 'AuthSessionMissingError' ? 'login' : 'error' }
  if (!data.user) return { state: 'login' }
  const guest = isGuestUser(data.user)
  if (guest) { const started = await client.rpc('start_guest_tenant'); if (started.error) return { state: 'guestBusy' } }
  const result = await client.from('tenant_members').select('role,tenant_id').eq('user_id', data.user.id)
  if (result.error || !Array.isArray(result.data)) return { state: 'error' }
  const memberships: unknown[] = result.data
  if (memberships.length === 0) return { state: 'noCompany' }
  if (!memberships.every(member => typeof member === 'object' && member !== null && 'role' in member && typeof member.role === 'string')) return { state: 'error' }
  const owners = memberships.filter(member => (member as { role: string }).role === 'OWNER') as { tenant_id?: unknown }[]
  if (!owners.length) return { state: 'forbidden' }
  if (owners.length !== 1 || typeof owners[0].tenant_id !== 'string' || !owners[0].tenant_id) return { state: 'error' }
  const tenantId = owners[0].tenant_id
  const tenant = await client.from('tenants').select('name').eq('id', tenantId).maybeSingle()
  const record: unknown = tenant.data
  if (tenant.error || !record || typeof record !== 'object' || !('name' in record) || typeof record.name !== 'string' || !record.name.trim()) return { state: 'error' }
  return { state: 'owner', identity: { tenantId, userId: data.user.id, companyName: record.name.trim(), email: data.user.email, ...(guest ? { guest: true } : {}) } }
}
export function commitAccess(tracker: { current: number }, current: number, setAccess: (value: AccessResult) => void, result: AccessResult) {
  if (tracker.current === current) setAccess(result)
}

export const authCopy = {
  ua: { title: 'Вхід до Renovation OS', register: 'Створити обліковий запис', login: 'Увійти', email: 'Електронна пошта', password: 'Пароль', submitLogin: 'УВІЙТИ', submitRegister: 'ЗАРЕЄСТРУВАТИСЯ', toggleRegister: 'СТВОРИТИ ОБЛІКОВИЙ ЗАПИС', toggleLogin: 'ВЖЕ МАЮ ОБЛІКОВИЙ ЗАПИС', loading: 'Зачекайте…', config: 'Вхід наразі недоступний. Зверніться до адміністратора.', error: 'Не вдалося виконати запит. Перевірте дані та спробуйте ще раз.', confirmation: 'Якщо реєстрація доступна, перевірте пошту для підтвердження облікового запису.', membership: 'Не вдалося перевірити доступ до компанії. Спробуйте ще раз.', noCompany: 'У вас ще немає компанії. Створення компанії поки недоступне.', forbidden: 'Для цього облікового запису немає доступу власника.', retry: 'СПРОБУВАТИ ЩЕ РАЗ', company: 'СТВОРИТИ КОМПАНІЮ', signOut: 'ВИЙТИ' },
  cz: { title: 'Přihlášení do Renovation OS', register: 'Vytvořit účet', login: 'Přihlásit se', email: 'E-mail', password: 'Heslo', submitLogin: 'PŘIHLÁSIT SE', submitRegister: 'ZAREGISTROVAT SE', toggleRegister: 'VYTVOŘIT ÚČET', toggleLogin: 'JIŽ MÁM ÚČET', loading: 'Počkejte…', config: 'Přihlášení nyní není dostupné. Obraťte se na správce.', error: 'Požadavek se nezdařil. Zkontrolujte údaje a zkuste to znovu.', confirmation: 'Pokud je registrace dostupná, zkontrolujte e-mail pro potvrzení účtu.', membership: 'Přístup ke společnosti nelze ověřit. Zkuste to znovu.', noCompany: 'Zatím nemáte společnost. Vytvoření společnosti ještě není dostupné.', forbidden: 'Tento účet nemá přístup vlastníka.', retry: 'ZKUSIT ZNOVU', company: 'VYTVOŘIT SPOLEČNOST', signOut: 'ODHLÁSIT SE' },
}

