import { useState } from 'react'
import { useLoad } from '../lib/data'
import { CATEGORIES, loadResources, ResourceCard, ResourceEditor, ResourceViewer, type Resource } from '../components/Resources'
import { Empty, Loading } from '../components/ui'

export default function ResourcesPage() {
  const { data, reload } = useLoad(loadResources)
  const [cat, setCat] = useState('All')
  const [edit, setEdit] = useState<Partial<Resource> | null>(null)
  const [view, setView] = useState<Resource | null>(null)
  if (!data) return <Loading />
  const list = data.filter((r) => cat === 'All' || r.category === cat)
  return (
    <div className="wrap">
      <div className="between">
        <div><p className="kicker">Learn</p><h1 style={{ marginTop: 6 }}>Resource <em className="accent">library</em></h1></div>
        <button className="btn" onClick={() => setEdit({})}>+ Add resource</button>
      </div>
      <nav className="tabs" aria-label="Categories">{['All', ...CATEGORIES].map((c) => <a key={c} href="#" className={cat === c ? 'active' : ''} onClick={(e) => { e.preventDefault(); setCat(c) }}>{c}</a>)}</nav>
      {list.length === 0 ? <div className="card"><Empty>Add app tutorials and the videos you teach from. Clients see them in their Library tab.</Empty></div> : (
        <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
          {list.map((r) => <ResourceCard key={r.id} r={r} onOpen={() => setView(r)} />)}
        </div>
      )}
      {view && <ResourceViewer r={view} onClose={() => setView(null)} onEdit={() => { setEdit(view); setView(null) }} />}
      {edit && <ResourceEditor r={edit} onClose={() => { setEdit(null); reload() }} />}
    </div>
  )
}
