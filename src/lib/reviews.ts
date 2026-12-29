import { supabase } from './supabase'
import type { Checkin } from './types'

/** Marked as reviewed with nothing sent to the client. A sent review always has words or a voice note. */
export const reviewedQuietly = (c: Pick<Checkin, 'review' | 'review_audio_path' | 'reviewed_at'>) =>
  Boolean(c.reviewed_at && !c.review && !c.review_audio_path)

/**
 * Tick a check-in off without telling the client: no message, no phone notification, no notice behind her bell.
 * `on: false` puts it back on the to-review list. Neither one touches a check-in that has a sent review.
 */
export async function setReviewedQuietly(id: string, on: boolean) {
  const q = supabase.from('checkins').update({ reviewed_at: on ? new Date().toISOString() : null }).eq('id', id)
  const { error } = on ? await q.is('reviewed_at', null) : await q.is('review', null).is('review_audio_path', null)
  if (error) throw new Error(error.message)
  window.dispatchEvent(new Event('reviews-changed'))
}
