import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from './App'
import { GeminiSetupWindow } from './components/GeminiSetupModal'
import './styles.css'

const setupParam = new URLSearchParams(window.location.search).get('setup')
const setupMode = setupParam === 'onboarding' || setupParam === 'settings' ? setupParam : null

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {setupMode ? <GeminiSetupWindow mode={setupMode} /> : <App />}
  </React.StrictMode>
)
