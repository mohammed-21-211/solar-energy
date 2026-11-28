// ======================================================
// هوية الألوان — تطبيق لون الشركة على متغيرات CSS وفحص تباينه
//
// المدير يختار لونين فقط (أساسي + تمييز) وتُشتق منهما درجات 50→900
// للوضعين الفاتح والداكن (lib/colors.ts)، فتتغيّر كل الواجهة دون تعديل مكوّن واحد.
//
// التطبيق عبر عنصر <style> واحد بمحدّدات أعلى تخصيصاً من tokens.css:
//   html:root (فاتح) · html.dark:root (داكن) · .on-night (الأقسام الداكنة دائماً)
// ======================================================

import { SHADES, contrastRatio, parseHex, rgbTriplet, shadeScale, type Rgb } from './colors'

export const STYLE_ELEMENT_ID = 'shams-brand-colors'

/** ألوان الأسطح والنصوص الثابتة في tokens.css — مراجع فحص التباين */
export const SURFACES = {
  light: { surface: '#FFFFFF', bg: '#F7F7F4', fg: '#16201B' },
  dark:  { surface: '#17201C', bg: '#0F1613', fg: '#E8EFEA' },
} as const

/** الحد الأدنى للتباين (WCAG 2.1 AA للنص العادي) */
export const AA_MIN = 4.5

export interface ContrastCheck {
  key: string
  label: string
  ratio: number
  passes: boolean
}

function ratio(a: Rgb | undefined, hex: string): number {
  const b = parseHex(hex)
  if (!a || !b) return 0
  return Math.round(contrastRatio(a, b) * 10) / 10
}

/**
 * يفحص الأزواج التي تُستخدم فعلاً في الواجهة:
 * الأزرار الأساسية والنصوص والروابط في الوضعين، والتعبئة الذهبية مع نص داكن.
 */
export function checkBrandContrast(primaryHex: string, accentHex: string): ContrastCheck[] {
  const light = shadeScale(primaryHex, 'light')
  const dark = shadeScale(primaryHex, 'dark')
  const accent = parseHex(accentHex) ?? undefined

  return [
    {
      key: 'primary-button-light',
      label: 'الأزرار الأساسية (الوضع الفاتح)',
      ratio: ratio(light?.[500], SURFACES.light.surface),
      passes: ratio(light?.[500], SURFACES.light.surface) >= AA_MIN,
    },
    {
      key: 'primary-text-light',
      label: 'النصوص والروابط الأساسية (الوضع الفاتح)',
      ratio: ratio(light?.[600], SURFACES.light.surface),
      passes: ratio(light?.[600], SURFACES.light.surface) >= AA_MIN,
    },
    {
      key: 'primary-button-dark',
      label: 'الأزرار الأساسية (الوضع الداكن)',
      ratio: ratio(dark?.[500], SURFACES.dark.surface),
      passes: ratio(dark?.[500], SURFACES.dark.surface) >= AA_MIN,
    },
    {
      key: 'primary-text-dark',
      label: 'النصوص والروابط الأساسية (الوضع الداكن)',
      ratio: ratio(dark?.[600], SURFACES.dark.surface),
      passes: ratio(dark?.[600], SURFACES.dark.surface) >= AA_MIN,
    },
    {
      key: 'accent-fill',
      label: 'التعبئة الذهبية مع نص داكن (الوضعان)',
      ratio: ratio(accent, SURFACES.light.fg),
      passes: ratio(accent, SURFACES.light.fg) >= AA_MIN,
    },
  ]
}

/** هل كل أزواج التباين ضمن AA؟ */
export function brandContrastPasses(primaryHex: string, accentHex: string): boolean {
  return checkBrandContrast(primaryHex, accentHex).every(c => c.passes)
}

function varsBlock(primaryHex: string, accentHex: string, mode: 'light' | 'dark'): string {
  const primary = shadeScale(primaryHex, mode)
  const accent = shadeScale(accentHex, mode)
  if (!primary || !accent) return ''
  const lines: string[] = []
  for (const shade of SHADES) {
    lines.push(`--c-primary-${shade}:${rgbTriplet(primary[shade])}`)
    lines.push(`--c-accent-${shade}:${rgbTriplet(accent[shade])}`)
  }
  return lines.join(';')
}

/** نص CSS الكامل لهوية الشركة (مكشوف للاختبارات) */
export function brandCss(primaryHex: string, accentHex: string): string {
  const light = varsBlock(primaryHex, accentHex, 'light')
  const dark = varsBlock(primaryHex, accentHex, 'dark')
  if (!light || !dark) return ''
  return [
    `html:root{${light}}`,
    `html.dark:root{${dark}}`,
    // الأقسام الداكنة دائماً (التذييل، لوحات الدخول) تبقى على درجات الوضع الفاتح
    `html .on-night,html.dark .on-night{${light}}`,
  ].join('\n')
}

/**
 * يطبّق ألوان الشركة على الصفحة. لونان غير صالحين ⇒ يُزال التخصيص
 * وتعود درجات tokens.css الافتراضية.
 */
export function applyBrandColors(
  primaryHex: string,
  accentHex: string,
  doc: Document = document,
): void {
  const css = brandCss(primaryHex, accentHex)
  const existing = doc.getElementById(STYLE_ELEMENT_ID)

  if (!css) {
    existing?.remove()
    return
  }

  const style = existing ?? doc.createElement('style')
  style.id = STYLE_ELEMENT_ID
  style.textContent = css
  // آخر عنصر في <head> ليأتي بعد أوراق الأنماط
  doc.head.appendChild(style)

  // لون شريط المتصفح على الجوال
  const themeColor = doc.querySelector('meta[name="theme-color"]')
  if (themeColor) themeColor.setAttribute('content', primaryHex)
}

/** يحدّث أيقونة المتصفح عند ضبطها في الإعدادات */
export function applyFavicon(url: string, doc: Document = document): void {
  const href = url.trim()
  if (!href) return
  const link = doc.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if (!link) return
  link.setAttribute('href', href)
  link.removeAttribute('type')
}

/** عنوان التبويب: «اسم الشركة | الوصف المختصر» */
export function applyDocumentTitle(name: string, tagline: string, doc: Document = document): void {
  const title = [name.trim(), tagline.trim()].filter(Boolean).join(' | ')
  if (title) doc.title = title
}
