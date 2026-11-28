import { describe, expect, it } from 'vitest'
import { normalizePhone, telUrl, whatsappUrl } from './whatsapp'
import { formatShippingAddress, validateDelivery, EMPTY_DELIVERY } from './checkout'
import { emailError, newPasswordErrors, validateRegister, MIN_PASSWORD } from './authValidation'
import { productSpecs, stockState } from './product'
import { resultMessage } from './calculatorMessage'
import { calculateSystem } from './solar'
import { DEFAULT_COMPANY, fullAddress, hasContactInfo } from '../config/company'
import { DEFAULT_FILTER, isFilterActive } from '../hooks/useProducts'

describe('normalizePhone', () => {
  it.each([
    ['+963 944 123 456', '963944123456'],
    ['0944123456', '963944123456'],
    ['00963944123456', '963944123456'],
    ['٠٩٤٤١٢٣٤٥٦', '963944123456'],
    ['(0944) 123-456', '963944123456'],
  ])('%s ⇒ %s', (raw, expected) => {
    expect(normalizePhone(raw)).toBe(expected)
  })

  it('يرفض القيم الفارغة والقصيرة جداً والطويلة جداً', () => {
    expect(normalizePhone('')).toBe('')
    expect(normalizePhone(null)).toBe('')
    expect(normalizePhone('123')).toBe('')
    expect(normalizePhone('1234567890123456')).toBe('')
    expect(normalizePhone('abc')).toBe('')
  })
})

describe('whatsappUrl', () => {
  it('يبني رابط wa.me مع رسالة مُرمَّزة', () => {
    expect(whatsappUrl('0944123456', 'مرحباً & أهلاً')).toBe(
      `https://wa.me/963944123456?text=${encodeURIComponent('مرحباً & أهلاً')}`,
    )
  })
  it('بدون رسالة لا يضيف text', () => {
    expect(whatsappUrl('+963944123456')).toBe('https://wa.me/963944123456')
  })
  it('رقم غير مضبوط ⇒ null (فلا يظهر أي زر واتساب)', () => {
    expect(whatsappUrl('')).toBeNull()
    expect(whatsappUrl(undefined, 'نص')).toBeNull()
  })
  it('telUrl', () => {
    expect(telUrl('0944123456')).toBe('tel:+963944123456')
    expect(telUrl('')).toBeNull()
  })
})

describe('إعدادات الشركة الافتراضية', () => {
  it('لا بيانات تواصل وهمية في القيم الافتراضية', () => {
    // البيئة في الاختبارات لا تحتوي VITE_COMPANY_* ⇒ كل حقول التواصل فارغة
    expect(DEFAULT_COMPANY.phone).toBe('')
    expect(DEFAULT_COMPANY.whatsapp).toBe('')
    expect(DEFAULT_COMPANY.email).toBe('')
    expect(Object.values(DEFAULT_COMPANY.social).every(v => v === '')).toBe(true)
    expect(hasContactInfo(DEFAULT_COMPANY)).toBe(false)
  })
  it('لا أرقام إنجاز افتراضية', () => {
    expect(DEFAULT_COMPANY.stats).toEqual([])
  })
  it('fullAddress يتجاهل الأجزاء الفارغة', () => {
    expect(fullAddress({ ...DEFAULT_COMPANY, address: 'شارع بغداد', city: '', governorate: 'دمشق' })).toBe('شارع بغداد، دمشق')
    expect(fullAddress(DEFAULT_COMPANY)).toBe('')
  })
})

