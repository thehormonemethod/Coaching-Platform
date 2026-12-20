import type { Question } from './types'

export const DEFAULT_QUESTIONS: Question[] = [
  { id: 'weight', label: 'Weight this morning', type: 'number', unit: 'kg', metric: 'weight', required: true },
  { id: 'waist', label: 'Waist', type: 'number', unit: 'cm', metric: 'waist' },
  { id: 'hips', label: 'Hips', type: 'number', unit: 'cm', metric: 'hips' },
  { id: 'energy', label: 'Energy this week', type: 'scale', required: true },
  { id: 'sleep', label: 'Average sleep', type: 'number', unit: 'hrs', metric: 'sleep' },
  { id: 'stress', label: 'Stress this week', type: 'scale' },
  { id: 'cycle', label: 'Cycle day (if you track it)', type: 'number' },
  { id: 'win', label: 'Biggest win this week?', type: 'long', required: true },
  { id: 'hard', label: 'What felt hard?', type: 'long' },
  { id: 'need', label: 'Anything you need from me?', type: 'long' },
  { id: 'photos', label: 'Progress photos', type: 'photos' },
]

export const QUESTION_TYPES: { value: Question['type']; label: string }[] = [
  { value: 'text', label: 'Short answer' },
  { value: 'long', label: 'Long answer' },
  { value: 'number', label: 'Number' },
  { value: 'scale', label: '1 to 10 scale' },
  { value: 'yesno', label: 'Yes or no' },
  { value: 'photos', label: 'Photos' },
]

export const METRICS: { key: string; label: string; unit: string }[] = [
  { key: 'weight', label: 'Weight', unit: 'kg' },
  { key: 'waist', label: 'Waist', unit: 'cm' },
  { key: 'hips', label: 'Hips', unit: 'cm' },
  { key: 'chest', label: 'Chest', unit: 'cm' },
  { key: 'thigh', label: 'Thigh', unit: 'cm' },
  { key: 'sleep', label: 'Sleep', unit: 'hrs' },
]

/** Client tags Sammie uses. Archived is a status, shown as a tag too. */
export const CLIENT_TAGS = ['Online', '30 Day Reset']
export const TAG_COLOURS: Record<string, [string, string]> = {
  Online: ['var(--petal)', 'var(--plum)'],
  '30 Day Reset': ['var(--cream)', 'var(--chocolate)'],
  Archived: ['var(--beige)', 'var(--espresso)'],
}
