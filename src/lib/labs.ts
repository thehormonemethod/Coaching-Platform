// Lab results: the marker list (Australian units and usual ranges) and the maths for range bars.
// Ranges are typical adult female reference ranges; labs differ, so every result keeps its own lo/hi.

export interface LabTest { id: string; client_id: string; tested_on: string; lab: string | null; summary: string | null; shared: boolean; pdf_path: string | null; created_at: string }
export interface LabResult { test_id: string; marker: string; panel: string; unit: string | null; value: number; lo: number | null; hi: number | null }
export interface LabNote { client_id: string; marker: string; note: string; updated_at: string }

export interface MarkerDef { name: string; panel: string; unit: string; lo: number | null; hi: number | null }

export const STANDARD_PANELS = ['Iron', 'Thyroid', 'Hormones', 'Vitamins', 'Metabolic', 'Lipids', 'Blood count'] as const
export const DUTCH_PANELS = ['DUTCH · Estrogens', 'DUTCH · Estrogen metabolism', 'DUTCH · Progesterone', 'DUTCH · Androgens', 'DUTCH · Cortisol', 'DUTCH · Melatonin', 'DUTCH · Endocrine disruptors', 'DUTCH · Creatinine'] as const
export const PANELS = [...STANDARD_PANELS, ...DUTCH_PANELS, 'Other'] as const
export type LabKind = 'standard' | 'dutch'
export const isDutchPanel = (p: string) => p.startsWith('DUTCH')

const M = (panel: string, list: [string, string, number | null, number | null][]): MarkerDef[] => list.map(([name, unit, lo, hi]) => ({ name, panel, unit, lo, hi }))

