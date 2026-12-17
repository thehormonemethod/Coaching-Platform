import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useLoad } from '../lib/data'
import { addDays, isoDay, nice } from '../lib/dates'
import { MACROS, MEALS, total, type FoodLog, type RecipeBook } from '../lib/food'
import { Icon, Loading } from '../components/ui'
import { FoodAdd } from '../components/FoodAdd'
import { BookCover, BookView } from '../components/RecipeBooks'

export default function Food() {
  const { profile: p } = useAuth()
  const [day, setDay] = useState(isoDay())
  const { data, reload } = useLoad(async () => {
    const [logs, recent, books] = await Promise.all([
      supabase.from('food_logs').select('*').eq('client_id', p!.id).eq('day', day).order('created_at'),
      supabase.from('food_logs').select('*').eq('client_id', p!.id).order('created_at', { ascending: false }).limit(60),
      supabase.from('recipe_books').select('*').order('position').order('created_at'),
    ])
    const seen = new Set<string>()
    const uniq = ((recent.data ?? []) as FoodLog[]).filter((r) => { const k = r.name + r.amount; if (seen.has(k)) return false; seen.add(k); return true }).slice(0, 15)
    return { logs: (logs.data ?? []) as FoodLog[], recent: uniq, books: (books.data ?? []) as RecipeBook[] }
  }, [day])
  const [adding, setAdding] = useState('')
  const [book, setBook] = useState<RecipeBook | null>(null)
  if (!data || !p) return <Loading />
  const t = total(data.logs)
  const targets = MACROS.filter((m) => (p as unknown as Record<string, number | null>)[m.target])
  const isToday = day === isoDay()

  async function remove(l: FoodLog) { await supabase.from('food_logs').delete().eq('id', l.id); reload() }

  return (
    <>
      <div><p className="kicker">Food</p><h1 style={{ fontSize: 34, marginTop: 6 }}>Nourish <em className="accent">yourself</em></h1></div>

      {(p.track_food || targets.length > 0) && (
        <div className="card tight stack" style={{ gap: 12 }}>
          <div className="between">
            <button className="iconbtn" aria-label="Previous day" onClick={() => setDay(isoDay(addDays(new Date(day + 'T12:00:00'), -1)))}><Icon name="back" /></button>
            <b>{isToday ? 'Today' : nice(day + 'T12:00:00', { weekday: 'long', day: 'numeric', month: 'short' })}</b>
            <button className="iconbtn" aria-label="Next day" disabled={isToday} onClick={() => setDay(isoDay(addDays(new Date(day + 'T12:00:00'), 1)))} style={{ transform: 'scaleX(-1)' }}><Icon name="back" /></button>
          </div>
          {targets.map((m) => {
            const goal = Number((p as unknown as Record<string, number>)[m.target])
            const have = t[m.key]
            const pct = Math.min(100, (have / goal) * 100)
            return (
              <div key={m.key}>
                <div className="between small"><b>{m.label}</b><span>{Math.round(have)} / {goal} {m.unit}</span></div>
                <div style={{ height: 8, background: 'var(--blush)', borderRadius: 99, marginTop: 4 }}><div style={{ width: `${pct}%`, height: '100%', background: m.key === 'fibre' ? 'var(--chocolate)' : 'var(--berry)', borderRadius: 99 }} /></div>
              </div>
            )
          })}
        </div>
      )}

      {p.track_food && MEALS.map((meal) => {
        const items = data.logs.filter((l) => l.meal === meal)
        return (
          <div key={meal} className="card tight">
            <div className="between"><h2>{meal}</h2><span className="small muted">{items.length ? `${Math.round(total(items).kcal)} kcal` : ''}</span></div>
            {items.map((l) => (
              <div key={l.id} className="item" style={{ padding: '10px 0' }}>
                <span style={{ flex: 1, minWidth: 0 }}>{l.name}<br /><span className="small muted">{[l.amount, `${Math.round(l.kcal)} kcal`, `${l.protein} g protein`].filter(Boolean).join(' · ')}</span></span>
                <button className="iconbtn" aria-label={`Remove ${l.name}`} onClick={() => remove(l)}><Icon name="x" size={18} /></button>
              </div>
            ))}
            <button className="btn quiet sm" style={{ marginTop: 8 }} onClick={() => setAdding(meal)}><Icon name="plus" size={16} />Add food</button>
          </div>
        )
      })}

      <div>
        <h2 style={{ marginBottom: 10 }}>Recipe books</h2>
        {data.books.length === 0 ? <div className="card tight small muted">Sammie's recipe books will show up here.</div> : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>{data.books.map((b) => <BookCover key={b.id} b={b} small onClick={() => setBook(b)} />)}</div>
        )}
      </div>

      {adding && <FoodAdd clientId={p.id} day={day} meal={adding} recent={data.recent} onClose={() => setAdding('')} onAdded={reload} />}
      {book && <BookView b={book} onClose={() => setBook(null)} />}
    </>
  )
}
