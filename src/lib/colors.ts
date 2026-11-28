// ======================================================
// حساب الألوان — منطق خالص بلا React
// • قراءة HEX وتحويله إلى RGB/HSL والعكس
// • اشتقاق درجات اللون (50 → 900) للوضعين الفاتح والداكن من لون أساس واحد
// • نسبة التباين (WCAG 2.1) لفحص الهوية التي يختارها مدير الشركة
//
// الدرجات مُعايَرة على هوية R1 (أخضر #1E5B45 وذهبي #F2B53A) فتخرج
// نفس القيم الموجودة في styles/tokens.css تقريباً عند إدخال هذين اللونين.
// ======================================================

export interface Rgb { r: number; g: number; b: number }
export interface Hsl { h: number; s: number; l: number }

export const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] as const
export type Shade = (typeof SHADES)[number]
export type ShadeScale = Record<Shade, Rgb>

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))
const round255 = (n: number) => Math.min(255, Math.max(0, Math.round(n * 255)))

/** هل النص لون HEX صالح بصيغة #RGB أو #RRGGBB؟ */
export function isHexColor(value: string): boolean {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim())
}

/** #1E5B45 ⇒ {r:30,g:91,b:69} · يُرجع null للنص غير الصالح */
export function parseHex(value: string): Rgb | null {
  const v = value.trim()
  if (!isHexColor(v)) return null
  const hex = v.slice(1)
  const full = hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  }
}

export function toHex({ r, g, b }: Rgb): string {
  const part = (n: number) => Math.min(255, Math.max(0, Math.round(n))).toString(16).padStart(2, '0')
  return `#${part(r)}${part(g)}${part(b)}`.toUpperCase()
}

/** "30 91 69" — الصيغة التي تستخدمها متغيرات CSS في tokens.css */
export function rgbTriplet({ r, g, b }: Rgb): string {
  return `${Math.round(r)} ${Math.round(g)} ${Math.round(b)}`
}

export function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255, gn = g / 255, bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return { h: 0, s: 0, l }
  const s = d / (1 - Math.abs(2 * l - 1))
  let h: number
  if (max === rn) h = ((gn - bn) / d) % 6
  else if (max === gn) h = (bn - rn) / d + 2
  else h = (rn - gn) / d + 4
  h *= 60
  if (h < 0) h += 360
  return { h, s, l }
}

export function hslToRgb({ h, s, l }: Hsl): Rgb {
  const sat = clamp01(s)
  const lum = clamp01(l)
  const c = (1 - Math.abs(2 * lum - 1)) * sat
  const hp = ((h % 360) + 360) % 360 / 60
  const x = c * (1 - Math.abs((hp % 2) - 1))
  const [r1, g1, b1] =
    hp < 1 ? [c, x, 0] :
    hp < 2 ? [x, c, 0] :
    hp < 3 ? [0, c, x] :
    hp < 4 ? [0, x, c] :
    hp < 5 ? [x, 0, c] : [c, 0, x]
  const m = lum - c / 2
  return { r: round255(r1 + m), g: round255(g1 + m), b: round255(b1 + m) }
}

// ---------------- التباين (WCAG 2.1) ----------------

function channelLuminance(value: number): number {
  const c = value / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** السطوع النسبي (0 أسود — 1 أبيض) */
export function relativeLuminance({ r, g, b }: Rgb): number {
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b)
}

/** نسبة التباين بين لونين: من 1 (متطابقان) إلى 21 (أسود/أبيض) */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}

/** نسبة التباين مقرّبة لخانة عشرية واحدة (للعرض في الواجهة) */
export function contrastOf(a: string, b: string): number {
  const ca = parseHex(a)
  const cb = parseHex(b)
  if (!ca || !cb) return 0
  return Math.round(contrastRatio(ca, cb) * 10) / 10
}

// ---------------- اشتقاق الدرجات ----------------

