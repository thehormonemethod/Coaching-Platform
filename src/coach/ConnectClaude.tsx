import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { callFn } from '../lib/supabase'
import { useLoad } from '../lib/data'
import { ago, nice } from '../lib/dates'
import { Loading } from '../components/ui'

const ASK = ['client_id', 'redirect_uri', 'response_type', 'code_challenge', 'code_challenge_method', 'resource', 'scope', 'state']

/** Claude sends the coach here to approve the connector. Shown after the normal login. */
export default function ConnectClaude() {
  const [ask] = useState(() => { const q = new URLSearchParams(window.location.search); return Object.fromEntries(ASK.filter((k) => q.has(k)).map((k) => [k, q.get(k)!])) })
  const framed = window.top !== window.self // never let another site put this button inside its own page
  const [state, setState] = useState<'checking' | 'ready' | 'busy' | 'stopped'>('checking')
  const [err, setErr] = useState('')
  const stop = (e: unknown) => { setErr((e as Error).message); setState('stopped') }
  useEffect(() => {
    if (framed) return stop(new Error('Open this page in its own tab.'))
    callFn('claude', { action: 'check', ask }).then(() => setState('ready')).catch(stop)
  }, [ask, framed])
  async function answer(action: 'approve' | 'decline') {
    setState('busy')
    try { window.location.assign((await callFn<{ url: string }>('claude', { action, ask })).url) } catch (e) { stop(e) }
  }
  return (
    <div className="center-page">
      <div className="card stack" style={{ width: 'min(460px, 100%)', padding: 32 }}>
        <div style={{ textAlign: 'center' }}><p className="kicker">The Hormone Method</p><h1 style={{ marginTop: 10 }}>Connect <em className="accent">Claude</em></h1></div>
        {state === 'checking' ? <Loading /> : state === 'stopped' ? <><div className="error">{err}</div><Link className="btn ghost block" to="/">Back to my dashboard</Link></> : <>
          <div><b>Claude will be able to read</b>
            <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}><li>Your clients' names and the check-ins and weigh-ins they send</li><li>Your written replies and the focus you set</li></ul></div>
          <div><b>Claude won't be able to</b>
            <ul style={{ margin: '6px 0 0', paddingLeft: 20 }}><li>Send, change or tick off anything</li><li>See photos, contact details, messages, protocols or labs</li></ul></div>
          <div className="soft small">This shares your clients' health information with Claude when you ask about them. Only carry on if you just pressed Connect in your own Claude account.</div>
          <button className="btn block" disabled={state === 'busy'} onClick={() => answer('approve')}>{state === 'busy' ? 'One sec…' : 'Connect Claude'}</button>
          <button className="btn ghost block" disabled={state === 'busy'} onClick={() => answer('decline')}>Not now</button>
          <p className="small muted" style={{ margin: 0, textAlign: 'center' }}>You'll go back to claude.ai. You can disconnect any time in Settings.</p>
        </>}
      </div>
    </div>
  )
}

/** The Claude card in Settings. */
export function ClaudeCard() {
  const { data, error, reload } = useLoad(() => callFn<{ url: string; links: { id: string; resource: string; connected_at: string; last_used_at: string | null }[] }>('claude', { action: 'status' }))
  const [msg, setMsg] = useState('')
  async function off() { try { await callFn('claude', { action: 'disconnect' }); setMsg('Claude is disconnected.'); reload() } catch (e) { setMsg((e as Error).message) } }
  async function copy() { try { await navigator.clipboard.writeText(data!.url); setMsg('Copied') } catch { setMsg('Press and hold the address to copy it.') } }
  return (
    <div className="card stack"><h2>Claude</h2>
      <p style={{ margin: 0 }} className="small">Let Claude read your clients' check-ins so it can help you draft replies. It can only look. It can't send or change anything.</p>
      {error ? <div className="soft small">{error}</div> : !data ? <Loading /> : data.links.length ? <>
        {data.links.map((l) => <div key={l.id} className="notice">Connected {nice(l.connected_at)} · {l.last_used_at ? `last used ${ago(l.last_used_at).toLowerCase()}` : 'not used yet'}{l.resource !== data.url && <><br /><span className="small">On {new URL(l.resource).host}</span></>}</div>)}
        <button className="btn ghost" style={{ alignSelf: 'flex-start' }} onClick={off}>Disconnect Claude</button>
      </> : <>
        <p style={{ margin: 0 }} className="small">In Claude, open Settings, then Connectors, and add a custom connector with this address:</p>
        <div className="row" style={{ flexWrap: 'wrap' }}><code className="soft small" style={{ flex: '1 1 240px', overflowWrap: 'anywhere' }}>{data.url}</code><button className="btn ghost sm" onClick={copy}>Copy</button></div>
      </>}
      {msg && <span className="small" role="status">{msg}</span>}
    </div>
  )
}
