// Food logging helpers. Product data comes from Open Food Facts (free, open database).

export interface Macros { kcal: number; protein: number; carbs: number; fat: number; fibre: number }
export interface FoodLog extends Macros { id: string; client_id: string; day: string; meal: string; name: string; brand: string | null; barcode: string | null; amount: string | null; created_at: string }
export interface RecipeBook { id: string; coach_id: string; title: string; description: string | null; colour: string; audience_tag: string | null; file_path: string | null; position: number; created_at: string }
export interface Recipe { id: string; book_id: string; title: string; serves: number | null; kcal: number | null; protein: number | null; carbs: number | null; fat: number | null; fibre: number | null; ingredients: string | null; method: string | null; photo_path: string | null; position: number }

/** A product, with nutrition per 100 g (or 100 ml) and its serving size when known. */
export interface Product { name: string; brand: string; barcode: string; per100: Macros; servingGrams: number | null; servingLabel: string }

export const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks']
export const MACROS: { key: keyof Macros; label: string; unit: string; target: string }[] = [
  { key: 'kcal', label: 'Calories', unit: 'kcal', target: 'kcal_target' },
  { key: 'protein', label: 'Protein', unit: 'g', target: 'protein_target' },
  { key: 'carbs', label: 'Carbs', unit: 'g', target: 'carbs_target' },
  { key: 'fat', label: 'Fat', unit: 'g', target: 'fat_target' },
  { key: 'fibre', label: 'Fibre', unit: 'g', target: 'fibre_target' },
]

export const BOOK_COLOURS: Record<string, [string, string]> = {
  petal: ['var(--petal)', 'var(--plum)'],
  plum: ['var(--plum)', '#fff'],
  chocolate: ['var(--chocolate)', 'var(--cream)'],
  beige: ['var(--beige)', 'var(--espresso)'],
}

const OFF = 'https://world.openfoodfacts.org'
const FIELDS = 'code,product_name,product_name_en,brands,nutriments,serving_size,serving_quantity'

const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0)

function toProduct(p: Record<string, unknown>): Product | null {
  const n = (p.nutriments ?? {}) as Record<string, unknown>
  const name = String(p.product_name_en || p.product_name || '').trim()
  if (!name) return null
  let kcal = num(n['energy-kcal_100g'])
  if (!kcal && n['energy_100g']) kcal = num(n['energy_100g']) / 4.184 // kJ to kcal
  const sq = num(p.serving_quantity)
  return {
    name, brand: String(p.brands ?? '').split(',')[0].trim(), barcode: String(p.code ?? ''),
    per100: { kcal, protein: num(n.proteins_100g), carbs: num(n.carbohydrates_100g), fat: num(n.fat_100g), fibre: num(n.fiber_100g) },
    servingGrams: sq > 0 ? sq : null, servingLabel: String(p.serving_size ?? ''),
  }
}

export async function lookupBarcode(code: string): Promise<Product | null> {
  const r = await fetch(`${OFF}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`)
  if (!r.ok) return null
  const j = await r.json()
  return j.status === 1 && j.product ? toProduct({ ...j.product, code }) : null
}

export async function searchFoods(q: string): Promise<Product[]> {
  const r = await fetch(`${OFF}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=20&countries_tags_en=australia&fields=${FIELDS}`)
  if (!r.ok) return []
  const j = await r.json()
  return ((j.products ?? []) as Record<string, unknown>[]).map(toProduct).filter((p): p is Product => Boolean(p))
}

export function scale(per100: Macros, grams: number): Macros {
  const f = grams / 100
  return { kcal: Math.round(per100.kcal * f), protein: round1(per100.protein * f), carbs: round1(per100.carbs * f), fat: round1(per100.fat * f), fibre: round1(per100.fibre * f) }
}
export const round1 = (n: number) => Math.round(n * 10) / 10

export function total(logs: Macros[]): Macros {
  return logs.reduce((a, l) => ({ kcal: a.kcal + Number(l.kcal), protein: a.protein + Number(l.protein), carbs: a.carbs + Number(l.carbs), fat: a.fat + Number(l.fat), fibre: a.fibre + Number(l.fibre) }), { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 })
}
