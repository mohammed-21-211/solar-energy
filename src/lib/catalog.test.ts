import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CATEGORIES, EMPTY_BRAND_FORM, EMPTY_CATEGORY_FORM, EMPTY_SUPPLIER_FORM,
  MANUAL_MOVEMENT_TYPES, MOVEMENT_TYPES, hasAnyError, isMissingObjectError,
  signedQuantity, slugify, stockErrorMessage, uniqueSlug,
  validateBrand, validateCategory, validateSupplier,
} from './catalog'

describe('المعرّف (slug)', () => {
  it('ينقحر العربية إلى لاتينية صالحة', () => {
    expect(slugify('ألواح شمسية')).toMatch(/^[a-z0-9][a-z0-9-]*$/)
    expect(slugify('بطاريات')).toBe('btaryat')
  })

  it('يقبل اللاتينية ويوحّد الشرطات', () => {
    expect(slugify('Solar  Panels')).toBe('solar-panels')
    expect(slugify('--Inverters--')).toBe('inverters')
  })

  it('يحوّل الأرقام الهندية', () => {
    expect(slugify('فئة ٢')).toBe('fyh-2')
  })

  it('الاسم الفارغ ⇒ نص فارغ', () => {
    expect(slugify('   ')).toBe('')
  })

  it('uniqueSlug يضيف رقماً عند التكرار', () => {
    expect(uniqueSlug('ألواح', [])).toBe(slugify('ألواح'))
    expect(uniqueSlug('Panels', ['panels'])).toBe('panels-2')
    expect(uniqueSlug('Panels', ['panels', 'panels-2'])).toBe('panels-3')
  })

  it('اسم بلا حروف قابلة للنقحرة يحصل على بديل', () => {
    expect(uniqueSlug('!!!', [])).toBe('category')
  })
})

describe('الفئات الافتراضية', () => {
  it('أربع فئات بمعرّفات صالحة ومفاتيح قديمة فريدة', () => {
    expect(DEFAULT_CATEGORIES).toHaveLength(4)
    const keys = DEFAULT_CATEGORIES.map(c => c.legacy_key)
    expect(new Set(keys).size).toBe(4)
    for (const c of DEFAULT_CATEGORIES) expect(c.slug).toMatch(/^[a-z0-9][a-z0-9-]*$/)
  })
})

describe('حركات المخزون', () => {
  it('الوارد موجب والصادر سالب', () => {
    expect(signedQuantity('purchase', 5)).toBe(5)
    expect(signedQuantity('return', 5)).toBe(5)
    expect(signedQuantity('damage', 5)).toBe(-5)
    expect(signedQuantity('loss', 5)).toBe(-5)
    expect(signedQuantity('sale', 5)).toBe(-5)
  })

  it('يتجاهل الإشارة المدخلة ويقرّب للعدد الصحيح', () => {
    expect(signedQuantity('purchase', -5)).toBe(5)
    expect(signedQuantity('damage', -5)).toBe(-5)
    expect(signedQuantity('purchase', 2.6)).toBe(3)
  })

  it('التسوية حرّة الاتجاه وتبقى موجبة بإشارة الدالة', () => {
    expect(signedQuantity('adjustment', 4)).toBe(4)
    expect(MOVEMENT_TYPES.adjustment.direction).toBe('both')
  })

  it('البيع ليس ضمن الأنواع اليدوية (يأتي من الطلبات)', () => {
    expect(MANUAL_MOVEMENT_TYPES).not.toContain('sale')
    expect(MANUAL_MOVEMENT_TYPES).toContain('purchase')
  })

  it('لكل نوع تسمية عربية', () => {
    for (const info of Object.values(MOVEMENT_TYPES)) expect(info.label.length).toBeGreaterThan(2)
  })
})