export const MARKERS: MarkerDef[] = [
  ...M('Iron', [['Ferritin', 'µg/L', 30, 200], ['Haemoglobin', 'g/L', 120, 160], ['Serum iron', 'µmol/L', 10, 30], ['Transferrin saturation', '%', 15, 45], ['Transferrin', 'g/L', 2, 3.6]]),
  ...M('Thyroid', [['TSH', 'mIU/L', 0.5, 4], ['Free T4', 'pmol/L', 10, 20], ['Free T3', 'pmol/L', 3.5, 6.5], ['Thyroid peroxidase antibodies', 'IU/mL', 0, 35], ['Thyroglobulin antibodies', 'IU/mL', 0, 4], ['Reverse T3', 'pmol/L', 0.14, 0.54]]),
  ...M('Hormones', [['Oestradiol', 'pmol/L', 100, 1500], ['Progesterone (day 21)', 'nmol/L', 25, 80], ['Testosterone', 'nmol/L', 0.2, 1.8], ['Free testosterone', 'pmol/L', 3, 33], ['SHBG', 'nmol/L', 30, 110], ['DHEA-S', 'µmol/L', 1.5, 10], ['FSH', 'IU/L', 2, 12], ['LH', 'IU/L', 2, 12], ['Prolactin', 'mIU/L', 70, 500], ['Cortisol (morning)', 'nmol/L', 140, 690], ['AMH', 'pmol/L', 4, 50]]),
  ...M('Vitamins', [['Vitamin D', 'nmol/L', 50, 150], ['Vitamin B12', 'pmol/L', 150, 700], ['Active B12', 'pmol/L', 35, 150], ['Folate', 'nmol/L', 10, 45], ['Zinc', 'µmol/L', 10, 18], ['Magnesium', 'mmol/L', 0.7, 1.1]]),
  ...M('Metabolic', [['Fasting glucose', 'mmol/L', 3.6, 5.4], ['Fasting insulin', 'mIU/L', 2, 10], ['HbA1c', '%', 4, 5.7], ['hs-CRP', 'mg/L', 0, 3], ['ALT', 'U/L', 5, 35], ['GGT', 'U/L', 5, 35], ['eGFR', 'mL/min', 90, 120]]),
  ...M('Lipids', [['Total cholesterol', 'mmol/L', 3, 5.5], ['LDL cholesterol', 'mmol/L', 1, 3], ['HDL cholesterol', 'mmol/L', 1.2, 3], ['Triglycerides', 'mmol/L', 0.5, 1.7]]),
  ...M('Blood count', [['White cell count', '×10⁹/L', 4, 11], ['Platelets', '×10⁹/L', 150, 400], ['MCV', 'fL', 80, 100]]),
  // DUTCH and other dried urine hormone tests (ranges from the lab's report, change them if her lab differs)
  ...M('DUTCH · Estrogens', [['Estradiol (E2)', 'µg/gCR', 0.4, 1.8], ['Estrone (E1)', 'µg/gCR', 1.2, 5.5], ['Estriol (E3)', 'µg/gCR', 0.3, 2.1], ['Estrogen Quotient - E3/[E2+E1]', 'ratio', 0.25, null]]),
  ...M('DUTCH · Estrogen metabolism', [['2-OH Estradiol', 'µg/gCR', 0.1, 0.75], ['2-OH Estrone', 'µg/gCR', 0.2, 2.6], ['4-OH Estradiol', 'µg/gCR', 0.03, 0.4], ['4-OH Estrone', 'µg/gCR', 0.05, 0.8], ['16-OH Estrone', 'µg/gCR', 0.1, 1.1], ['2-OH(E1+E2)/16-OHE1', 'ratio', 1.2, 5.6], ['2-MeOH Estradiol', 'µg/gCR', 0.02, 0.12], ['2-MeOH Estrone', 'µg/gCR', 0.05, 0.75], ['2-MeOH E1/2-OH E1', 'ratio', 0.1, 0.6], ['4-MeOH Estradiol', 'µg/gCR', 0.0, 0.05], ['4-MeOH Estrone', 'µg/gCR', 0.0, 0.05], ['4-MeOH E2/4-OH E2', 'ratio', 0.04, 0.5], ['4-MeOH E1/4-OH E1', 'ratio', 0.02, 0.3]]),
  ...M('DUTCH · Progesterone', [['Pregnanediol', 'µg/gCR', 100.0, 1650.0], ['Allopregnanolone', 'µg/gCR', 1.2, 15.5], ['Allopregnanediol', 'µg/gCR', 4.0, 78.0], ['3a-Dihydroprogesterone', 'µg/gCR', 0.5, 5.0], ['20a-Dihydroprogesterone', 'µg/gCR', 1.0, 12.0], ['Deoxycorticosterone', 'µg/gCR', 0.5, 2.5], ['Corticosterone', 'µg/gCR', 2.0, 12.0], ['Pregnanediol/Estradiol', 'ratio', 100.0, 2000.0]]),
  ...M('DUTCH · Androgens', [['DHEA', 'µg/gCR', 15.0, 135.0], ['DHEA-S (urine)', 'µg/gCR', 200.0, 4000.0], ['Androstenedione', 'µg/gCR', 3.0, 14.5], ['Androsterone', 'µg/gCR', 150.0, 1000.0], ['Etiocholanolone', 'µg/gCR', 250.0, 1100.0], ['Testosterone (TT)', 'µg/gCR', 0.95, 5.5], ['Epi-Testosterone', 'µg/gCR', 1.3, 7.0], ['DiHydroxyTestosterone (DHT)', 'µg/gCR', 0.25, 2.5], ['5a-Androstanediol', 'µg/gCR', 2.5, 15.0], ['5a-Reductase Activity (Androst/Etioch)', 'ratio', 0.6, 2.2], ['Testosterone/Epi-Testosterone', 'ratio', 0.4, 5.5]]),
  ...M('DUTCH · Cortisol', [['Cortisol, AM #1', 'µg/gCR', 7.0, 45.0], ['Cortisol, AM #2', 'µg/gCR', 11.0, 90.0], ['Cortisol, Afternoon', 'µg/gCR', 4.0, 30.9], ['Cortisol, Evening', 'µg/gCR', 1.0, 18.72], ['Total 24hr Cortisol', 'µg/gCR', 39.26, 200.0], ['Tetrahydrocortisol (THF)', 'µg/gCR', 160.0, 600.0], ["DHEA Prod'n (DHEA+Androst+Etioch)", 'µg/gCR', 500.0, 3000.0], ['Metabolised Cortisol (THF + THE)', 'µg/gCR', 700.0, 1700.0], ['Total 24hr Cortisone', 'µg/gCR', 130.5, 488.35], ['Total Cortisol/Cortisone', 'ratio', 0.2, 1.0], ['Tetrahydrocortisone (THE)', 'µg/gCR', 400.0, 1450.0], ['11b-HSD-Index (THF/THE)', 'ratio', 0.59, 1.42], ['Cortisone, AM #1', 'µg/gCR', 20.0, 120.0], ['Cortisone, AM #2', 'µg/gCR', 35.0, 185.0], ['Cortisone, Afternoon', 'µg/gCR', 20.0, 100.0], ['Cortisone, Evening', 'µg/gCR', 7.0, 55.0]]),
  ...M('DUTCH · Melatonin', [['Melatonin, AM #1', 'µg/gCR', 10.0, 70.0], ['Melatonin, AM #2', 'µg/gCR', 4.0, 50.0], ['Melatonin, Afternoon', 'µg/gCR', 0.5, 6.0], ['Melatonin, Evening', 'µg/gCR', 0.8, 15.0]]),
  ...M('DUTCH · Endocrine disruptors', [['Bisphenol A (BPA)', 'µg/gCR', 0.0, 4.0], ['Polyfluoroalkyl Substances (PFAS)', 'µg/gCR', 0.0, 0.7], ['Perfluorooctanoic Acid (PFOA)', 'µg/gCR', 0.0, 0.1], ['Perfluorooctane Sulphonic Acid (PFOS)', 'µg/gCR', 0.0, 0.6], ['Aluminium', 'µg/gCR', 0.0, 14.0], ['Arsenic', 'µg/gCR', 0.0, 26.5], ['Cadmium', 'µg/gCR', 0.0, 0.6], ['Chromium', 'µg/gCR', 0.0, 4.6], ['Lead', 'µg/gCR', 0.0, 38.6], ['Mercury', 'µg/gCR', 0.0, 17.9], ['Nickel', 'µg/gCR', 0.0, 1.23]]),
  ...M('DUTCH · Creatinine', [['Creatinine, Urine Pooled', 'mg/ml', 0.3, 2.2], ['Creatinine, 1st Morning', 'mg/ml', 0.3, 2.2], ['Creatinine, 2nd Morning', 'mg/ml', 0.3, 2.2], ['Creatinine, Urine Afternoon', 'mg/ml', 0.3, 2.2], ['Creatinine, Urine Evening', 'mg/ml', 0.3, 2.2]]),
]

