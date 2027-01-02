import type { Question } from './types'

export const DEFAULT_QUESTIONS: Question[] = [
  { id: 'weight', label: 'Weight this morning', type: 'number', unit: 'kg', metric: 'weight', required: true },
  { id: 'waist', label: 'Waist', type: 'number', unit: 'cm', metric: 'waist' },
  { id: 'hips', label: 'Hips', type: 'number', unit: 'cm', metric: 'hips' },
  { id: 'energy', label: 'Energy this week', type: 'scale', required: true },
  { id: 'sleep', label: 'Average sleep', type: 'number', unit: 'hrs', metric: 'sleep' },
  { id: 'stress', label: 'Stress this week', type: 'scale' },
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
  { value: 'rating', label: '1 to 5 rating' },
  { value: 'yesno', label: 'Yes or no' },
  { value: 'one', label: 'Pick one' },
  { value: 'multi', label: 'Tick all that apply' },
  { value: 'date', label: 'Date' },
  { value: 'photos', label: 'Photos' },
  { value: 'section', label: 'New page (section heading)' },
]

const d14 = 'Out of the last 14 days (0 to 14)'
/** Sammie's fortnightly check-in, reworded in Dec 2026 from what clients actually wrote. Measurements live in the weekly weigh-in. */
export const CHECKIN_2: Question[] = [
  { id: 's1', label: "How you're going", type: 'section' },
  { id: 'feeling', label: '🤎 How have you really been feeling, body and mind?', hint: 'The good, the hard, all of it.', type: 'long' },
  { id: 'mood', label: '🙂 How has your mood been?', type: 'rating', lo: 'Really low', hi: 'Feeling great' },
  { id: 'wins', label: "🌟 What's one thing you did for yourself in the last two weeks, even if it was tiny?", hint: 'A walk, a nap, an extra glass of water, saying no to something. It all counts.', type: 'long' },
  { id: 'changed', label: "🔄 Since your last check-in, has anything changed?", type: 'multi', required: true, options: ['Started, changed or stopped a medication', 'Started or stopped a supplement', 'Started, stopped or changed birth control', 'Been unwell', 'Travel or a time-zone change', 'Big life stressor or event', 'Nothing has changed'] },
  { id: 'changed_what', label: 'What changed, and when did it start?', type: 'long', showIf: { id: 'changed', not: ['Nothing has changed'] } },
  { id: 's2', label: 'Foundations', type: 'section' },
  { id: 'water_days', label: '💧 Days you hit your water target', hint: d14, type: 'number', max: 14 },
  { id: 'steps', label: '👟 Average daily steps', type: 'number' },
  { id: 'wake_days', label: '⏰ Days you woke within 30 minutes of your set wake time', hint: d14, type: 'number', max: 14 },
  { id: 'light_days', label: '☀️ Days you got outside light within 30 minutes of waking', hint: d14, type: 'number', max: 14 },
  { id: 'alcohol', label: '🍷 Alcoholic drinks in total', hint: 'Over the last two weeks', type: 'number' },
  { id: 'urine', label: '🚽 What colour is your first-morning urine on most days?', type: 'one', options: ['Clear', 'Pale straw', 'Dark yellow', 'Bright fluorescent yellow (I take B vitamins or a multi)'] },
  { id: 'hydration_signs', label: 'Did you notice any of these?', type: 'multi', options: ['Lightheaded or dizzy when standing up', 'Muscle cramps', 'Headaches', 'Constantly thirsty', 'Needing to pee soon after every drink', 'Getting up to pee 2 or more times a night', 'None of these'] },
  { id: 's3', label: 'Sleep and stress', type: 'section' },
  { id: 'rested', label: '😴 How rested have you felt when you wake up?', type: 'rating', lo: 'Exhausted', hi: 'Fully rested' },
  { id: 'sleep_signs', label: 'Tick anything that happened more than twice in the last two weeks', type: 'multi', options: ['Woke up unrefreshed no matter how long I slept', 'Woke between 1 and 3am with a racing mind', 'Got a second wind after 9pm', 'Crashed in the afternoon and reached for caffeine', 'Short fuse over small things', 'Felt wired but tired', 'None of these'] },
  { id: 'calm', label: '🫧 How calm have you felt?', type: 'rating', lo: 'Overwhelmed', hi: 'Calm' },
  { id: 's4', label: 'Digestion', type: 'section' },
  { id: 'bowels', label: '💩 How often are you having a bowel movement?', type: 'one', options: ['More than 3 times a day', '1 to 3 times a day', 'Every 2 to 3 days', 'Less than every 3 days'] },
  { id: 'gut_signs', label: 'Tick anything that happened more than twice', type: 'multi', options: ['Bloated within 30 minutes of eating', 'Bloated 2 to 4 hours after eating', 'Bloated by evening no matter what I ate', 'Burping after meals', 'Reflux or heartburn', 'Reflux worse after protein-heavy meals', 'Full after small portions', "Straining or feeling like I haven't finished", 'Loose stools', 'None of these'] },
  { id: 'rushed_meals', label: 'Have most of your meals been eaten at a desk, in the car, or in under 10 minutes?', type: 'yesno' },
  { id: 's5', label: 'Energy and food', type: 'section' },
  { id: 'energy', label: '⚡ How would you rate your energy overall?', type: 'rating', lo: 'Drained', hi: 'Energised' },
  { id: 'energy_signs', label: 'Tick anything that happened more than twice', type: 'multi', options: ['Shaky, anxious or irritable between meals', 'Energy dip 1 to 2 hours after eating', 'Cold when others are comfortable', 'Sugar cravings in the morning', 'Sugar cravings in the afternoon', 'Sugar cravings in the evening', 'Sugar cravings in the week before my period', 'Hungry all the time', 'No appetite or skipping meals', 'None of these'] },
  { id: 'breakfast_days', label: '🍳 Days you ate within 1 hour of waking', hint: d14, type: 'number', max: 14 },
  { id: 'nutrition', label: '🍽 How would you rate your nutrition?', type: 'rating', lo: 'Off track', hi: 'Nailed it' },
  { id: 'nutrition_why', label: 'What helped with food, and what made it hard?', type: 'long' },
  { id: 's6', label: 'Your cycle', type: 'section' },
  { id: 'cycle_signs', label: 'Tick anything you noticed this cycle', type: 'multi', options: ['Spotting or breakthrough bleeding', 'Heavier flow than usual', 'Lighter flow than usual', 'Clots', 'PMS lasting more than 3 to 4 days', 'Big hunger increase before my period', 'Mood dip before my period', 'Cycle shorter or longer than usual', 'No period / not currently cycling', 'None of these'] },
  { id: 's7', label: "Training, supplements and what's next", type: 'section' },
  { id: 'training', label: "🏋🏼‍♀️ How did your body feel in training? Tell me about anything sore, or anything you'd change.", type: 'long' },
  { id: 'supps_taken', label: '💊 How did you go with your supplements?', type: 'one', options: ['Took everything as planned', 'Missed a few days', 'Missed most days', 'Ran out or stopped something'] },
  { id: 'supps_why', label: 'Which ones, and what got in the way?', type: 'long', showIf: { id: 'supps_taken', not: ['Took everything as planned'] } },
  { id: 'coming_up', label: "📅 What's coming up in the next two weeks?", hint: "Travel, events, a big week at work. We'll plan around it.", type: 'long' },
  { id: 'support', label: '💬 Is there anything you need from me before your next check-in?', type: 'long' },
]

