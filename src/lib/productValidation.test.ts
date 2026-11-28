import { describe, expect, it } from 'vitest'
import {
  EMPTY_PRODUCT_FORM, productPayload, productToForm, validateProduct, type ProductForm,
} from './productValidation'

const valid: ProductForm = {
  ...EMPTY_PRODUCT_FORM,
  name: 'لوح شمسي ٥٥٠ واط',
  description: 'لوح أحادي البلورة عالي الكفاءة مناسب للمنازل والمزارع.',
  price: '1500000',
  stock_quantity: '12',
  power_watts: '550',
}

describe('validateProduct', () => {
  it('النموذج الصحيح بلا أخطاء', () => {
    expect(validateProduct(valid)).toEqual({})
  })

  it('يطلب الاسم والوصف والسعر والمخزون', () => {
    const e = validateProduct(EMPTY_PRODUCT_FORM)
    expect(e.name).toBeTruthy()
    expect(e.description).toBeTruthy()
    expect(e.price).toBeTruthy()
    expect(e.stock_quantity).toBeUndefined() // الافتراضي صفر وهو مقبول
  })

  it('يرفض السعر الصفري أو السالب', () => {
    expect(validateProduct({ ...valid, price: '0' }).price).toBeTruthy()
    expect(validateProduct({ ...valid, price: '-5' }).price).toBeTruthy()
  })

  it('يرفض المخزون السالب أو الكسري', () => {
    expect(validateProduct({ ...valid, stock_quantity: '-1' }).stock_quantity).toBeTruthy()
    expect(validateProduct({ ...valid, stock_quantity: '2.5' }).stock_quantity).toBeTruthy()
  })

  it('الحقول التقنية اختيارية لكن يجب أن تكون موجبة', () => {
    expect(validateProduct({ ...valid, power_watts: '' }).power_watts).toBeUndefined()
    expect(validateProduct({ ...valid, power_watts: '0' }).power_watts).toBeTruthy()
    expect(validateProduct({ ...valid, capacity_kwh: 'كثير' }).capacity_kwh).toBeTruthy()
  })

  it('يقبل الأرقام الهندية', () => {
    expect(validateProduct({ ...valid, price: '١٢٣٤٥' }).price).toBeUndefined()
  })

  it('يتحقق من رابط الصورة ويقبل data: URL', () => {
    expect(validateProduct({ ...valid, image_url: 'ftp://x' }).image_url).toBeTruthy()
    expect(validateProduct({ ...valid, image_url: 'https://a.example/b.jpg' }).image_url).toBeUndefined()
    expect(validateProduct({ ...valid, image_url: 'data:image/png;base64,AAA' }).image_url).toBeUndefined()
  })
})

describe('productPayload و productToForm', () => {
  it('يحوّل النموذج إلى حمولة رقمية ويحذف الحقول الفارغة', () => {
    const payload = productPayload({ ...valid, capacity_kwh: '', voltage: '48' })
    expect(payload).toMatchObject({
      name: 'لوح شمسي ٥٥٠ واط',
      price: 1_500_000,
      stock_quantity: 12,
      power_watts: 550,
      voltage: 48,
      is_featured: false,
    })
    expect(payload.capacity_kwh).toBeUndefined()
  })

  it('رحلة ذهاب وعودة من منتج موجود', () => {
    const form = productToForm({
      name: 'بطارية',
      description: 'بطارية ليثيوم طويلة العمر للمنازل.',
      price: 900,
      category: 'battery',
      image_url: '',
      power_watts: null,
      capacity_kwh: 5.12,
      voltage: null,
      stock_quantity: 3,
      is_featured: true,
    })
    expect(form.power_watts).toBe('')
    expect(form.capacity_kwh).toBe('5.12')
    expect(validateProduct(form)).toEqual({})
    expect(productPayload(form)).toMatchObject({ capacity_kwh: 5.12, stock_quantity: 3, is_featured: true })
  })
})
