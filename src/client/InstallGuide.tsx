import { useEffect, useState } from 'react'
import { isInstalled, isIos } from '../lib/push'
import { viewAs } from '../lib/viewAs'

// A friendly first-time guide to putting the app on the phone's Home Screen.
// Shows on a phone browser until it's installed or she taps "Maybe later".

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
const KEY = 'install-guide-later'

const ShareIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12" /><path d="M8 7l4-4 4 4" /><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" /></svg>
)
const PlusIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M12 8v8M8 12h8" /></svg>
)
const DotsIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg>
)

export default function InstallGuide({ force = false, onClose }: { force?: boolean; onClose?: () => void }) {
  const phone = /iphone|ipad|ipod|android/i.test(navigator.userAgent)
  const [show, setShow] = useState(() => force || (phone && !viewAs && !isInstalled() && !localStorage.getItem(KEY)))
  const [step, setStep] = useState(0)
  const [prompt, setPrompt] = useState<InstallEvent | null>(null)
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setPrompt(e as InstallEvent) }
    window.addEventListener('beforeinstallprompt', h)
    return () => window.removeEventListener('beforeinstallprompt', h)
  }, [])
  if (!show) return null
  const close = () => { if (!force) localStorage.setItem(KEY, '1'); setShow(false); onClose?.() }
  const ios = isIos()
  const notSafari = ios && /crios|fxios|edgios/i.test(navigator.userAgent)

  const steps = ios
    ? [
        { icon: <ShareIcon />, title: 'Tap the Share button', body: notSafari ? 'First open this page in Safari. Then tap the Share button, the square with the arrow pointing up.' : 'It\u2019s the square with the arrow pointing up, at the bottom of Safari (or the top on iPad).' },
        { icon: <PlusIcon />, title: 'Tap \u201cAdd to Home Screen\u201d', body: 'Scroll down the list a little if you can\u2019t see it straight away.' },
        { icon: <span style={{ font: '600 15px var(--sans)' }}>Add</span>, title: 'Tap \u201cAdd\u201d', body: 'The Hormone Method appears on your Home Screen. Open it from there from now on.' },
      ]
    : [
        { icon: <DotsIcon />, title: 'Tap the menu', body: 'The three dots at the top right of Chrome.' },
        { icon: <PlusIcon />, title: 'Tap \u201cAdd to Home screen\u201d', body: 'It may say \u201cInstall app\u201d instead.' },
        { icon: <span style={{ font: '600 15px var(--sans)' }}>Add</span>, title: 'Tap \u201cInstall\u201d or \u201cAdd\u201d', body: 'The Hormone Method appears on your Home Screen. Open it from there from now on.' },
      ]
  const s = steps[step]

  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-labelledby="install-title" style={{ alignItems: 'flex-end' }}>
      <div className="modal install-guide">
        <p className="kicker">Welcome in 🤎</p>
        <h2 id="install-title" style={{ fontFamily: 'var(--serif)', fontWeight: 400, fontSize: 28, margin: '6px 0 4px' }}>Pop me on your <em className="accent">Home Screen</em></h2>
        <p className="small muted" style={{ margin: 0 }}>It works like a normal app, and you'll get reminders and messages from me.</p>

        {prompt && !ios ? (
          <button className="btn block" style={{ marginTop: 20 }} onClick={async () => { await prompt.prompt(); const r = await prompt.userChoice; if (r.outcome === 'accepted') close() }}>Add to my Home Screen</button>
        ) : (
          <>
            <div className="install-step">
              <div className="install-ic">{s.icon}</div>
              <div><div className="small muted">Step {step + 1} of {steps.length}</div><b>{s.title}</b><p className="small" style={{ margin: '4px 0 0' }}>{s.body}</p></div>
            </div>
            <div className="install-dots" aria-hidden="true">{steps.map((_, i) => <i key={i} className={i === step ? 'on' : ''} />)}</div>
            <div className="row" style={{ gap: 8, marginTop: 16 }}>
              {step > 0 && <button className="btn ghost" onClick={() => setStep(step - 1)}>Back</button>}
              {step < steps.length - 1 ? <button className="btn" style={{ flex: 1 }} onClick={() => setStep(step + 1)}>Next</button> : <button className="btn" style={{ flex: 1 }} onClick={close}>Done</button>}
            </div>
            {ios && step === 0 && !notSafari && <div className="install-arrow" aria-hidden="true">↓</div>}
          </>
        )}
        <button className="linkbtn small" style={{ marginTop: 12, alignSelf: 'center' }} onClick={close}>{force ? 'Close' : 'Maybe later'}</button>
      </div>
    </div>
  )
}