describe('رسائل أخطاء المخزون', () => {
  it('المخزون غير الكافي يعرض المتاح والمطلوب', () => {
    const msg = stockErrorMessage('INSUFFICIENT_STOCK\nDETAIL: available=3 requested=10')
    expect(msg).toContain('المخزون لا يكفي')
    expect(msg).toContain('3')
    expect(msg).toContain('10')
  })

  it('رسالة عامة عند غياب التفاصيل', () => {
    expect(stockErrorMessage('INSUFFICIENT_STOCK')).toBe('المخزون لا يكفي لهذه الحركة')
  })

  it('بقية الأخطاء بالعربية', () => {
    expect(stockErrorMessage('NOT_AUTHORIZED')).toContain('صلاحية')
    expect(stockErrorMessage('PRODUCT_NOT_FOUND')).toContain('غير موجود')
    expect(stockErrorMessage('ZERO_CHANGE')).toContain('أكبر من صفر')
    expect(stockErrorMessage('NEGATIVE_STOCK')).toContain('سالبة')
    expect(stockErrorMessage('')).toBe('تعذّر تنفيذ الحركة')
  })
})

describe('اكتشاف الترحيل غير المطبّق', () => {
  it('أكواد الجدول/الدالة غير الموجودة', () => {
    expect(isMissingObjectError({ code: '42P01' })).toBe(true)
    expect(isMissingObjectError({ code: 'PGRST205' })).toBe(true)
    expect(isMissingObjectError({ message: 'relation does not exist' })).toBe(true)
  })

  it('الأخطاء الأخرى ليست نقص ترحيل', () => {
    expect(isMissingObjectError({ code: '42501', message: 'permission denied' })).toBe(false)
    expect(isMissingObjectError(null)).toBe(false)
  })
})

describe('تحقق الفئة', () => {
  const form = { ...EMPTY_CATEGORY_FORM, name: 'ألواح', slug: 'panels' }

  it('نموذج سليم', () => {
    expect(hasAnyError(validateCategory(form))).toBe(false)
  })

  it('اسم قصير ومعرّف غير صالح', () => {
    expect(validateCategory({ ...form, name: 'أ' }).name).toBeTruthy()
    expect(validateCategory({ ...form, slug: 'ألواح' }).slug).toBeTruthy()
    expect(validateCategory({ ...form, slug: '' }).slug).toBeTruthy()
    expect(validateCategory({ ...form, slug: '-panels' }).slug).toBeTruthy()
  })

  it('معرّف مستخدم في فئة أخرى', () => {
    expect(validateCategory(form, ['panels']).slug).toContain('مستخدم')
  })

  it('ترتيب سالب مرفوض', () => {
    expect(validateCategory({ ...form, sort_order: '-1' }).sort_order).toBeTruthy()
  })
})

describe('تحقق العلامة والمورّد', () => {
  it('العلامة: اسم مكرر ورابط غير صالح', () => {
    const brand = { ...EMPTY_BRAND_FORM, name: 'Jinko' }
    expect(hasAnyError(validateBrand(brand))).toBe(false)
    expect(validateBrand(brand, ['jinko']).name).toBeTruthy()
    expect(validateBrand({ ...brand, website: 'jinko.com' }).website).toBeTruthy()
    expect(validateBrand({ ...brand, website: 'https://jinko.com' }).website).toBeUndefined()
  })

  it('المورّد: بريد وهاتف', () => {
    const supplier = { ...EMPTY_SUPPLIER_FORM, name: 'مورّد دمشق' }
    expect(hasAnyError(validateSupplier(supplier))).toBe(false)
    expect(validateSupplier({ ...supplier, email: 'نص' }).email).toBeTruthy()
    expect(validateSupplier({ ...supplier, email: 'a@b.co' }).email).toBeUndefined()
    expect(validateSupplier({ ...supplier, phone: 'هاتف' }).phone).toBeTruthy()
    expect(validateSupplier({ ...supplier, phone: '٠٩٤٤١٢٣٤٥٦' }).phone).toBeUndefined()
    expect(validateSupplier(supplier, ['مورّد دمشق']).name).toBeTruthy()
  })
})
