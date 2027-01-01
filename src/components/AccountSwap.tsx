import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { parkedFor, swap, swapWithLogin } from '../lib/swap'
import { Icon, Modal } from './ui'

function useSwap() {
  const { profile } = useAuth()
  const [busy, setBusy] = useState(false)
  const [login, setLogin] = useState(false)
  const [err, setErr] = useState('')
  async function go() {
    setBusy(true); setErr('')
    try { if (await swap(profile!) === 'login') { setLogin(true); setBusy(false) } }
    catch (e) { setErr((e as Error).message); setBusy(false) }
  }
  return { me: profile!, busy, login, err, go, close: () => setLogin(false) }
}

function SwapLogin({ onClose }: { onClose: () => void }) {
  const { profile } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const which = profile!.role === 'coach' ? 'client' : 'coach'
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    try { await swapWithLogin(profile!, email, password) } catch (x) { setErr((x as Error).message); setBusy(false) }
  }
  return (
    <Modal title={`Your ${which} login`} onClose={onClose}>
      <form className="stack" onSubmit={go}>
        <p style={{ margin: 0 }}>Do this once on this device. After that it's one tap to swap.</p>
        <label className="field">Email<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field">Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {err && <div className="error" role="alert">{err}</div>}
        <button className="btn block" disabled={busy}>{busy ? 'One sec…' : 'Log in and swap'}</button>
      </form>
    </Modal>
  )
}

/** For the coach menu. The login box is separate because the menu slides off screen on a phone. */
export function useCoachSwap() {
  const s = useSwap()
  return {
    button: <>
      <button type="button" className="swap-btn" disabled={s.busy} onClick={s.go}><Icon name="swap" />{s.busy ? 'Swapping…' : 'My client account'}</button>
      {s.err && <div className="error small" role="alert" style={{ margin: '0 14px 10px' }}>{s.err}</div>}
    </>,
    dialog: s.login ? <SwapLogin onClose={s.close} /> : null,
  }
}

/** Navy bar above the client app. Only shows when a coach swapped in on this device. */
export function BackToCoach() {
  const s = useSwap()
  const [mine] = useState(() => Boolean(parkedFor(s.me)))
  if (!mine) return null
  return <>
    <div className="swap-bar">
      <span role={s.err ? 'alert' : undefined}>{s.err || 'Your client account'}</span>
      <button type="button" disabled={s.busy} onClick={s.go}><Icon name="swap" size={18} />{s.busy ? 'Swapping…' : 'Back to coach'}</button>
    </div>
    {s.login && <SwapLogin onClose={s.close} />}
  </>
}
