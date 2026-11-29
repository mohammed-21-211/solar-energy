import { formatCurrency, formatDate, formatNumber } from './format'

// ======================================================
// سجل التدقيق (المرحلة 10): تسميات عربية وتحويل التغييرات إلى سطور مقروءة.
// السجل إلحاقي تكتبه القاعدة (Triggers)؛ هذه الملفات للعرض فقط.
// ======================================================

export interface AuditEntry {
  id: number
  organization_id: string
  occurred_at: string
  actor_id: string | null
  actor_name: string
  action: 'insert' | 'update' | 'delete'
  table_name: string
  record_id: string
  changed_columns: string[]
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
}

export const AUDIT_TABLE_LABELS: Record<string, string> = {
  company_settings: 'إعدادات الشركة',
  quote_settings: 'افتراضيات العروض',
  staff_roles: 'أدوار الموظفين',
  exchange_rates: 'أسعار الصرف',
  products: 'المنتجات',
  product_costs: 'تكاليف المنتجات',
  suppliers: 'الموردون',
  expenses: 'المصاريف',
  payments: 'المدفوعات',
  orders: 'الطلبات',
  customers: 'العملاء',
  projects: 'المشاريع',
}
export const AUDIT_TABLE_LIST = Object.keys(AUDIT_TABLE_LABELS)

export const AUDIT_ACTION_LABELS: Record<AuditEntry['action'], { label: string; tone: 'success' | 'info' | 'danger' }> = {
  insert: { label: 'إضافة', tone: 'success' },
  update: { label: 'تعديل', tone: 'info' },
  delete: { label: 'حذف', tone: 'danger' },
}

export function auditTableLabel(table: string): string {
  return AUDIT_TABLE_LABELS[table] ?? table
}

/** تسميات الأعمدة الشائعة؛ غير المعروف يُعرض باسمه التقني كما هو */
export const COLUMN_LABELS: Record<string, string> = {
  name: 'الاسم', short_name: 'الاسم المختصر', phone: 'الهاتف', phone_alt: 'هاتف بديل', whatsapp: 'واتساب', email: 'البريد',
  address: 'العنوان', city: 'المدينة', governorate: 'المحافظة', website: 'الموقع', logo_url: 'الشعار', favicon_url: 'أيقونة الموقع',
  primary_color: 'اللون الأساسي', accent_color: 'اللون الثانوي', tagline: 'الشعار النصي', description: 'الوصف',
  hero_title: 'عنوان الواجهة', hero_subtitle: 'العنوان الفرعي', about: 'نبذة', working_hours: 'ساعات العمل',
  social: 'التواصل الاجتماعي', solutions: 'الحلول', services: 'الخدمات', stats: 'الإحصاءات',
  number_prefix: 'بادئة الترقيم', validity_days: 'مدة الصلاحية (يوم)', tax_rate: 'نسبة الضريبة', default_terms: 'الشروط الافتراضية',
  default_notes: 'الملاحظات الافتراضية',
  role: 'الدور', user_id: 'المستخدم', syp_per_usd: 'السعر (ل.س لكل دولار)', effective_on: 'التاريخ', note: 'ملاحظة',
  price: 'السعر', category: 'الفئة', status: 'الحالة', sku: 'الرمز', purchase_price: 'سعر الشراء', cost_currency: 'عملة التكلفة',
  amount: 'المبلغ', currency: 'العملة', expense_date: 'تاريخ المصروف', payment_method: 'وسيلة الدفع', paid_on: 'تاريخ الدفع',
  voided_at: 'وقت الإبطال', void_reason: 'سبب الإبطال', exchange_rate: 'سعر الصرف',
  total_amount: 'الإجمالي', subtotal: 'المجموع', discount_amount: 'الخصم', tax_amount: 'الضريبة', paid_amount: 'المدفوع',
  payment_status: 'حالة الدفع', cancel_reason: 'سبب الإلغاء', budget: 'الميزانية', start_date: 'البدء', due_date: 'التسليم',
  notes: 'ملاحظات', customer_id: 'العميل', stock_quantity: 'المخزون',
}

export function columnLabel(col: string): string {
  return COLUMN_LABELS[col] ?? col
}

const MONEY_COLUMNS = new Set(['price', 'purchase_price', 'amount', 'total_amount', 'subtotal', 'discount_amount', 'tax_amount', 'paid_amount', 'budget'])
const DATE_COLUMNS = new Set(['effective_on', 'expense_date', 'paid_on', 'start_date', 'due_date'])
const TIME_COLUMNS = new Set(['voided_at'])

/** قيمة عمود للعرض. السرّي لا يُخفى هنا لأن السجل لمدير المؤسسة فقط. */
export function formatAuditValue(col: string, value: unknown, row?: Record<string, unknown> | null): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا'
  if (typeof value === 'object') return JSON.stringify(value)
  if (MONEY_COLUMNS.has(col) && Number.isFinite(Number(value))) {
    const cur = row && (row.currency === 'USD' || row.cost_currency === 'USD') ? 'USD' : 'SYP'
    return formatCurrency(Number(value), cur)
  }
  if (col === 'syp_per_usd' && Number.isFinite(Number(value))) return formatNumber(Number(value), 2)
  if (DATE_COLUMNS.has(col) || TIME_COLUMNS.has(col)) return formatDate(String(value))
  return String(value)
}

export interface AuditChangeLine {
  column: string
  label: string
  before: string
  after: string
}

/** سطور «قبل ← بعد» لتعديل، أو الحقول المهمة لإضافة/حذف */
export function describeChange(entry: Pick<AuditEntry, 'action' | 'changed_columns' | 'old_data' | 'new_data'>): AuditChangeLine[] {
  const old = entry.old_data ?? {}
  const next = entry.new_data ?? {}
  if (entry.action === 'update') {
    return entry.changed_columns.map(c => ({
      column: c, label: columnLabel(c),
      before: formatAuditValue(c, old[c], old), after: formatAuditValue(c, next[c], next),
    }))
  }
  const src = entry.action === 'insert' ? next : old
  return Object.keys(src)
    .filter(k => !['id', 'organization_id', 'created_at', 'updated_at', 'created_by', 'updated_by'].includes(k))
    .filter(k => src[k] !== null && src[k] !== '' && !(typeof src[k] === 'object'))
    .slice(0, 12)
    .map(c => ({
      column: c, label: columnLabel(c),
      before: entry.action === 'delete' ? formatAuditValue(c, src[c], src) : '—',
      after: entry.action === 'insert' ? formatAuditValue(c, src[c], src) : '—',
    }))
}

/** ملخص من سطر واحد لقائمة السجل */
export function summarizeChange(entry: Pick<AuditEntry, 'action' | 'changed_columns' | 'table_name' | 'new_data' | 'old_data'>): string {
  if (entry.action === 'update') {
    const names = entry.changed_columns.slice(0, 3).map(columnLabel)
    return names.join('، ') + (entry.changed_columns.length > 3 ? ` +${entry.changed_columns.length - 3}` : '')
  }
  const src = (entry.action === 'insert' ? entry.new_data : entry.old_data) ?? {}
  const title = ['name', 'description', 'order_number', 'role', 'syp_per_usd'].map(k => src[k]).find(v => typeof v === 'string' || typeof v === 'number')
  return title !== undefined ? String(title) : ''
}
