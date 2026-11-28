import { describe, expect, it, beforeEach } from 'vitest'
import {
  AA_MIN, STYLE_ELEMENT_ID, applyBrandColors, applyDocumentTitle, applyFavicon,
  brandContrastPasses, brandCss, checkBrandContrast,
} from './brand'

describe('فحص تباين الهوية', () => {
  it('ألوان R1 الافتراضية مطابقة لـ AA في الوضعين', () => {
    const checks = checkBrandContrast('#1E5B45', '#F2B53A')
    expect(checks).toHaveLength(5)
    for (const c of checks) {
      expect(c.ratio).toBeGreaterThanOrEqual(AA_MIN)
      expect(c.passes).toBe(true)
    }
    expect(brandContrastPasses('#1E5B45', '#F2B53A')).toBe(true)
  })

  it('لون أساسي فاتح جداً يرسب في أزرار الوضع الفاتح', () => {
    const checks = checkBrandContrast('#9BE3C4', '#F2B53A')
    const button = checks.find(c => c.key === 'primary-button-light')!
    expect(button.passes).toBe(false)
    expect(brandContrastPasses('#9BE3C4', '#F2B53A')).toBe(false)
  })

  it('لون تمييز غامق يرسب مع النص الداكن', () => {
    const accent = checkBrandContrast('#1E5B45', '#4A2D00').find(c => c.key === 'accent-fill')!
    expect(accent.passes).toBe(false)
  })
})

describe('تطبيق الألوان على الصفحة', () => {
  beforeEach(() => {
    document.getElementById(STYLE_ELEMENT_ID)?.remove()
    document.head.innerHTML = ''
  })

  it('ينشئ عنصر style واحداً يغطي الوضعين والأقسام الداكنة', () => {
    applyBrandColors('#1E5B45', '#F2B53A')
    const style = document.getElementById(STYLE_ELEMENT_ID)
    expect(style).not.toBeNull()
    const css = style!.textContent!
    expect(css).toContain('html:root{')
    expect(css).toContain('html.dark:root{')
    expect(css).toContain('.on-night')
    expect(css).toContain('--c-primary-500:30 91 69')
    expect(css).toContain('--c-accent-500:')

    // إعادة التطبيق تحدّث نفس العنصر ولا تكرّره
    applyBrandColors('#C0392B', '#F2B53A')
    expect(document.querySelectorAll(`#${STYLE_ELEMENT_ID}`)).toHaveLength(1)
    expect(document.getElementById(STYLE_ELEMENT_ID)!.textContent).toContain('--c-primary-500:192 57 43')
  })

  it('لون غير صالح ⇒ يُزال التخصيص وتعود درجات tokens.css', () => {
    applyBrandColors('#1E5B45', '#F2B53A')
    applyBrandColors('أخضر', '#F2B53A')
    expect(document.getElementById(STYLE_ELEMENT_ID)).toBeNull()
    expect(brandCss('أخضر', '#F2B53A')).toBe('')
  })

  it('يحدّث لون شريط المتصفح', () => {
    const meta = document.createElement('meta')
    meta.setAttribute('name', 'theme-color')
    meta.setAttribute('content', '#000000')
    document.head.appendChild(meta)
    applyBrandColors('#1E5B45', '#F2B53A')
    expect(meta.getAttribute('content')).toBe('#1E5B45')
  })
})

describe('الأيقونة وعنوان التبويب', () => {
  beforeEach(() => { document.head.innerHTML = '' })

  it('الأيقونة تُحدَّث فقط عند ضبط رابط', () => {
    const link = document.createElement('link')
    link.setAttribute('rel', 'icon')
    link.setAttribute('href', '/favicon.svg')
    document.head.appendChild(link)

    applyFavicon('   ')
    expect(link.getAttribute('href')).toBe('/favicon.svg')

    applyFavicon('https://cdn.example.com/logo.png')
    expect(link.getAttribute('href')).toBe('https://cdn.example.com/logo.png')
  })

  it('عنوان التبويب يجمع الاسم والوصف المختصر', () => {
    applyDocumentTitle('شمس حلب', 'حلول الطاقة الشمسية')
    expect(document.title).toBe('شمس حلب | حلول الطاقة الشمسية')
    applyDocumentTitle('شمس حلب', '')
    expect(document.title).toBe('شمس حلب')
  })
})
