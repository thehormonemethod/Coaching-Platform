import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './styles.css'
import App from './App.tsx'
import { viewAs } from './lib/viewAs'

registerSW({ immediate: true })
if (viewAs) document.documentElement.classList.add('viewing-as')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
