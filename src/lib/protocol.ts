// Protocols built from blocks. The same blocks make her phone view and the branded PDF.

export type BlockKind = 'why' | 'targets' | 'food' | 'meals' | 'found' | 'habits' | 'supps' | 'train' | 'focus'
export interface PCard { t: string; v: string }
/** A meal keeps a copy of each option's recipe (title, ingredients, calories), so her view and the PDF never depend on recipe book access. */
export interface POpt { recipe_id?: string | null; title: string; ingredients: string; kcal?: number | null }
export interface PMeal { name: string; o1: POpt; o2: POpt | null; note: string }
export interface PSupp { name: string; times: string; how: string; link: string }
export interface PBlock { id: string; k: BlockKind; cards?: PCard[]; meals?: PMeal[]; supps?: PSupp[]; /** Point her to the attached PDF for this section */ pdf?: boolean }

export const BLOCKS: { k: BlockKind; label: string; desc: string; help: string; pdf: string }[] = [
  { k: 'why', label: 'Why this phase', desc: 'Short explainers she reads first', help: 'Short explainers at the top of her protocol.', pdf: 'Why this phase' },
  { k: 'targets', label: 'Daily targets', desc: 'Calories and macros, one or two day types', help: 'One card per day type, e.g. "Higher fat days · 5 a week". With two cards she picks which kind of day it is.', pdf: 'Your daily targets' },
  { k: 'food', label: 'Food focus', desc: 'What to remove, add back or keep low', help: 'One card per topic, like Remove, Dairy or Caffeine.', pdf: 'Your food focus' },
  { k: 'meals', label: 'Meal plan', desc: 'Numbered meals with options, from your recipes', help: 'Each meal gets one or two options from your recipe books. Ingredients come from the recipe.', pdf: 'Nutrition + meal plan' },
  { k: 'found', label: 'Daily foundations', desc: 'Water, steps, sodium, electrolytes', help: 'These show as daily ticks on her Today list.', pdf: 'Your daily foundations' },
  { k: 'habits', label: 'Habits', desc: 'Sleep, morning and evening', help: 'These show as daily ticks on her Today list.', pdf: 'Sleep, morning & evening habits' },
  { k: 'supps', label: 'Supplements', desc: 'Dose, time of day, reason and product link', help: 'Tap when she takes each one. Her Today list groups them by time of day.', pdf: 'Supplements & medications' },
  { k: 'train', label: 'Training', desc: 'Type, how often and notes', help: 'Her workouts still come from her Train calendar. Use this for the rules of the phase.', pdf: 'Training' },
  { k: 'focus', label: 'Your focus', desc: 'The homework for this phase', help: 'One line each. Keep it to 3 or 4. You can pull these into her check-in focus when you review.', pdf: 'Your focus' },
]
export const blockInfo = (k: BlockKind) => BLOCKS.find((b) => b.k === k)!

export const TIMES: [string, string][] = [['m', 'Morning'], ['l', 'Lunch'], ['d', 'Dinner'], ['b', 'Before bed']]
export const TICKABLE: BlockKind[] = ['supps', 'found', 'habits']

export const uid = () => Math.random().toString(36).slice(2, 10)

const c = (t: string, v: string): PCard => ({ t, v })
const STARTER: Record<BlockKind, () => PBlock> = {
  why: () => ({ id: uid(), k: 'why', cards: [c('Why this phase', '')] }),
  targets: () => ({ id: uid(), k: 'targets', cards: [c('Higher fat days · 5 a week', '1,700 kcal · 120g protein · 148g carbs · 70g fat'), c('Higher carb days · 2 a week', '1,900 kcal · 130g protein · 233g carbs · 50g fat')] }),
  food: () => ({ id: uid(), k: 'food', cards: [c('Remove', ''), c('Keep low', '')] }),
  meals: () => ({ id: uid(), k: 'meals', meals: ['Breakfast', 'Lunch', 'Snack', 'Dinner'].map((name) => ({ name, o1: { title: '', ingredients: '' }, o2: null, note: '' })) }),
  found: () => ({ id: uid(), k: 'found', cards: [c('Water', '3L a day'), c('Daily steps', '8,000, building to 10,000'), c('Sodium', '¼ tsp pink salt per meal'), c('Electrolytes', '1 serve daily')] }),
  habits: () => ({ id: uid(), k: 'habits', cards: [c('Sleep', 'Bed and wake times within 30 minutes, weekends too'), c('Morning', 'Morning light within 30 minutes of waking'), c('Evening', 'Screens off 60 minutes before bed')] }),
  supps: () => ({ id: uid(), k: 'supps', supps: [] }),
  train: () => ({ id: uid(), k: 'train', cards: [c('Resistance training', 'As per your program'), c('Walking', '30 minutes, at least 4 days a week')] }),
  focus: () => ({ id: uid(), k: 'focus', cards: [c('', '')] }),
}
export const newBlock = (k: BlockKind) => STARTER[k]()