export const markerDef = (name: string) => MARKERS.find((m) => m.name.toLowerCase() === name.trim().toLowerCase())

export const fmt = (n: number) => (Math.round(n * 100) / 100).toString()

export interface MarkerSeries { marker: string; panel: string; unit: string; lo: number | null; hi: number | null; points: { day: string; value: number }[] }

/** Group every result for one client into a series per marker, oldest first. */
export function seriesOf(tests: LabTest[], results: LabResult[]): MarkerSeries[] {
  const day = Object.fromEntries(tests.map((t) => [t.id, t.tested_on]))
  const by: Record<string, MarkerSeries> = {}
  for (const r of results) {
    if (!day[r.test_id]) continue
    const s = (by[r.marker] ??= { marker: r.marker, panel: r.panel, unit: r.unit ?? '', lo: r.lo, hi: r.hi, points: [] })
    s.points.push({ day: day[r.test_id], value: Number(r.value) })
  }
  for (const s of Object.values(by)) {
    s.points.sort((a, b) => a.day.localeCompare(b.day))
    // The newest result's range wins (labs change ranges).
    const newest = results.filter((r) => r.marker === s.marker).sort((a, b) => (day[b.test_id] ?? '').localeCompare(day[a.test_id] ?? ''))[0]
    if (newest) { s.lo = newest.lo; s.hi = newest.hi; s.unit = newest.unit ?? s.unit; s.panel = newest.panel }
  }
  const order = (p: string) => { const i = (PANELS as readonly string[]).indexOf(p); return i < 0 ? 99 : i }
  const mIdx = (n: string) => { const i = MARKERS.findIndex((m) => m.name === n); return i < 0 ? 999 : i }
  return Object.values(by).sort((a, b) => order(a.panel) - order(b.panel) || mIdx(a.marker) - mIdx(b.marker) || a.marker.localeCompare(b.marker))
}

export type LabState = 'Low' | 'Just low' | 'In range, low end' | 'In range' | 'In range, high end' | 'Just high' | 'High' | 'No range'

export function stateOf(v: number, lo: number | null, hi: number | null): LabState {
  if (lo == null && hi == null) return 'No range'
  const l = lo ?? -Infinity, h = hi ?? Infinity
  const span = isFinite(h - l) ? h - l : Math.abs(isFinite(h) ? h : l) || 1
  const near = span * 0.08
  if (v < l) return l - v <= near ? 'Just low' : 'Low'
  if (v > h) return v - h <= near ? 'Just high' : 'High'
  if (isFinite(l) && v - l < span * 0.15 && l > 0) return 'In range, low end'
  if (isFinite(h) && h - v < span * 0.1) return 'In range, high end'
  return 'In range'
}

export const isOk = (s: LabState) => s.startsWith('In range') || s === 'No range'

/** Positions (0 to 100) for the range bar: the usual range band, this result and last result. */
export function barOf(s: MarkerSeries) {
  const vals = s.points.map((p) => p.value)
  const lo = s.lo ?? Math.min(...vals), hi = s.hi ?? Math.max(...vals)
  const span = hi - lo || Math.abs(hi) || 1
  const minV = Math.min(lo, ...vals) - span * 0.25, maxV = Math.max(hi, ...vals) + span * 0.25
  const pct = (x: number) => Math.max(2, Math.min(98, ((x - minV) / (maxV - minV)) * 100))
  const last = vals[vals.length - 1], prev = vals.length > 1 ? vals[vals.length - 2] : null
  return { bandL: s.lo == null ? 0 : pct(lo), bandR: s.hi == null ? 100 : pct(hi), now: pct(last), was: prev == null ? null : pct(prev) }
}