// الدرجات الفاتحة (50 → 400): نسبة التدرّج من لون الأساس نحو الأبيض،
// ومعامل التشبّع لكل درجة. النسب مُعايَرة على أخضر R1 فتعيد درجاته نفسها،
// وتبقى متدرّجة بانتظام مهما كان سطوع اللون الذي يختاره المدير.
// الدرجات الداكنة (600 → 900): معامل سطوع نسبةً للأساس.
const LIGHTEST_LIGHTNESS = 0.98

const LIGHT_MODE = {
  lighter: [
    { shade: 50,  t: 0.958, s: 0.60 },
    { shade: 100, t: 0.863, s: 0.64 },
    { shade: 200, t: 0.697, s: 0.62 },
    { shade: 300, t: 0.497, s: 0.58 },
    { shade: 400, t: 0.225, s: 0.77 },
  ],
  darker: [
    { shade: 600, factor: 0.785 },
    { shade: 700, factor: 0.620 },
    { shade: 800, factor: 0.456 },
    { shade: 900, factor: 0.290 },
  ],
} as const

// في الوضع الداكن يُقلب السلّم: 50 أغمق درجة و900 أفتحها،
// والأساس يُرفع سطوعه ليبقى مقروءاً على خلفية داكنة.
const DARK_MODE_LIGHTNESS: Array<{ shade: Shade; l: number }> = [
  { shade: 50,  l: 0.098 },
  { shade: 100, l: 0.141 },
  { shade: 200, l: 0.194 },
  { shade: 300, l: 0.269 },
  { shade: 400, l: 0.376 },
  { shade: 600, l: 0.602 },
  { shade: 700, l: 0.708 },
  { shade: 800, l: 0.820 },
  { shade: 900, l: 0.922 },
]

/** أقل سطوع للأساس في الوضع الداكن حتى يبقى التباين كافياً على الخلفية الداكنة */
const DARK_BASE_MIN_LIGHTNESS = 0.52
/** تشبّع الوضع الداكن أقل قليلاً لتجنّب الألوان الصارخة على الأسود */
const DARK_SATURATION_FACTOR = 0.85

/** لون الأساس (الدرجة 500) في الوضع الداكن */
export function darkBase(base: Rgb): Rgb {
  const { h, s, l } = rgbToHsl(base)
  return hslToRgb({ h, s: s * DARK_SATURATION_FACTOR, l: Math.max(l, DARK_BASE_MIN_LIGHTNESS) })
}

/**
 * يشتق الدرجات العشر من لون أساس واحد.
 * mode = 'light' ⇒ 50 أفتح درجة · mode = 'dark' ⇒ 50 أغمق درجة.
 */
export function shadeScale(baseHex: string, mode: 'light' | 'dark'): ShadeScale | null {
  const base = parseHex(baseHex)
  if (!base) return null

  const scale = {} as ShadeScale

  if (mode === 'light') {
    const { h, s, l } = rgbToHsl(base)
    scale[500] = base
    for (const step of LIGHT_MODE.lighter) {
      // تدرّج من الأساس نحو الأبيض — يبقى مرتباً مع الألوان الفاتحة والداكنة معاً
      const lightness = l + step.t * (LIGHTEST_LIGHTNESS - l)
      scale[step.shade] = hslToRgb({ h, s: s * step.s, l: lightness })
    }
    for (const step of LIGHT_MODE.darker) {
      scale[step.shade] = hslToRgb({ h, s, l: l * step.factor })
    }
    return scale
  }

  const dark = darkBase(base)
  const { h, s } = rgbToHsl(dark)
  scale[500] = dark
  const baseL = rgbToHsl(dark).l
  for (const step of DARK_MODE_LIGHTNESS) {
    // الدرجات فوق 500 يجب أن تبقى أفتح من الأساس والعكس صحيح
    const lightness = step.shade < 500 ? Math.min(step.l, baseL - 0.04) : Math.max(step.l, baseL + 0.04)
    scale[step.shade] = hslToRgb({ h, s, l: clamp01(lightness) })
  }
  return scale
}
