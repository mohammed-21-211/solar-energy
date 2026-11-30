// ======================================================
// تحصين وجهة إعادة التوجيه بعد تسجيل الدخول
// تُقبل مسارات داخلية فقط؛ أي شيء آخر (رابط خارجي، //host، /\host، javascript:) يعود إلى الجذر.
// ======================================================
export function safeRedirectPath(value: unknown, fallback = '/'): string {
  if (typeof value !== 'string') return fallback
  // يجب أن يبدأ بـ "/" واحدة، ولا يحتوي محارف تحكم أو "\" (بعض المتصفحات تعاملها كـ "/")
  // eslint-disable-next-line no-control-regex
  if (!value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f]/.test(value)) return fallback
  try {
    const u = new URL(value, 'https://placeholder.invalid')
    if (u.origin !== 'https://placeholder.invalid') return fallback
  } catch {
    return fallback
  }
  return value
}
