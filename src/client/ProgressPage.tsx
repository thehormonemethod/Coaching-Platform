import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { metricSummary, useLoad } from '../lib/data'
import { isoDay } from '../lib/dates'
import { ProgressChart } from '../components/ProgressChart'
import { AppraisalProgressCard } from './AppraisalPage'
import ProgressPhotos from '../components/ProgressPhotos'

/** Weight, measurements and photos in one place, opened from the My progress button on Home. */
export default function ProgressPage() {
  const { profile } = useAuth()
  const p = profile!
  const { data: metrics, reload } = useLoad(() => metricSummary(p.id))
  const [w, setW] = useState('')
  const [err, setErr] = useState('')
  async function logWeight(e: React.FormEvent) {
    e.preventDefault(); const v = parseFloat(w.replace(',', '.')); if (!v) return
    setErr('')
    const { error } = await supabase.from('metric_entries').insert({ client_id: p.id, metric: 'weight', value: v, unit: 'kg', measured_on: isoDay() })
    if (error) return setErr(error.message)
    setW(''); reload()
  }
  return (
    <>
      <div>
        <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, fontWeight: 600, textDecoration: 'none' }}>‹ Home</Link>
        <h1 style={{ fontSize: 34 }}>Your <em className="accent">progress</em></h1>
        <p className="small muted" style={{ margin: '6px 0 0' }}>Only you and Sammie can see this.</p>
      </div>
      <div className="card tight">
        <h2 style={{ marginBottom: 6 }}>Weight and measurements</h2>
        {metrics && <ProgressChart compact metrics={metrics} empty="Your numbers show up here after your first weigh-in." />}
        <form className="row" style={{ marginTop: 14 }} onSubmit={logWeight}>
          <label className="hide" htmlFor="w">Today's weight in kilos</label>
          <input id="w" inputMode="decimal" placeholder="Today's weight (kg)" value={w} onChange={(e) => setW(e.target.value)} />
          <button className="btn">Log</button>
        </form>
        {err && <p className="error" style={{ margin: '8px 0 0' }}>{err}</p>}
      </div>
      <AppraisalProgressCard />
      <ProgressPhotos clientId={p.id} />
    </>
  )
}
