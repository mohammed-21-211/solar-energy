import { describe, expect, it } from 'vitest'
import {
  SHADES, contrastRatio, contrastOf, isHexColor, parseHex, relativeLuminance,
  rgbToHsl, hslToRgb, rgbTriplet, shadeScale, toHex, darkBase,
} from './colors'

describe('قراءة HEX', () => {
  it('يقبل #RRGGBB و#RGB ويرفض ما عداهما', () => {
    expect(isHexColor('#1E5B45')).toBe(true)
    expect(isHexColor('#1e5b45')).toBe(true)
    expect(isHexColor('#abc')).toBe(true)
    expect(isHexColor(' #1E5B45 ')).toBe(true)
    expect(isHexColor('1E5B45')).toBe(false)
    expect(isHexColor('#12345')).toBe(false)
    expect(isHexColor('rgb(1,2,3)')).toBe(false)
    expect(parseHex('أخضر')).toBeNull()
  })

  it('يحوّل ذهاباً وإياباً', () => {
    expect(parseHex('#1E5B45')).toEqual({ r: 30, g: 91, b: 69 })
    expect(parseHex('#FFF')).toEqual({ r: 255, g: 255, b: 255 })
    expect(toHex({ r: 30, g: 91, b: 69 })).toBe('#1E5B45')
    expect(rgbTriplet({ r: 30, g: 91, b: 69 })).toBe('30 91 69')
  })
})

describe('HSL', () => {
  it('الذهاب والإياب يحفظ اللون', () => {
    for (const hex of ['#1E5B45', '#F2B53A', '#FFFFFF', '#000000', '#7F7F7F', '#C0392B']) {
      const rgb = parseHex(hex)!
      const back = hslToRgb(rgbToHsl(rgb))
      expect(Math.abs(back.r - rgb.r)).toBeLessThanOrEqual(1)
      expect(Math.abs(back.g - rgb.g)).toBeLessThanOrEqual(1)
      expect(Math.abs(back.b - rgb.b)).toBeLessThanOrEqual(1)
    }
  })

  it('الرمادي بلا تشبّع', () => {
    expect(rgbToHsl({ r: 128, g: 128, b: 128 }).s).toBe(0)
  })
})

describe('التباين (WCAG)', () => {
  it('القيم المعروفة', () => {
    const white = parseHex('#FFFFFF')!
    const black = parseHex('#000000')!
    expect(relativeLuminance(white)).toBeCloseTo(1, 3)
    expect(relativeLuminance(black)).toBeCloseTo(0, 3)
    expect(contrastRatio(white, black)).toBeCloseTo(21, 1)
    expect(contrastRatio(white, white)).toBeCloseTo(1, 3)
  })

  it('ألوان هوية R1 الموثقة في خطة التصميم', () => {
    // أبيض على الأخضر الأساسي ≈ 7.96 · الذهبي مع نص داكن ≈ 9.1
    expect(contrastOf('#1E5B45', '#FFFFFF')).toBeGreaterThanOrEqual(7.5)
    expect(contrastOf('#F2B53A', '#16201B')).toBeGreaterThanOrEqual(8.5)
    // الذهبي كنص على أبيض ممنوع (2.3)
    expect(contrastOf('#F2B53A', '#FFFFFF')).toBeLessThan(3)
  })

  it('لون غير صالح ⇒ صفر', () => {
    expect(contrastOf('أزرق', '#FFFFFF')).toBe(0)
  })
})

describe('اشتقاق الدرجات', () => {
  it('يرفض اللون غير الصالح', () => {
    expect(shadeScale('نص', 'light')).toBeNull()
  })

  it('الوضع الفاتح: الدرجة 500 هي لون الأساس والسطوع متنازل', () => {
    const scale = shadeScale('#1E5B45', 'light')!
    expect(toHex(scale[500])).toBe('#1E5B45')
    const lightness = SHADES.map(s => rgbToHsl(scale[s]).l)
    for (let i = 1; i < lightness.length; i++) {
      expect(lightness[i]).toBeLessThan(lightness[i - 1])
    }
  })

  it('الوضع الداكن: السلّم مقلوب والأساس أفتح من الأصل الداكن', () => {
    const scale = shadeScale('#1E5B45', 'dark')!
    const lightness = SHADES.map(s => rgbToHsl(scale[s]).l)
    for (let i = 1; i < lightness.length; i++) {
      expect(lightness[i]).toBeGreaterThan(lightness[i - 1])
    }
    expect(rgbToHsl(scale[500]).l).toBeGreaterThan(rgbToHsl(parseHex('#1E5B45')!).l)
  })

  it('يبقى متدرّجاً مع لون أساس فاتح (الذهبي)', () => {
    for (const mode of ['light', 'dark'] as const) {
      const scale = shadeScale('#F2B53A', mode)!
      const lightness = SHADES.map(s => rgbToHsl(scale[s]).l)
      for (let i = 1; i < lightness.length; i++) {
        if (mode === 'light') expect(lightness[i]).toBeLessThan(lightness[i - 1])
        else expect(lightness[i]).toBeGreaterThan(lightness[i - 1])
      }
    }
  })

  it('الدرجات المشتقّة من أخضر R1 قريبة من قيم tokens.css', () => {
    const scale = shadeScale('#1E5B45', 'light')!
    const expected: Record<number, string> = {
      100: '#D6EADF', 300: '#7DB89A', 400: '#3F8F6A', 600: '#174836', 900: '#081B14',
    }
    for (const [shade, hex] of Object.entries(expected)) {
      const got = scale[Number(shade) as 100]
      const want = parseHex(hex)!
      // فرق بصري غير ملحوظ (≤ 12 لكل قناة)
      expect(Math.abs(got.r - want.r)).toBeLessThanOrEqual(12)
      expect(Math.abs(got.g - want.g)).toBeLessThanOrEqual(12)
      expect(Math.abs(got.b - want.b)).toBeLessThanOrEqual(12)
    }
  })

  it('أساس الوضع الداكن يرفع سطوع الألوان الغامقة ولا يغيّر الفاتحة', () => {
    expect(rgbToHsl(darkBase(parseHex('#0A2F22')!)).l).toBeGreaterThanOrEqual(0.5)
    const gold = parseHex('#F2B53A')!
    expect(rgbToHsl(darkBase(gold)).l).toBeCloseTo(rgbToHsl(gold).l, 2)
  })
})
