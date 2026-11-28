// ======================================================
// CRM: العملاء، العملاء المحتملون، مراحل البيع، المتابعات (المرحلة 4)
// منطق خالص بلا React (قابل للاختبار منفرداً)
// ======================================================

import { SYRIAN_REGIONS } from './solar/constants'
import { normalizeArabic } from './text'
import type { BadgeTone } from './status'
import type {
  ContactSource, Customer, CustomerType, FollowUp, Lead, LeadActivityType, LeadStage,
} from '../types'

// ------------------------------------------------------
// المصادر والأنواع والمحافظات
// ------------------------------------------------------
export const CONTACT_SOURCES: Record<ContactSource, string> = {
  website: 'الموقع',
  calculator: 'الحاسبة الشمسية',
  whatsapp: 'واتساب',
  phone: 'اتصال هاتفي',
  referral: 'ترشيح من عميل',
  walk_in: 'زيارة للمعرض',
  social: 'وسائل التواصل',
  other: 'أخرى',
}

export const CUSTOMER_TYPES: Record<CustomerType, string> = {
  individual: 'فرد',
  company: 'شركة / مؤسسة',
}

/** قائمة المحافظات نفسها المستخدمة في الحاسبة الشمسية (مصدر واحد) */
export const GOVERNORATES = SYRIAN_REGIONS.map(r => ({ id: r.id, label: r.label }))

export function governorateLabel(id: string | null | undefined): string {
  if (!id) return '—'
  return GOVERNORATES.find(g => g.id === id)?.label ?? id
}

// ------------------------------------------------------
// مراحل البيع
// ------------------------------------------------------
export interface StageMeta {
  label: string
  tone: BadgeTone
  /** مرحلة نهائية: تغلق الصفقة */
  closed: boolean
}

export const LEAD_STAGES: LeadStage[] = ['new', 'contacted', 'site_visit', 'quoted', 'negotiation', 'won', 'lost']

/** المراحل المفتوحة بترتيب مسار البيع */
export const OPEN_STAGES: LeadStage[] = ['new', 'contacted', 'site_visit', 'quoted', 'negotiation']

export const STAGE_META: Record<LeadStage, StageMeta> = {
  new:         { label: 'جديد',            tone: 'info',    closed: false },
  contacted:   { label: 'تم التواصل',      tone: 'primary', closed: false },
  site_visit:  { label: 'زيارة موقع',      tone: 'accent',  closed: false },
  quoted:      { label: 'عرض سعر',         tone: 'warning', closed: false },
  negotiation: { label: 'تفاوض',           tone: 'warning', closed: false },
  won:         { label: 'تم البيع',        tone: 'success', closed: true },
  lost:        { label: 'مفقود',           tone: 'danger',  closed: true },
}

export function isClosedStage(stage: LeadStage): boolean {
  return STAGE_META[stage].closed
}

/** المرحلة التالية في المسار؛ null عند آخر مرحلة مفتوحة أو عند الإغلاق */
export function nextStage(stage: LeadStage): LeadStage | null {
  const i = OPEN_STAGES.indexOf(stage)
  if (i < 0) return null
  return i < OPEN_STAGES.length - 1 ? OPEN_STAGES[i + 1] : 'won'
}

export interface StageColumn {
  stage: LeadStage
  leads: Lead[]
  /** مجموع القيم المتوقعة لكل عملة */
  totals: Record<string, number>
}

/** يوزّع العملاء المحتملين على أعمدة المراحل (الأحدث أولاً داخل كل عمود) */
export function groupByStage(leads: Lead[], stages: LeadStage[] = LEAD_STAGES): StageColumn[] {
  return stages.map(stage => {
    const inStage = leads
      .filter(l => l.stage === stage)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
    return { stage, leads: inStage, totals: sumByCurrency(inStage) }
  })
}

/** مجموع القيم المتوقعة لكل عملة — لا تُجمع عملات مختلفة معاً */
export function sumByCurrency(leads: Lead[]): Record<string, number> {
  const totals: Record<string, number> = {}
  for (const l of leads) {
    if (l.expected_value == null) continue
    totals[l.currency] = (totals[l.currency] ?? 0) + l.expected_value
  }
  return totals
}

export interface PipelineSummary {
  open: number
  won: number
  lost: number
  /** نسبة الفوز بين الصفقات المغلقة؛ null عند عدم وجود صفقات مغلقة */
  winRate: number | null
  /** قيمة الصفقات المفتوحة لكل عملة */
  openValue: Record<string, number>
}

export function summarizePipeline(leads: Lead[]): PipelineSummary {
  const open = leads.filter(l => !isClosedStage(l.stage))
  const won = leads.filter(l => l.stage === 'won').length
  const lost = leads.filter(l => l.stage === 'lost').length
  return {
    open: open.length,
    won,
    lost,
    winRate: won + lost > 0 ? won / (won + lost) : null,
    openValue: sumByCurrency(open),
  }
}

