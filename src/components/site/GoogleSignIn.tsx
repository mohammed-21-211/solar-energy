import { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { isGoogleAuthEnabled } from '../../lib/oauth'

// ======================================================
// زر «المتابعة بحساب Google» + فاصل «أو»
// لا يظهر شيء إن لم يكن المزوّد مفعّلاً في Supabase
// ======================================================

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="w-5 h-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}

interface GoogleSignInProps {
  /** المسار الداخلي الذي يعود إليه المستخدم بعد الدخول */
  next: string
  label?: string
}

export default function GoogleSignIn({ next, label = 'المتابعة بحساب Google' }: GoogleSignInProps) {
  const { signInWithGoogle } = useAuth()
  const [enabled, setEnabled] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    isGoogleAuthEnabled().then(v => { if (alive) setEnabled(v) })
    return () => { alive = false }
  }, [])

  if (!enabled) return null

  const handleClick = async () => {
    setError(null)
    setLoading(true)
    const { error } = await signInWithGoogle(next)
    // عند النجاح يغادر المتصفح الصفحة إلى Google؛ نعيد الزر فقط عند الخطأ
    if (error) {
      setLoading(false)
      setError('تعذّر فتح صفحة Google. حاول مرة أخرى.')
    }
  }

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={handleClick}
        disabled={loading}
        className="w-full h-12 inline-flex items-center justify-center gap-3 rounded-lg border border-line bg-surface text-fg font-bold text-sm transition-colors hover:bg-neutral-100 disabled:opacity-60 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
      >
        <GoogleMark />
        <span>{loading ? 'جاري التحويل إلى Google...' : label}</span>
      </button>
      {error && <p role="alert" className="text-sm text-danger-600">{error}</p>}
      <div className="flex items-center gap-3 text-xs text-neutral-500" aria-hidden>
        <span className="h-px flex-1 bg-line" />
        أو بالبريد الإلكتروني
        <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  )
}
