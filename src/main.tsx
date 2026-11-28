import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import ConfigError from './components/ConfigError'
import { missingEnv } from './supabase/client'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {missingEnv.length > 0 ? <ConfigError missing={missingEnv} /> : <App />}
  </StrictMode>,
)