/** Built-in starting points, alongside any templates you save yourself. */
export const BUILT_IN: { name: string; length: string; make: () => PBlock[] }[] = [
  { name: 'Foundations', length: '2 weeks', make: () => (['meals', 'found', 'habits', 'train', 'supps', 'focus'] as BlockKind[]).map(newBlock) },
  { name: 'Flush', length: '30 days', make: () => [
    { id: uid(), k: 'why', cards: [c('What is actually happening', 'Your liver, adrenals and thyroid are overloaded. We take the pressure off so they can catch up.'), c('Why movement looks different right now', 'Walking, yoga and rest for now. We are teaching your nervous system it is safe.')] },
    { id: uid(), k: 'food', cards: [c('Remove', 'Gluten, soy, corn, dairy where possible, caffeine, diet soda, processed food and added sugar.'), c('Seasonings + condiments', 'Ginger, cayenne, basil, turmeric, lemon, lime and any herbs.'), c('Water', '3 to 4L a day, plus 500ml for every workout.')] },
    { id: uid(), k: 'habits', cards: [c('Morning ritual', 'Dandelion or peppermint tea, plus 30ml apple cider vinegar in water, fasted'), c('Evening ritual', 'Chamomile tea before bed')] },
    newBlock('meals'), newBlock('supps'), newBlock('focus')] },
  { name: 'Hormone Rebuild', length: '60 days', make: () => (['why', 'targets', 'food', 'meals', 'supps', 'train', 'focus'] as BlockKind[]).map(newBlock) },
]

/** Fresh ids so a copied template never shares blocks with the original. */
export const cloneBlocks = (bl: PBlock[]): PBlock[] => JSON.parse(JSON.stringify(bl ?? [])).map((b: PBlock) => ({ ...b, id: uid() }))

/** Everything she can tick today, with a stable key per item. */
export function todayItems(blocks: PBlock[]) {
  const groups: { when: string; items: { key: string; label: string; sub?: string }[] }[] = []
  const supps = blocks.filter((b) => b.k === 'supps').flatMap((b) => b.supps ?? [])
  for (const [t, when] of TIMES) {
    const items = supps.filter((s) => s.times.includes(t) && s.name.trim()).map((s) => ({ key: `s:${t}:${s.name}`, label: s.name }))
    if (items.length) groups.push({ when, items })
  }
  const daily = blocks.filter((b) => b.k === 'found' || b.k === 'habits').flatMap((b) => b.cards ?? []).filter((x) => x.t.trim() || x.v.trim())
  if (daily.length) groups.push({ when: 'Every day', items: daily.map((x) => ({ key: `d:${x.t}:${x.v}`, label: x.t ? `${x.t}: ${x.v}` : x.v })) })
  return groups
}

export const focusOf = (blocks: PBlock[] | null | undefined) => (blocks ?? []).filter((b) => b.k === 'focus').flatMap((b) => b.cards ?? []).map((x) => x.v.trim()).filter(Boolean)

export function dayOf(startsOn: string | null, createdAt: string) {
  const start = new Date((startsOn ?? createdAt.slice(0, 10)) + 'T00:00:00').getTime()
  const t = new Date(); t.setHours(0, 0, 0, 0)
  return Math.floor((t.getTime() - start) / 86400000) + 1
}
