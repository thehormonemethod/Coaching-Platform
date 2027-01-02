import { supabase } from './supabase'
import { isoDay } from './dates'

export const ANGLES = ['front', 'side', 'back'] as const
export type Angle = (typeof ANGLES)[number]
export const angleLabel = (a: Angle | 'other') => (a === 'other' ? 'Other' : a[0].toUpperCase() + a.slice(1))

export type ProgressPhoto = { path: string; url: string; day: string; angle: Angle | 'other'; from: string; added: boolean }

/** Photos the coach adds sit at <client id>/progress/<date>_<angle>_<time>.<ext>, so the name says when and which side. */
const ADDED = /^(\d{4}-\d{2}-\d{2})_(front|side|back)_/
const FROM: Record<string, string> = { weighin: 'Weekly weigh-in', checkin: 'Check-in', intake: 'Intake form' }

/** The side a check-in photo shows, from the name the form gave it (see PhotoSlots). Older ones have no side. */
export function angleOf(path: string): Angle | 'other' {
  const m = /^\d+_(front|side|back)\.[a-z0-9]+$/i.exec(path.split('/').pop() ?? '')
  return m ? (m[1].toLowerCase() as Angle) : 'other'
}

/** Every progress photo of one client, newest day first: the ones sent with forms and the ones the coach added. */
export async function loadPhotos(clientId: string): Promise<ProgressPhoto[]> {
  const folder = `${clientId}/progress`
  const [forms, files] = await Promise.all([
    supabase.from('checkins').select('kind, submitted_at, photo_paths').eq('client_id', clientId),
    supabase.storage.from('photos').list(folder, { limit: 1000 }),
  ])
  if (forms.error) throw new Error(forms.error.message)
  if (files.error) throw new Error(files.error.message)
  const list: Omit<ProgressPhoto, 'url'>[] = []
  for (const c of (forms.data ?? []) as { kind: string; submitted_at: string; photo_paths: string[] | null }[])
    for (const path of c.photo_paths ?? []) list.push({ path, day: isoDay(new Date(c.submitted_at)), angle: angleOf(path), from: FROM[c.kind] ?? 'Check-in', added: false })
  for (const f of files.data ?? []) {
    const m = ADDED.exec(f.name)
    if (m) list.push({ path: `${folder}/${f.name}`, day: m[1], angle: m[2] as Angle, from: 'Added by Sammie', added: true })
  }
  if (!list.length) return []
  const { data: urls, error } = await supabase.storage.from('photos').createSignedUrls(list.map((p) => p.path), 3600)
  if (error) throw new Error(error.message)
  const byPath = new Map((urls ?? []).map((u) => [u.path, u.signedUrl]))
  const side = (a: string) => ['front', 'side', 'back', 'other'].indexOf(a)
  return list.map((p) => ({ ...p, url: byPath.get(p.path) ?? '' })).filter((p) => p.url)
    .sort((a, b) => b.day.localeCompare(a.day) || side(a.angle) - side(b.angle) || a.path.localeCompare(b.path))
}

export async function addPhoto(clientId: string, day: string, angle: Angle, file: File) {
  const ext = (file.name.split('.').pop() ?? '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
  const { error } = await supabase.storage.from('photos').upload(`${clientId}/progress/${day}_${angle}_${Date.now()}.${ext}`, file, { contentType: file.type })
  if (error) throw new Error(error.message)
}

export async function removePhoto(path: string) {
  const { data, error } = await supabase.storage.from('photos').remove([path])
  if (error) throw new Error(error.message)
  if (!data?.length) throw new Error("That photo couldn't be removed.")
}
