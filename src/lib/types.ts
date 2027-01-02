export type Role = 'coach' | 'client'

export interface Profile {
  id: string
  role: Role
  coach_id: string | null
  full_name: string
  email: string | null
  phone: string | null
  avatar_path: string | null
  sex: string | null
  birth_date: string | null
  height_cm: number | null
  status: 'active' | 'paused' | 'archived'
  plan_name: string | null
  start_date: string | null
  end_date: string | null
  checkin_form_id: string | null
  checkin_day: number
  checkin_every: number
  checkin_anchor: string | null
  timezone: string
  track_food: boolean
  kcal_target: number | null
  protein_target: number | null
  carbs_target: number | null
  fat_target: number | null
  fibre_target: number | null
  rest_targets?: Partial<Record<'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre', number>> | null
  nutrition_notes?: string | null
  cycle_off?: boolean
  contraception?: string | null
  tags: string[]
  intake_form_ids: string[]
  /** When she was asked to do the health appraisal (empty: not doing them), and how many weeks between each */
  appraisal_from?: string | null
  appraisal_every?: number
  last_active_at: string | null
  created_at: string
}

export type QuestionType = 'text' | 'long' | 'number' | 'scale' | 'rating' | 'yesno' | 'one' | 'multi' | 'date' | 'photos' | 'section'
export interface Question {
  id: string; label: string; type: QuestionType; required?: boolean; metric?: string; unit?: string
  /** Choices for 'one' and 'multi' */
  options?: string[]
  /** Small grey line under the question */
  hint?: string
  /** Words under the ends of a 1 to 5 rating */
  lo?: string; hi?: string
  /** Highest number allowed, like 14 for "days out of the last 14" */
  max?: number
  /** Only ask this once question `id` is answered with something other than the `not` options */
  showIf?: { id: string; not: string[] }
}
export type Answer = string | number | boolean | string[]

export interface CheckinForm { id: string; coach_id: string; title: string; intro: string | null; questions: Question[]; is_default: boolean; kind?: 'checkin' | 'intake' | 'weighin'; created_at: string }

export interface Checkin {
  id: string; client_id: string; kind?: 'checkin' | 'intake' | 'weighin'; form_id: string | null; form_snapshot: Question[] | null
  answers: Record<string, Answer>; photo_paths: string[]
  submitted_at: string; review: string | null; review_audio_path: string | null; focus: string[]; focus_followup: Record<string, 'done' | 'partly' | 'not'>; reviewed_at: string | null
}

export interface Metric { id: string; client_id: string; metric: string; value: number; unit: string; measured_on: string }
export interface Habit { id: string; client_id: string; name: string; details: string | null; active: boolean; sort: number }
export interface HabitLog { habit_id: string; client_id: string; day: string; done: boolean }
export interface Protocol {
  id: string; client_id: string; title: string; notes: string | null; file_path: string | null; ends_on: string | null; created_at: string
  blocks: import('./protocol').PBlock[] | null; status: 'draft' | 'live'; starts_on: string | null; length_label: string | null
}
export interface ProtocolTemplate { id: string; coach_id: string; name: string; length_label: string | null; blocks: import('./protocol').PBlock[]; created_at: string }
export interface Supplement { id: string; coach_id: string; name: string; times: string; how: string | null; link: string | null }
export interface Message { id: string; client_id: string; sender_id: string; body: string; attachment_path: string | null; kind: 'text' | 'voice' | 'file'; reactions: Record<string, string>; created_at: string; read_at: string | null; reply_to?: string | null }
export interface Task { id: string; coach_id: string; client_id: string | null; title: string; notes: string | null; due_date: string | null; done_at: string | null; created_at: string }
export interface Note { id: string; client_id: string; body: string; pinned: boolean; created_at: string }

export interface Package {
  id: string; coach_id: string; name: string; description: string | null; price_label: string | null; stripe_price_id: string | null
  tags: string[]; group_ids: string[]; checkin_every: number; first_checkin_days: number; checkin_form_id: string | null
  intake_form_ids: string[]; habits: string[]; welcome_message: string | null; email_included: string[]; email_terms: string[]
  agreement: string | null; archived: boolean; created_at: string
}
export interface Invite {
  id: string; coach_id: string; package_id: string | null; full_name: string; email: string; token: string
  status: 'sent' | 'paid' | 'set_up' | 'cancelled' | 'failed'; error: string | null; client_id: string | null
  sent_at: string; paid_at: string | null; created_at: string
  signed_name: string | null; signed_at: string | null; agreement_text: string | null; share_consent: boolean
}
