import { supabase } from './supabase'
import type { Appraisal } from './appraisal'

/** Her appraisals: the ones she has sent, newest first, and the one she's part way through. */
export async function loadAppraisals(clientId: string) {
  const { data, error } = await supabase.from('appraisals').select('*').eq('client_id', clientId).order('started_at', { ascending: false })
  if (error) throw new Error(error.message)
  const all = (data ?? []) as Appraisal[]
  return {
    sent: all.filter((a) => a.submitted_at).sort((a, b) => b.submitted_at!.localeCompare(a.submitted_at!)),
    open: all.find((a) => !a.submitted_at) ?? null,
  }
}
