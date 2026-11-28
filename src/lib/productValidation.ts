import type { ProductCategory } from '../types'

// ======================================================
// التحقق من نموذج المنتج — منطق خالص بلا React (مثل authValidation)
// كل رسالة خطأ تظهر تحت حقلها في الدرج الجانبي.
// ======================================================

export interface ProductForm {
  name: string
  description: string
  price: string
  category: ProductCategory
  image_url: string
  power_watts: string
  capacity_kwh: string
  voltage: string
  stock_quantity: string
  is_featured: boolean
}

export type ProductErrors = Partial<Record<keyof ProductForm, string>>

export const EMPTY_PRODUCT_FORM: ProductForm = {
  name: '',
  description: '',
  price: '',
  category: 'panel',
  image_url: '',
  power_watts: '',
  capacity_kwh: '',
  voltage: '',
  stock_quantity: '0',
  is_featured: false,
}

export const PRODUCT_CATEGORY_OPTIONS: Array<{ value: ProductCategory; label: string }> = [
  { value: 'panel', label: 'لوح شمسي' },
  { value: 'battery', label: 'بطارية' },
  { value: 'inverter', label: 'إنفرتر' },
  { value: 'accessory', label: 'ملحقات' },
]

/** رقم من نص الحقل — null للحقل الفارغ، NaN للنص غير الرقمي */
function parseNumber(value: string): number | null {
  const v = value.trim()
  if (!v) return null
  // الحقول رقمية في الواجهة، لكن المستخدم قد يلصق نصاً
  const n = Number(v.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))))
  return Number.isFinite(n) ? n : NaN
}

function optionalPositive(value: string, label: string): { value?: number; error?: string } {
  const n = parseNumber(value)
  if (n === null) return {}
  if (Number.isNaN(n)) return { error: `${label} يجب أن يكون رقماً` }
  if (n <= 0) return { error: `${label} يجب أن يكون أكبر من صفر` }
  return { value: n }
}

export function validateProduct(form: ProductForm): ProductErrors {
  const e: ProductErrors = {}

  if (form.name.trim().length < 2) e.name = 'أدخل اسم المنتج'
  if (form.description.trim().length < 10) e.description = 'أدخل وصفاً لا يقل عن ١٠ أحرف'

  const price = parseNumber(form.price)
  if (price === null) e.price = 'أدخل سعر المنتج'
  else if (Number.isNaN(price)) e.price = 'السعر يجب أن يكون رقماً'
  else if (price <= 0) e.price = 'السعر يجب أن يكون أكبر من صفر'

  const stock = parseNumber(form.stock_quantity)
  if (stock === null) e.stock_quantity = 'أدخل كمية المخزون (صفر إن لم يتوفر)'
  else if (Number.isNaN(stock)) e.stock_quantity = 'المخزون يجب أن يكون رقماً'
  else if (stock < 0) e.stock_quantity = 'المخزون لا يمكن أن يكون سالباً'
  else if (!Number.isInteger(stock)) e.stock_quantity = 'المخزون يجب أن يكون عدداً صحيحاً'

  const power = optionalPositive(form.power_watts, 'القدرة')
  if (power.error) e.power_watts = power.error
  const capacity = optionalPositive(form.capacity_kwh, 'السعة')
  if (capacity.error) e.capacity_kwh = capacity.error
  const voltage = optionalPositive(form.voltage, 'الجهد')
  if (voltage.error) e.voltage = voltage.error

  const url = form.image_url.trim()
  if (url && !url.startsWith('data:') && !/^https?:\/\/.+/i.test(url)) {
    e.image_url = 'رابط الصورة يجب أن يبدأ بـ http أو https'
  }

  return e
}

/** الحمولة المرسلة إلى القاعدة — تُستدعى بعد نجاح التحقق فقط */
export function productPayload(form: ProductForm) {
  const num = (v: string) => {
    const n = parseNumber(v)
    return n === null || Number.isNaN(n) ? undefined : n
  }
  return {
    name: form.name.trim(),
    description: form.description.trim(),
    price: num(form.price) ?? 0,
    category: form.category,
    image_url: form.image_url.trim(),
    power_watts: num(form.power_watts),
    capacity_kwh: num(form.capacity_kwh),
    voltage: num(form.voltage),
    stock_quantity: num(form.stock_quantity) ?? 0,
    is_featured: form.is_featured,
  }
}

/** تعبئة النموذج من منتج موجود (للتعديل) */
export function productToForm(p: {
  name: string
  description: string
  price: number
  category: ProductCategory
  image_url: string
  power_watts?: number | null
  capacity_kwh?: number | null
  voltage?: number | null
  stock_quantity: number
  is_featured: boolean
}): ProductForm {
  const str = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v))
  return {
    name: p.name,
    description: p.description,
    price: String(p.price),
    category: p.category,
    image_url: p.image_url,
    power_watts: str(p.power_watts),
    capacity_kwh: str(p.capacity_kwh),
    voltage: str(p.voltage),
    stock_quantity: String(p.stock_quantity),
    is_featured: p.is_featured,
  }
}
