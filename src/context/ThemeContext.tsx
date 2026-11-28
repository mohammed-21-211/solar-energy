import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import {
  applyTheme, readStoredPreference, resolveTheme, storePreference, systemPrefersDark,
  type ResolvedTheme, type ThemePreference,
} from '../lib/theme'

// ======================================================
// سياق الثيم — يحفظ تفضيل المستخدم ويتابع إعداد الجهاز عند اختيار "تلقائي"
// ======================================================

interface ThemeContextValue {
  preference: ThemePreference
  theme: ResolvedTheme
  setPreference: (pref: ThemePreference) => void
  toggle: () => void
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(readStoredPreference)
  const [prefersDark, setPrefersDark] = useState<boolean>(systemPrefersDark)

  // متابعة تغيّر إعداد الجهاز
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (e: MediaQueryListEvent) => setPrefersDark(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const theme = resolveTheme(preference, prefersDark)

  useEffect(() => { applyTheme(theme) }, [theme])

  const setPreference = (pref: ThemePreference) => {
    setPreferenceState(pref)
    storePreference(pref)
  }

  const toggle = () => setPreference(theme === 'dark' ? 'light' : 'dark')

  return (
    <ThemeContext.Provider value={{ preference, theme, setPreference, toggle }}>
      {children}
    </ThemeContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme يجب استخدامه داخل ThemeProvider')
  return ctx
}
