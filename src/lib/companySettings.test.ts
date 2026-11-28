import { describe, expect, it } from 'vitest'
import { DEFAULT_COMPANY } from '../config/company'
import {
  hasErrors, newItemKey, rowToSettings, settingsToPayload, validateCompanySettings,
  type CompanySettingsRow,
} from './companySettings'

const ORG = '11111111-2222-3333-4444-555555555555'

function row(overrides: Partial<CompanySettingsRow> = {}): Partial<CompanySettingsRow> {
  return { organization_id: ORG, ...overrides }
}

describe('صف القاعدة ⇒ إعدادات الواجهة', () => {
  it('لا صف ⇒ القيم الافتراضية المحايدة', () => {
    expect(rowToSettings(null)).toEqual(DEFAULT_COMPANY)
  })

  it('الحقول التعريفية الفارغة تعود للاحتياطي، وبيانات التواصل لا', () => {
    const s = rowToSettings(row({ name: '  ', tagline: '', phone: '', logo_url: '' }))
    expect(s.name).toBe(DEFAULT_COMPANY.name)
    expect(s.tagline).toBe(DEFAULT_COMPANY.tagline)
    expect(s.about).toBe(DEFAULT_COMPANY.about)
    expect(s.phone).toBe('')
    expect(s.logoUrl).toBe('')
    expect(s.stats).toEqual([])
  })

  it('يقرأ القيم المحفوظة ويشذّب المسافات', () => {
    const s = rowToSettings(row({
      name: ' شمس حلب ', short_name: 'شمس', phone: ' 0944123456 ', whatsapp: '0944123456',
      email: 'info@example.com', website: 'https://example.com', city: 'حلب', governorate: 'حلب',
      primary_color: '#c0392b', accent_color: '#f2b53a',
    }))
    expect(s.name).toBe('شمس حلب')
    expect(s.phone).toBe('0944123456')
    expect(s.primaryColor).toBe('#C0392B')
    expect(s.accentColor).toBe('#F2B53A')
  })

  it('لون محفوظ غير صالح ⇒ اللون الافتراضي', () => {
    const s = rowToSettings(row({ primary_color: 'red', accent_color: '' }))
    expect(s.primaryColor).toBe(DEFAULT_COMPANY.primaryColor)
    expect(s.accentColor).toBe(DEFAULT_COMPANY.accentColor)
  })

  it('يتجاهل عناصر القوائم الناقصة ويعطي مفاتيح فريدة', () => {
    const s = rowToSettings(row({
      solutions: [
        { title: 'سكني', description: 'منازل' },
        { title: '', description: 'بلا عنوان' },
        'نص خاطئ',
        { key: 'agri', title: 'زراعي', description: '' },
      ],
      stats: [{ value: '120', label: 'منظومة' }, { value: '', label: 'ناقص' }],
      social: { facebook: 'https://facebook.com/x', instagram: '', unknown: 'y' },
    }))
    expect(s.solutions.map(x => x.title)).toEqual(['سكني', 'زراعي'])
    expect(new Set(s.solutions.map(x => x.key)).size).toBe(2)
    expect(s.stats).toEqual([{ value: '120', label: 'منظومة' }])
    expect(s.social).toEqual({ facebook: 'https://facebook.com/x', instagram: '', telegram: '' })
  })

  it('قوائم الحلول والخدمات الفارغة تعود للقائمة الافتراضية', () => {
    const s = rowToSettings(row({ solutions: [], services: [] }))
    expect(s.solutions).toEqual(DEFAULT_COMPANY.solutions)
    expect(s.services).toEqual(DEFAULT_COMPANY.services)
  })
})

describe('إعدادات الواجهة ⇒ حمولة القاعدة', () => {
  it('يشذّب ويحذف العناصر الفارغة ويضيف معرّف المؤسسة', () => {
    const payload = settingsToPayload({
      ...DEFAULT_COMPANY,
      name: '  شمس حلب  ',
      primaryColor: '#c0392b',
      phone: ' 0944123456 ',
      stats: [{ value: '120', label: 'منظومة' }, { value: '', label: '' }],
      solutions: [{ key: 'a', title: ' سكني ', description: ' منازل ' }, { key: 'b', title: '  ', description: 'x' }],
    }, ORG)

    expect(payload.organization_id).toBe(ORG)
    expect(payload.name).toBe('شمس حلب')
    expect(payload.primary_color).toBe('#C0392B')
    expect(payload.phone).toBe('0944123456')
    expect(payload.stats).toEqual([{ value: '120', label: 'منظومة' }])
    expect(payload.solutions).toEqual([{ key: 'a', title: 'سكني', description: 'منازل' }])
  })

  it('الذهاب والإياب يحفظ القيم', () => {
    const settings = { ...DEFAULT_COMPANY, name: 'شمس حلب', phone: '0944123456', email: 'a@b.co' }
    const payload = settingsToPayload(settings, ORG)
    const back = rowToSettings(payload as unknown as CompanySettingsRow)
    expect(back.name).toBe('شمس حلب')
    expect(back.phone).toBe('0944123456')
    expect(back.email).toBe('a@b.co')
    expect(back.solutions).toEqual(DEFAULT_COMPANY.solutions)
  })
})

describe('التحقق من الإعدادات', () => {
  it('القيم الافتراضية صالحة', () => {
    expect(hasErrors(validateCompanySettings(DEFAULT_COMPANY))).toBe(false)
  })

  it('اسم الشركة مطلوب', () => {
    expect(validateCompanySettings({ ...DEFAULT_COMPANY, name: 'ش' }).name).toBeTruthy()
  })

  it('الألوان يجب أن تكون HEX', () => {
    const e = validateCompanySettings({ ...DEFAULT_COMPANY, primaryColor: 'أخضر', accentColor: '#12' })
    expect(e.primaryColor).toBeTruthy()
    expect(e.accentColor).toBeTruthy()
  })

  it('الهواتف: الصيغ المحلية والدولية مقبولة والنص مرفوض', () => {
    expect(validateCompanySettings({ ...DEFAULT_COMPANY, phone: '0944123456' }).phone).toBeUndefined()
    expect(validateCompanySettings({ ...DEFAULT_COMPANY, whatsapp: '+963 944 123 456' }).whatsapp).toBeUndefined()
    expect(validateCompanySettings({ ...DEFAULT_COMPANY, phoneAlt: '12' }).phoneAlt).toBeTruthy()
  })

  it('البريد والروابط', () => {
    expect(validateCompanySettings({ ...DEFAULT_COMPANY, email: 'ليس بريداً' }).email).toBeTruthy()
    expect(validateCompanySettings({ ...DEFAULT_COMPANY, website: 'example.com' }).website).toBeTruthy()
    expect(validateCompanySettings({ ...DEFAULT_COMPANY, logoUrl: 'ftp://x/y.png' }).logoUrl).toBeTruthy()
    expect(validateCompanySettings({
      ...DEFAULT_COMPANY,
      social: { facebook: 'facebook.com/x', instagram: '', telegram: '' },
    }).facebook).toBeTruthy()
  })

  it('عناصر القوائم الناقصة', () => {
    expect(validateCompanySettings({
      ...DEFAULT_COMPANY,
      solutions: [{ key: 'a', title: '', description: 'x' }],
    }).solutions).toBeTruthy()
    expect(validateCompanySettings({
      ...DEFAULT_COMPANY,
      stats: [{ value: '120', label: '' }],
    }).stats).toBeTruthy()
  })

  it('مفاتيح العناصر الجديدة فريدة بالبادئة', () => {
    expect(newItemKey('solution')).toMatch(/^solution-/)
  })
})
