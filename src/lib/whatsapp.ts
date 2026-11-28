// ======================================================
// روابط واتساب — دالة واحدة تُستخدم في كل الموقع
// (الزر العائم، صفحة المنتج، نتيجة الحاسبة، صفحة التواصل)
// ======================================================

// الأرقام الهندية والفارسية ⇒ أرقام لاتينية
const DIGIT_MAP: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
}

/** رمز الدولة الافتراضي للأرقام المحلية (سوريا) */
export const DEFAULT_COUNTRY_CODE = '963'

/**
 * يحوّل رقماً مكتوباً بأي صيغة إلى الصيغة الدولية التي يقبلها wa.me (أرقام فقط بدون +).
 * أمثلة: "+963 944 123 456" ⇒ "963944123456" · "0944123456" ⇒ "963944123456"
 *        "00963944123456" ⇒ "963944123456" · "٠٩٤٤١٢٣٤٥٦" ⇒ "963944123456"
 * يُرجع سلسلة فارغة إن لم يكن الرقم صالحاً.
 */
export function normalizePhone(raw: string | null | undefined, countryCode = DEFAULT_COUNTRY_CODE): string {
  if (!raw) return ''
  const latin = raw.replace(/[٠-٩۰-۹]/g, d => DIGIT_MAP[d] ?? d)
  let digits = latin.replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('00')) digits = digits.slice(2)
  else if (digits.startsWith('0')) digits = countryCode + digits.slice(1)
  // أقصر رقم دولي معقول 8 خانات، وأطوله 15 (E.164)
  if (digits.length < 8 || digits.length > 15) return ''
  return digits
}

/** رابط محادثة واتساب مع رسالة جاهزة. يُرجع null إن لم يكن الرقم صالحاً. */
export function whatsappUrl(phone: string | null | undefined, message?: string): string | null {
  const number = normalizePhone(phone)
  if (!number) return null
  const text = message?.trim()
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}

/** رابط اتصال هاتفي tel: */
export function telUrl(phone: string | null | undefined): string | null {
  const number = normalizePhone(phone)
  return number ? `tel:+${number}` : null
}
