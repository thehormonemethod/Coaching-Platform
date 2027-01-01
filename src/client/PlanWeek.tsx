import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { forTags, viewAs } from '../lib/viewAs'
import { useLoad } from '../lib/data'
import { addDays, isoDay, nice } from '../lib/dates'
import { MACROS, PLAN_MEALS, recipeMacros, targetsFor, total, type PlanItem, type Recipe } from '../lib/food'
import { Empty, Icon, Loading, Modal } from '../components/ui'
import { RecipeView } from '../components/RecipeBooks'

/** Monday of the week that holds this date. */
function mondayOf(d: Date) { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x }

/** Plan my week: pick Sammie's recipes for each meal, with a running total against the day's targets. */
export default function PlanWeek() {
  const { profile: p } = useAuth()
  const [weekOf, setWeekOf] = useState(() => mondayOf(new Date()))
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => isoDay(addDays(weekOf, i))), [weekOf])
  const [day, setDay] = useState(() => isoDay())
  const { data, reload } = useLoad(async () => {
    const [items, recipes, training] = await Promise.all([
      supabase.from('meal_plan_items').select('*').eq('client_id', p!.id).gte('day', days[0]).lte('day', days[6]).order('created_at'),
      supabase.from('recipes').select('*').order('title'),
      supabase.from('workout_days').select('on_date').eq('client_id', p!.id).gte('on_date', days[0]).lte('on_date', days[6]),
    ])
    const books = viewAs && new Set(forTags(((await supabase.from('recipe_books').select('id, audience_tag')).data ?? []) as { id: string; audience_tag: string | null }[], p!.tags).map((b) => b.id))
    return {
      items: (items.data ?? []) as PlanItem[],
      recipes: ((recipes.data ?? []) as Recipe[]).filter((r) => !books || books.has(r.book_id)),
      training: new Set(((training.data ?? []) as { on_date: string }[]).map((x) => x.on_date)),
    }
  }, [days[0]])
  const [picking, setPicking] = useState('')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Recipe | null>(null)
  const [copied, setCopied] = useState('')
  if (!data || !p) return <Loading />

  const sel = days.includes(day) ? day : days[0]
  const byId = new Map(data.recipes.map((r) => [r.id, r]))
  const dayItems = data.items.filter((i) => i.day === sel && byId.has(i.recipe_id))
  const sum = total(dayItems.map((i) => recipeMacros(byId.get(i.recipe_id)!, i.servings)))
  const rest = !data.training.has(sel)
  const targets = targetsFor(p, rest)
  const planned = (d: string) => data.items.filter((i) => i.day === d).length

  async function add(meal: string, r: Recipe) {
    await supabase.from('meal_plan_items').insert({ client_id: p!.id, day: sel, meal, recipe_id: r.id, servings: 1 })
    setPicking(''); setQ(''); reload()
  }
  async function remove(i: PlanItem) { await supabase.from('meal_plan_items').delete().eq('id', i.id); reload() }
  async function serves(i: PlanItem, n: number) { if (n < 0.5 || n > 6) return; await supabase.from('meal_plan_items').update({ servings: n }).eq('id', i.id); reload() }
  async function copyToNext() {
    const next = isoDay(addDays(new Date(sel + 'T12:00:00'), 1))
    if (!dayItems.length) return
    await supabase.from('meal_plan_items').insert(dayItems.map((i) => ({ client_id: p!.id, day: next, meal: i.meal, recipe_id: i.recipe_id, servings: i.servings })))
    setCopied(`Copied to ${nice(next + 'T12:00:00', { weekday: 'long' })}`); setTimeout(() => setCopied(''), 2500)
    if (days.includes(next)) setDay(next); else { setWeekOf(addDays(weekOf, 7)); setDay(next) }
    reload()
  }

  const choices = (meal: string) => {
    const fits = data.recipes.filter((r) => !(r.meals?.length) || r.meals.includes(meal))
    const needle = q.trim().toLowerCase()
    return needle ? fits.filter((r) => r.title.toLowerCase().includes(needle) || (r.tags ?? []).some((t) => t.toLowerCase().includes(needle))) : fits
  }

  return (
    <>
      <div className="between">
        <div><p className="kicker">Food</p><h1 style={{ fontSize: 34, marginTop: 6 }}>Plan my <em className="accent">week</em></h1></div>
        <Link to="/food" className="btn ghost sm">Done</Link>
      </div>

      <div className="card tight stack" style={{ gap: 10 }}>
        <div className="between">
          <button className="iconbtn" aria-label="Previous week" onClick={() => { const w = addDays(weekOf, -7); setWeekOf(w); setDay(isoDay(w)) }}><Icon name="back" /></button>
          <b>{nice(days[0] + 'T12:00:00', { day: 'numeric', month: 'short' })} to {nice(days[6] + 'T12:00:00', { day: 'numeric', month: 'short' })}</b>
          <button className="iconbtn" aria-label="Next week" style={{ transform: 'scaleX(-1)' }} onClick={() => { const w = addDays(weekOf, 7); setWeekOf(w); setDay(isoDay(w)) }}><Icon name="back" /></button>
        </div>
        <div className="week-days">
          {days.map((d) => (
            <button key={d} className={d === sel ? 'on' : ''} aria-pressed={d === sel} onClick={() => setDay(d)}>
              <span className="small">{nice(d + 'T12:00:00', { weekday: 'short' })}</span>
              <b>{Number(d.slice(8))}</b>
              <span className={'dot' + (planned(d) ? ' on' : '')} />
            </button>
          ))}
        </div>
      </div>

      <div className="card tight stack" style={{ gap: 10 }}>
        <div className="between"><b>{nice(sel + 'T12:00:00', { weekday: 'long', day: 'numeric', month: 'short' })}</b><span className="pill">{rest ? 'Rest day' : 'Training day'}</span></div>
        {Object.keys(targets).length === 0
          ? <div className="small muted">{Math.round(sum.kcal)} kcal · {sum.protein} g protein · {sum.fibre} g fibre planned</div>
          : MACROS.filter((m) => targets[m.key]).map((m) => {
            const goal = targets[m.key]!; const have = sum[m.key]
            return (
              <div key={m.key}>
                <div className="between small"><b>{m.label}</b><span>{Math.round(have)} / {goal} {m.unit}</span></div>
                <div className="bar"><div style={{ width: `${Math.min(100, (have / goal) * 100)}%`, background: m.key === 'fibre' ? 'var(--chocolate)' : undefined }} /></div>
              </div>
            )
          })}
      </div>

      {PLAN_MEALS.map((meal) => {
        const items = dayItems.filter((i) => i.meal === meal)
        return (
          <div key={meal} className="card tight">
            <div className="between"><h2>{meal}</h2><span className="small muted">{items.length ? `${Math.round(total(items.map((i) => recipeMacros(byId.get(i.recipe_id)!, i.servings))).kcal)} kcal` : ''}</span></div>
            {items.map((i) => {
              const r = byId.get(i.recipe_id)!
              const m = recipeMacros(r, i.servings)
              return (
                <div key={i.id} className="item" style={{ padding: '10px 0', flexWrap: 'wrap' }}>
                  <button className="rowbtn" style={{ flex: 1, minWidth: 0 }} onClick={() => setOpen(r)}>
                    <b>{r.title}</b><br /><span className="small muted">{Math.round(m.kcal)} kcal · {m.protein} g protein · {m.fibre} g fibre</span>
                  </button>
                  <span className="row" style={{ gap: 2, flex: 'none' }} aria-label="Serves">
                    <button className="iconbtn" aria-label="Fewer serves" onClick={() => serves(i, Number(i.servings) - 0.5)}>−</button>
                    <span className="small" style={{ minWidth: 34, textAlign: 'center' }}>{Number(i.servings)}×</span>
                    <button className="iconbtn" aria-label="More serves" onClick={() => serves(i, Number(i.servings) + 0.5)}>+</button>
                  </span>
                  <button className="iconbtn" aria-label={`Remove ${r.title}`} onClick={() => remove(i)}><Icon name="x" size={18} /></button>
                </div>
              )
            })}
            <button className="btn quiet sm" style={{ marginTop: 8 }} onClick={() => { setQ(''); setPicking(meal) }}><Icon name="plus" size={16} />Add a recipe</button>
          </div>
        )
      })}

      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn ghost" disabled={!dayItems.length} onClick={copyToNext}>Copy this day to the next day</button>
        {copied && <span className="small" style={{ color: 'var(--plum)', fontWeight: 600 }}>{copied}</span>}
      </div>

      {picking && (
        <Modal title={`Add to ${picking.toLowerCase()}`} onClose={() => setPicking('')}>
          <input type="search" placeholder="Search recipes" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search recipes" />
          {choices(picking).length === 0 ? <Empty>No recipes for {picking.toLowerCase()} yet</Empty> : (
            <div className="list">{choices(picking).map((r) => (
              <button key={r.id} className="item" onClick={() => add(picking, r)}>
                <span style={{ flex: 1 }}><b>{r.title}</b><br /><span className="small muted">{[r.minutes ? `${r.minutes} min` : '', r.kcal ? `${r.kcal} kcal` : '', r.protein ? `${r.protein} g protein` : '', r.fibre ? `${r.fibre} g fibre` : ''].filter(Boolean).join(' · ')}</span></span>
                <Icon name="plus" size={18} />
              </button>
            ))}</div>
          )}
        </Modal>
      )}
      {open && <Modal title={open.title} onClose={() => setOpen(null)}><RecipeView r={open} clientId={p.id} /></Modal>}
    </>
  )
}
