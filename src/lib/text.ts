// توحيد الحروف العربية للبحث (أ/إ/آ → ا، ة → ه، ى → ي) وإزالة التشكيل
export function normalizeArabic(s: string): string {
  return s
    .toLowerCase()
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim()
}
