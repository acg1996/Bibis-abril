import { t } from './i18n'
import { cached, readCache, SHARED } from './offline'
import { deleteAllPhotos } from './photos'
import { supabase } from './supabase'

/** Un bebé puede tener varios padres y cada persona, varios bebés. */

export interface Member { user_id: string; name: string; role: 'owner' | 'parent' }

export interface FamilyBaby {
  id: string
  name: string
  /** Alguien de su familia paga Bibis Plus. */
  plus: boolean
  members: Member[]
}

export interface Subscription { provider: 'google' | 'stripe'; status: 'active' | 'canceled'; paid_until: string }

export interface Family {
  babies: FamilyBaby[]
  /** La que paga esta persona, si la hay. */
  subscription: Subscription | null
}

const CACHE = `${SHARED}familia`

export const peekFamily = () => readCache<Family>(CACHE) ?? null

export const loadFamily = async () => (await cached<Family>(CACHE, async () => {
  const { data, error } = await supabase.rpc('my_family')
  if (error) throw error
  return data as Family
})).value

/** Esta web está conectada a una base de datos que no conoce las familias. */
export const isOldDatabase = (error: unknown) => (error as { code?: string }).code === 'PGRST202'

const chosenKey = (userId: string) => `bibis-bebe:${userId}`
export const chosenBaby = (userId: string) => localStorage.getItem(chosenKey(userId))
export const chooseBaby = (userId: string, id: string) => localStorage.setItem(chosenKey(userId), id)

export const familyError = (error: unknown) => {
  const code = (error as { code?: string }).code
  if (code === 'BB001') return t('Para llevar más de un bebé hace falta Bibis Plus.')
  if (code === 'BB002') return t('Se ha llegado al máximo permitido.')
  if (code === 'BB003') return t('Ese código no existe, ya se ha usado o ha caducado. Pide otro.')
  if (code === '42501') return t('No tienes permiso para hacer esto.')
  if (code === '23514') return t('Hay algún dato que no es válido. Revísalo.')
  return t('No se pudo completar. Comprueba la conexión e inténtalo de nuevo.')
}

async function call<T>(name: string, values: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, values)
  if (error) throw error
  return data as T
}

export interface NewBaby { name: string; myName: string; sex: 'f' | 'm' | null; birthDate: string | null }

export const createBaby = ({ name, myName, sex, birthDate }: NewBaby) => call<string>('create_baby', {
  p_name: name, p_my_name: myName, p_sex: sex, p_birth_date: birthDate, p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
})
export const joinBaby = (code: string, myName: string) => call<string>('join_baby', { p_code: code, p_my_name: myName })
export const createInvitation = (baby: string) => call<string>('create_invitation', { p_baby: baby })
export const removeMember = (baby: string, user: string) => call<null>('remove_member', { p_baby: baby, p_user: user })

export async function renameMe(baby: string, user: string, name: string) {
  const { error } = await supabase.from('baby_members').update({ name }).eq('baby_id', baby).eq('user_id', user)
  if (error) throw error
}

/** Borra el bebé con todo lo suyo. Las fotos van antes: después ya no habría permiso. */
export async function deleteBaby(baby: string) {
  await deleteAllPhotos(baby)
  const { data, error } = await supabase.from('babies').delete().eq('id', baby).select('id')
  if (error) throw error
  if (data.length === 0) throw { code: '42501' }
}

/** Salir de un bebé en el que no queda nadie más es borrarlo. */
export const leaveBaby = async (baby: FamilyBaby, user: string) => {
  if (baby.members.length === 1) await deleteBaby(baby.id)
  else await removeMember(baby.id, user)
}

export async function deleteAccount(family: Family) {
  for (const baby of family.babies) if (baby.members.length === 1) await deleteAllPhotos(baby.id)
  await call<null>('delete_account', {})
}
