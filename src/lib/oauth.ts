// ======================================================
// تسجيل الدخول بحساب Google (OAuth عبر Supabase Auth)
//
// الزر يظهر فقط إن كان مزوّد Google مفعّلاً في مشروع Supabase:
// نقرأ إعدادات Auth العامة (GET /auth/v1/settings) مرة واحدة لكل جلسة تصفح.
// بعد الموافقة في Google يعود المستخدم إلى /login?next=<المسار> فيكمل التطبيق التحويل.
// ======================================================

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

let googleEnabledPromise: Promise<boolean> | null = null

/** هل مزوّد Google مفعّل في Supabase Auth؟ (يُخزَّن الناتج طوال الجلسة) */
export function isGoogleAuthEnabled(): Promise<boolean> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return Promise.resolve(false)
  googleEnabledPromise ??= fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY } })
    .then(r => (r.ok ? r.json() : null))
    .then((s: { external?: { google?: boolean } } | null) => s?.external?.google === true)
    .catch(() => false)
  return googleEnabledPromise
}

/** عنوان العودة من Google: صفحة الدخول مع وجهة داخلية آمنة */
export function oauthRedirectUrl(origin: string, next: string): string {
  const url = new URL('/login', origin)
  if (next && next !== '/') url.searchParams.set('next', next)
  return url.toString()
}

/**
 * رسالة خطأ عربية من عنوان العودة (?error=...&error_description=... أو في الـ hash).
 * null إن لم يكن هناك خطأ.
 */
export function oauthErrorFromUrl(search: string, hash: string): string | null {
  const params = new URLSearchParams(search)
  const hashParams = new URLSearchParams(hash.replace(/^#/, ''))
  const error = params.get('error') ?? hashParams.get('error')
  if (!error) return null
  const description = (params.get('error_description') ?? hashParams.get('error_description') ?? '').toLowerCase()
  if (error === 'access_denied' && !description.includes('provider')) return 'أُلغي تسجيل الدخول بحساب Google.'
  if (description.includes('provider is not enabled')) return 'تسجيل الدخول بحساب Google غير مفعّل حالياً.'
  if (description.includes('email')) return 'تعذّر الحصول على البريد الإلكتروني من حساب Google.'
  return 'تعذّر تسجيل الدخول بحساب Google. حاول مرة أخرى.'
}