// ------------------------------------------------------
// الأنشطة
// ------------------------------------------------------
export const ACTIVITY_TYPES: Record<LeadActivityType, string> = {
  note: 'ملاحظة',
  call: 'مكالمة',
  whatsapp: 'واتساب',
  visit: 'زيارة',
  email: 'بريد إلكتروني',
  stage_change: 'تغيير مرحلة',
  converted: 'تحويل إلى عميل',
}

/** الأنواع التي يسجّلها المدير يدوياً (البقية يكتبها النظام) */
export const MANUAL_ACTIVITY_TYPES: LeadActivityType[] = ['note', 'call', 'whatsapp', 'visit', 'email']

// ------------------------------------------------------
// المتابعات
// ------------------------------------------------------
export type FollowUpBucket = 'overdue' | 'today' | 'upcoming' | 'done' | 'cancelled'

export const FOLLOW_UP_BUCKETS: Record<FollowUpBucket, { label: string; tone: BadgeTone }> = {
  overdue:   { label: 'متأخرة', tone: 'danger' },
  today:     { label: 'اليوم', tone: 'warning' },
  upcoming:  { label: 'قادمة', tone: 'info' },
  done:      { label: 'منجزة', tone: 'success' },
  cancelled: { label: 'ملغاة', tone: 'neutral' },
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/**
 * تصنيف المتابعة نسبةً إلى «الآن» (بالتوقيت المحلي للمتصفح).
 * «اليوم» = متابعات اليوم التقويمي غير المنجزة، حتى لو فات وقتها؛
 * «متأخرة» = ما كان موعده قبل بداية اليوم.
 */
export function followUpBucket(f: Pick<FollowUp, 'status' | 'due_at'>, now: Date = new Date()): FollowUpBucket {
  if (f.status === 'done') return 'done'
  if (f.status === 'cancelled') return 'cancelled'
  const due = new Date(f.due_at)
  const today = startOfDay(now)
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
  if (due < today) return 'overdue'
  if (due < tomorrow) return 'today'
  return 'upcoming'
}

export function countFollowUps(followUps: FollowUp[], now: Date = new Date()): Record<FollowUpBucket, number> {
  const counts: Record<FollowUpBucket, number> = { overdue: 0, today: 0, upcoming: 0, done: 0, cancelled: 0 }
  for (const f of followUps) counts[followUpBucket(f, now)]++
  return counts
}

/** قيمة حقل <input type="datetime-local"> من ISO، بالتوقيت المحلي */
export function toLocalInputValue(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** من قيمة datetime-local (توقيت محلي) إلى ISO؛ null إن لم تكن صالحة */
export function fromLocalInputValue(value: string): string | null {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** موعد افتراضي لمتابعة جديدة: غداً التاسعة صباحاً */
export function defaultFollowUpDue(now: Date = new Date()): string {
  return toLocalInputValue(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9, 0))
}

// ------------------------------------------------------
// البحث والتكرار
// ------------------------------------------------------
/** يوحّد رقم الهاتف للمقارنة: أرقام لاتينية فقط، وبدون 00963/+963/0 في البداية */
export function normalizePhone(raw: string): string {
  const latin = raw.replace(/[٠-٩]/g, ch => String(ch.charCodeAt(0) - 0x0660))
  let digits = latin.replace(/\D/g, '')
  if (digits.startsWith('00963')) digits = digits.slice(5)
  else if (digits.startsWith('963')) digits = digits.slice(3)
  return digits.replace(/^0+/, '')
}

/** أول سجل يشترك بنفس الهاتف (للتنبيه من التكرار لا للمنع: أفراد العائلة قد يتشاركون رقماً) */
export function findDuplicatePhone<T extends { id: string; phone: string }>(
  phone: string, rows: T[], ignoreId?: string,
): T | undefined {
  const target = normalizePhone(phone)
  if (target.length < 6) return undefined
  return rows.find(r => r.id !== ignoreId && normalizePhone(r.phone) === target)
}

export function customerSearchText(c: Customer): string {
  return normalizeArabic(`${c.name} ${c.company_name} ${c.phone} ${c.phone_secondary} ${c.email}`)
}

export function leadSearchText(l: Lead): string {
  return normalizeArabic(`${l.name} ${l.phone} ${l.email} ${l.interest}`)
}

/** رابط واتساب من رقم محلي سوري (يُحوَّل إلى الصيغة الدولية)؛ null إن لم يصلح */
export function whatsappLink(phone: string): string | null {
  const n = normalizePhone(phone)
  if (n.length < 8) return null
  return `https://wa.me/963${n}`
}

// ------------------------------------------------------
// أخطاء قاعدة البيانات بالعربية
// ------------------------------------------------------
export function crmErrorMessage(raw: string | null | undefined): string {
  const message = raw ?? ''
  if (/leads_lost_needs_reason/.test(message)) return 'اكتب سبب خسارة الصفقة'
  if (/_has_contact/.test(message)) return 'أدخل رقم هاتف أو بريداً إلكترونياً على الأقل'
  if (/customer_contacts_one_primary/.test(message)) return 'لهذا العميل جهة اتصال رئيسية بالفعل'
  if (/NOT_AUTHORIZED|row-level security|permission denied/i.test(message)) return 'لا تملك صلاحية تنفيذ هذا الإجراء'
  if (/LEAD_NOT_FOUND/.test(message)) return 'العميل المحتمل غير موجود'
  if (!message) return 'تعذّر تنفيذ العملية'
  return message
}

// ------------------------------------------------------
// نماذج وتحقق
// ------------------------------------------------------
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE = /^[0-9+٠-٩\s-]{6,}$/

export interface CustomerForm {
  customer_type: CustomerType
  name: string
  company_name: string
  phone: string
  phone_secondary: string
  email: string
  governorate: string
  address: string
  source: ContactSource
  notes: string
}

export const EMPTY_CUSTOMER_FORM: CustomerForm = {
  customer_type: 'individual', name: '', company_name: '', phone: '', phone_secondary: '',
  email: '', governorate: '', address: '', source: 'other', notes: '',
}

export type CustomerErrors = Partial<Record<keyof CustomerForm, string>>

export function validateCustomer(form: CustomerForm): CustomerErrors {
  const e: CustomerErrors = {}
  if (form.name.trim().length < 2) e.name = 'أدخل اسم العميل'
  if (form.customer_type === 'company' && form.company_name.trim().length < 2) e.company_name = 'أدخل اسم الشركة'
  const phone = form.phone.trim()
  const email = form.email.trim()
  if (!phone && !email) e.phone = 'أدخل رقم هاتف أو بريداً إلكترونياً'
  if (phone && !PHONE.test(phone)) e.phone = 'رقم هاتف غير صالح'
  if (form.phone_secondary.trim() && !PHONE.test(form.phone_secondary.trim())) e.phone_secondary = 'رقم هاتف غير صالح'
  if (email && !EMAIL.test(email)) e.email = 'بريد إلكتروني غير صالح'
  return e
}

export interface LeadForm {
  name: string
  phone: string
  email: string
  governorate: string
  source: ContactSource
  interest: string
  expected_value: string
  currency: string
  expected_close_date: string
  notes: string
}

export const EMPTY_LEAD_FORM: LeadForm = {
  name: '', phone: '', email: '', governorate: '', source: 'other', interest: '',
  expected_value: '', currency: 'SYP', expected_close_date: '', notes: '',
}

export type LeadErrors = Partial<Record<keyof LeadForm, string>>

export function validateLead(form: LeadForm): LeadErrors {
  const e: LeadErrors = {}
  if (form.name.trim().length < 2) e.name = 'أدخل اسم العميل المحتمل'
  const phone = form.phone.trim()
  const email = form.email.trim()
  if (!phone && !email) e.phone = 'أدخل رقم هاتف أو بريداً إلكترونياً'
  if (phone && !PHONE.test(phone)) e.phone = 'رقم هاتف غير صالح'
  if (email && !EMAIL.test(email)) e.email = 'بريد إلكتروني غير صالح'
  const value = form.expected_value.trim()
  if (value && (!Number.isFinite(Number(value)) || Number(value) < 0)) e.expected_value = 'القيمة رقم موجب'
  if (!/^[A-Z]{3}$/.test(form.currency)) e.currency = 'رمز عملة غير صالح'
  return e
}

export interface FollowUpForm {
  title: string
  note: string
  due_at: string
}

export type FollowUpErrors = Partial<Record<keyof FollowUpForm, string>>

export function validateFollowUp(form: FollowUpForm): FollowUpErrors {
  const e: FollowUpErrors = {}
  if (form.title.trim().length < 2) e.title = 'اكتب عنوان المتابعة'
  if (!fromLocalInputValue(form.due_at)) e.due_at = 'حدّد موعد المتابعة'
  return e
}

export interface ContactForm {
  name: string
  job_title: string
  phone: string
  email: string
  is_primary: boolean
}

export const EMPTY_CONTACT_FORM: ContactForm = { name: '', job_title: '', phone: '', email: '', is_primary: false }
export type ContactErrors = Partial<Record<keyof ContactForm, string>>

export function validateContact(form: ContactForm): ContactErrors {
  const e: ContactErrors = {}
  if (form.name.trim().length < 2) e.name = 'أدخل اسم جهة الاتصال'
  const phone = form.phone.trim()
  const email = form.email.trim()
  if (!phone && !email) e.phone = 'أدخل رقم هاتف أو بريداً إلكترونياً'
  if (phone && !PHONE.test(phone)) e.phone = 'رقم هاتف غير صالح'
  if (email && !EMAIL.test(email)) e.email = 'بريد إلكتروني غير صالح'
  return e
}

export function hasAnyError(errors: Record<string, string | undefined>): boolean {
  return Object.values(errors).some(Boolean)
}