/** The weekly weigh-in. Numbers save to Progress. */
export const WEIGHIN: Question[] = [
  { id: 'sw', label: 'Weekly weigh-in', hint: 'First thing in the morning, after the loo, before food.', type: 'section' },
  { id: 'weight', label: 'Weight', type: 'number', unit: 'kg', metric: 'weight', required: true },
  { id: 'hips', label: 'Hips', hint: 'Widest point', type: 'number', unit: 'cm', metric: 'hips' },
  { id: 'stomach', label: 'Stomach', hint: 'Across your belly button', type: 'number', unit: 'cm', metric: 'stomach' },
  { id: 'waist', label: 'Waist', hint: 'Narrowest point', type: 'number', unit: 'cm', metric: 'waist' },
  { id: 'thigh', label: 'Thigh', hint: 'Widest point, same leg each week', type: 'number', unit: 'cm', metric: 'thigh' },
  { id: 'sp', label: 'Progress photos', hint: 'Same spot, same light, same outfit each week. Only you and Sammie see these.', type: 'section' },
  { id: 'photos', label: 'Front, side and back', type: 'photos' },
]

export const METRICS: { key: string; label: string; unit: string }[] = [
  { key: 'weight', label: 'Weight', unit: 'kg' },
  { key: 'waist', label: 'Waist', unit: 'cm' },
  { key: 'hips', label: 'Hips', unit: 'cm' },
  { key: 'stomach', label: 'Stomach', unit: 'cm' },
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