describe('validateDelivery', () => {
  it('النموذج الفارغ: أخطاء في المحافظة والعنوان والهاتف فقط', () => {
    const e = validateDelivery(EMPTY_DELIVERY)
    expect(Object.keys(e).sort()).toEqual(['address', 'governorate', 'phone'])
  })
  it('يرفض رقماً غير صالح ويقبل الصحيح', () => {
    const base = { governorate: 'حمص', address: 'الوعر، شارع 8', phone: '12', notes: '' }
    expect(validateDelivery(base).phone).toBeDefined()
    expect(validateDelivery({ ...base, phone: '0944 123 456' })).toEqual({})
  })
  it('formatShippingAddress يدمج المحافظة والعنوان', () => {
    expect(formatShippingAddress({ governorate: 'حلب', address: '  الفرقان  ', phone: '', notes: '' })).toBe('حلب — الفرقان')
  })
})

describe('التحقق من المصادقة', () => {
  it('emailError', () => {
    expect(emailError('')).toBeDefined()
    expect(emailError('abc')).toBeDefined()
    expect(emailError(' a@b.co ')).toBeUndefined()
  })
  it('newPasswordErrors', () => {
    expect(newPasswordErrors('short', 'short').password).toBeDefined()
    expect(newPasswordErrors('x'.repeat(MIN_PASSWORD), 'y').confirm).toBe('كلمتا المرور غير متطابقتين')
    expect(newPasswordErrors('x'.repeat(MIN_PASSWORD), 'x'.repeat(MIN_PASSWORD))).toEqual({})
  })
  it('validateRegister: الهاتف اختياري لكن يجب أن يكون صالحاً إن أُدخل', () => {
    const ok = { fullName: 'سامر', email: 's@x.com', phone: '', password: 'password1', confirm: 'password1' }
    expect(validateRegister(ok)).toEqual({})
    expect(validateRegister({ ...ok, phone: '99' }).phone).toBeDefined()
  })
})

describe('المنتجات', () => {
  it('stockState', () => {
    expect(stockState(0)).toBe('out')
    expect(stockState(-1)).toBe('out')
    expect(stockState(5)).toBe('low')
    expect(stockState(6)).toBe('in')
  })
  it('productSpecs يعرض المعبّأ فقط', () => {
    expect(productSpecs({ power_watts: 550, capacity_kwh: undefined, voltage: undefined })).toHaveLength(1)
    expect(productSpecs({})).toEqual([])
  })
  it('isFilterActive يفرّق بين الكتالوج الفارغ ونتيجة البحث الفارغة (B6)', () => {
    expect(isFilterActive(DEFAULT_FILTER)).toBe(false)
    expect(isFilterActive({ ...DEFAULT_FILTER, sortBy: 'price_asc' })).toBe(false) // الترتيب ليس فلتراً
    expect(isFilterActive({ ...DEFAULT_FILTER, searchQuery: 'لوح' })).toBe(true)
    expect(isFilterActive({ ...DEFAULT_FILTER, category: 'battery' })).toBe(true)
    expect(isFilterActive({ ...DEFAULT_FILTER, minPrice: 1000 })).toBe(true)
  })
})

describe('رسالة نتيجة الحاسبة', () => {
  const input = {
    systemType: 'off_grid' as const,
    loads: [{ id: '1', name: 'ثلاجة', watts: 150, hoursPerDay: 8, quantity: 1 }],
    sunHoursPerDay: 4.3,
    panelWatts: 550,
    battery: { chemistry: 'lithium' as const, autonomyDays: 1 },
  }

  it('تتضمن الأرقام الأساسية والأجهزة', () => {
    const msg = resultMessage('شركة', input, calculateSystem(input))
    expect(msg).toContain('شركة')
    expect(msg).toContain('ثلاجة')
    expect(msg).toContain('kWh')
    expect(msg).toContain('kVA')
    expect(msg).toContain('أرغب بعرض سعر')
  })

  it('لا تذكر البطاريات في المنظومة المربوطة بالشبكة', () => {
    const onGrid = { ...input, systemType: 'on_grid' as const }
    const msg = resultMessage('شركة', onGrid, calculateSystem(onGrid))
    expect(msg).not.toContain('البطاريات')
    expect(msg).toContain('قدرة الألواح')
  })
})