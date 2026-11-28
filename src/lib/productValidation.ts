import type { Product, ProductCategory, ProductStatus } from '../types'

// ======================================================
// التحقق من نموذج المنتج — منطق خالص بلا React (مثل authValidation)
// كل رسالة خطأ تظهر تحت حقلها في الدرج الجانبي.
// ======================================================

export interface SpecRow {
  key: string
  value: string
}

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

  // --- المرحلة 3 ---
  sku: string
  barcode: string
  category_id: string
  brand_id: string
  model: string
  min_stock: string
  status: ProductStatus
  warranty_months: string
  datasheet_url: string
  specs: SpecRow[]
  /** تكلفة الشراء والمورّد — تُحفظ في جدول product_costs المنفصل */
  purchase_price: string
  supplier_id: string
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
  sku: '',
  barcode: '',
  category_id: '',
  brand_id: '',
  model: '',
  min_stock: '0',
  status: 'active',
  warranty_months: '',
  datasheet_url: '',
  specs: [],
  purchase_price: '',
  supplier_id: '',
}

export const PRODUCT_STATUS_OPTIONS: Array<{ value: ProductStatus; label: string }> = [
  { value: 'active', label: 'معروض' },
  { value: 'inactive', label: 'مخفي' },
  { value: 'discontinued', label: 'موقوف' },
]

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

  // --- حقول المرحلة 3 ---
  const minStock = parseNumber(form.min_stock)
  if (minStock !== null) {
    if (Number.isNaN(minStock)) e.min_stock = 'الحد الأدنى يجب أن يكون رقماً'
    else if (minStock < 0) e.min_stock = 'الحد الأدنى لا يمكن أن يكون سالباً'
    else if (!Number.isInteger(minStock)) e.min_stock = 'الحد الأدنى عدد صحيح'
  }

  const warranty = parseNumber(form.warranty_months)
  if (warranty !== null) {
    if (Number.isNaN(warranty)) e.warranty_months = 'مدة الضمان يجب أن تكون رقماً'
    else if (warranty < 0) e.warranty_months = 'مدة الضمان لا يمكن أن تكون سالبة'
  }

  const purchase = parseNumber(form.purchase_price)
  if (purchase !== null) {
    if (Number.isNaN(purchase)) e.purchase_price = 'سعر الشراء يجب أن يكون رقماً'
    else if (purchase < 0) e.purchase_price = 'سعر الشراء لا يمكن أن يكون سالباً'
  }

  const datasheet = form.datasheet_url.trim()
  if (datasheet && !/^https?:\/\/.+/i.test(datasheet)) {
    e.datasheet_url = 'رابط ملف المواصفات يبدأ بـ http أو https'
  }

  if (form.specs.some(row => !row.key.trim() && row.value.trim())) {
    e.specs = 'أدخل اسم الخاصية أو احذف السطر'
  }

  return e
}

/** مواصفات إضافية ⇒ كائن jsonb (الأسطر الفارغة تُحذف) */
export function specsToObject(rows: SpecRow[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const row of rows) {
    const key = row.key.trim()
    if (key) out[key] = row.value.trim()
  }
  return out
}

export function specsToRows(specs: Product['specs']): SpecRow[] {
  if (!specs || typeof specs !== 'object') return []
  return Object.entries(specs).map(([key, value]) => ({ key, value: value === null ? '' : String(value) }))
}

/**
 * الحمولة المرسلة إلى جدول products — تُستدعى بعد نجاح التحقق فقط.
 * `legacyKey` هو legacy_key للفئة المختارة: يبقي العمود القديم category صالحاً
 * (القاعدة تضبطه أيضاً عبر Trigger، وهذا يغطي حالة عدم تطبيق الترحيل بعد).
 * `extended = false` تُرسل الأعمدة القديمة فقط (قبل تطبيق الترحيل 5).
 */
export function productPayload(form: ProductForm, options: { legacyKey?: ProductCategory; extended?: boolean } = {}) {
  const { legacyKey, extended = true } = options
  const num = (v: string) => {
    const n = parseNumber(v)
    return n === null || Number.isNaN(n) ? undefined : n
  }
  const base = {
    name: form.name.trim(),
    description: form.description.trim(),
    price: num(form.price) ?? 0,
    category: legacyKey ?? form.category,
    image_url: form.image_url.trim(),
    power_watts: num(form.power_watts),
    capacity_kwh: num(form.capacity_kwh),
    voltage: num(form.voltage),
    stock_quantity: num(form.stock_quantity) ?? 0,
    is_featured: form.is_featured,
  }
  if (!extended) return base

  return {
    ...base,
    sku: form.sku.trim() || null,
    barcode: form.barcode.trim() || null,
    category_id: form.category_id || null,
    brand_id: form.brand_id || null,
    model: form.model.trim(),
    min_stock: num(form.min_stock) ?? 0,
    status: form.status,
    warranty_months: num(form.warranty_months) ?? null,
    datasheet_url: form.datasheet_url.trim(),
    specs: specsToObject(form.specs),
  }
}

/** حمولة جدول التكاليف المنفصل (لا تُرسل مع المنتج لأن قراءة products عامة) */
export function costPayload(form: ProductForm) {
  const n = parseNumber(form.purchase_price)
  return {
    purchase_price: n === null || Number.isNaN(n) ? null : n,
    supplier_id: form.supplier_id || null,
  }
}

/** أي كائن يشبه المنتج (يقبل null في الحقول الرقمية كما تأتي من القاعدة) */
export interface ProductLike {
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
  sku?: string | null
  barcode?: string | null
  category_id?: string | null
  brand_id?: string | null
  model?: string
  min_stock?: number
  status?: ProductStatus
  warranty_months?: number | null
  datasheet_url?: string
  specs?: Product['specs']
}

/** تعبئة النموذج من منتج موجود (للتعديل) */
export function productToForm(p: ProductLike, cost?: { purchase_price: number | null; supplier_id: string | null } | null): ProductForm {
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
    sku: p.sku ?? '',
    barcode: p.barcode ?? '',
    category_id: p.category_id ?? '',
    brand_id: p.brand_id ?? '',
    model: p.model ?? '',
    min_stock: String(p.min_stock ?? 0),
    status: p.status ?? 'active',
    warranty_months: str(p.warranty_months),
    datasheet_url: p.datasheet_url ?? '',
    specs: specsToRows(p.specs),
    purchase_price: str(cost?.purchase_price),
    supplier_id: cost?.supplier_id ?? '',
  }
}
