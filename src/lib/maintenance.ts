// ======================================================
// الصيانة (المرحلة 8) — منطق خالص بلا React
//
// ⚠️ المرجع الملزِم هو القاعدة (الترحيل 11): الانتقالات المسموحة، شروطها، تجميد المغلقة، لقطة التغطية بالضمان.
// ما هنا للعرض والتحقق قبل الإرسال وحساب الحالات المشتقة (انتهاء الضمان، التأخر).
// نهاية الضمان تُحسب في القاعدة؛ computeWarrantyEnd هنا للمعاينة في النموذج فقط وتطابق قاعدة القاعدة
// (الشهر الأقصر يقصّ اليوم: 31 يناير + شهر = 28 فبراير).
// ======================================================

import { parseDecimal } from './quotes'
import { daysLate } from './projects'
import type { BadgeTone } from './status'
import type {
  MaintenanceTicket, TeamMember, TicketCategory, TicketEvent, TicketPriority, TicketStatus, TicketType, Warranty,
  WarrantyCoverage,
} from '../types'

// ------------------------------------------------------
// التسميات والألوان (مصدر واحد)
// ------------------------------------------------------
export const TICKET_STATUS_META: Record<TicketStatus, { label: string; tone: BadgeTone }> = {
  open:          { label: 'مفتوحة',        tone: 'info' },
  in_progress:   { label: 'قيد المعالجة',  tone: 'primary' },
  waiting_parts: { label: 'بانتظار قطع',   tone: 'warning' },
  resolved:      { label: 'تم الحل',       tone: 'success' },
  closed:        { label: 'مغلقة',         tone: 'neutral' },
  cancelled:     { label: 'ملغاة',         tone: 'danger' },
}
export const TICKET_STATUS_LIST = Object.keys(TICKET_STATUS_META) as TicketStatus[]

export const TICKET_PRIORITY_META: Record<TicketPriority, { label: string; tone: BadgeTone }> = {
  low:    { label: 'منخفضة', tone: 'neutral' },
  normal: { label: 'عادية',  tone: 'info' },
  high:   { label: 'عالية',  tone: 'warning' },
  urgent: { label: 'عاجلة',  tone: 'danger' },
}
export const TICKET_PRIORITY_LIST = Object.keys(TICKET_PRIORITY_META) as TicketPriority[]

export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  inverter: 'المحوّل (Inverter)',
  battery: 'البطاريات',
  panels: 'الألواح',
  wiring: 'الكابلات والتمديدات',
  monitoring: 'المراقبة والتحكم',
  cleaning: 'تنظيف',
  inspection: 'فحص',
  other: 'أخرى',
}
export const TICKET_CATEGORY_LIST = Object.keys(TICKET_CATEGORY_LABELS) as TicketCategory[]

export const TICKET_TYPE_LABELS: Record<TicketType, string> = {
  corrective: 'إصلاحية (عطل)',
  preventive: 'وقائية (زيارة دورية)',
}
export const TICKET_TYPE_LIST = Object.keys(TICKET_TYPE_LABELS) as TicketType[]

export const COVERAGE_LABELS: Record<WarrantyCoverage, string> = {
  product: 'المنتج (عيوب التصنيع)',
  installation: 'التركيب',
  performance: 'الأداء',
  full: 'شامل',
}
export const COVERAGE_LIST = Object.keys(COVERAGE_LABELS) as WarrantyCoverage[]

// ------------------------------------------------------
// انتقالات حالة التذكرة (مطابقة لـ set_ticket_status)
// ------------------------------------------------------
export function allowedTicketTransitions(status: TicketStatus): TicketStatus[] {
  switch (status) {
    case 'open': return ['in_progress', 'waiting_parts', 'cancelled']
    case 'in_progress': return ['waiting_parts', 'resolved', 'cancelled']
    case 'waiting_parts': return ['in_progress', 'cancelled']
    case 'resolved': return ['closed', 'in_progress']
    case 'closed': return ['in_progress']
    default: return []
  }
}

/** التذاكر الفعّالة = التي لم تُحل بعد */
export const ACTIVE_TICKET_STATUSES: TicketStatus[] = ['open', 'in_progress', 'waiting_parts']

/** مغلقة أو ملغاة: لا تعديل على بياناتها (تفرضه القاعدة) */
export const isTicketClosed = (status: TicketStatus): boolean => status === 'closed' || status === 'cancelled'

/** الحذف مسموح للمفتوحة والملغاة فقط (سياسة RLS) */
export const canDeleteTicket = (status: TicketStatus): boolean => status === 'open' || status === 'cancelled'

/** ماذا يلزم لهذا الانتقال: وصف حل، سبب إلغاء، أو ملاحظة اختيارية */
export type TransitionNote = 'resolution' | 'reason' | 'optional'
export function transitionNoteKind(to: TicketStatus): TransitionNote {
  if (to === 'resolved') return 'resolution'
  if (to === 'cancelled') return 'reason'
  return 'optional'
}

/** ما يمنع الانتقال الآن (للعرض قبل أن يرفضه الخادم) */
export function transitionBlocker(t: Pick<MaintenanceTicket, 'assignee_id'>, to: TicketStatus): string | null {
  if (to === 'in_progress' && !t.assignee_id) return 'أسنِد التذكرة لفني قبل بدء العمل'
  return null
}

// ------------------------------------------------------
// المواعيد والتأخر
// ------------------------------------------------------
/** زيارة فات موعدها وما زالت فعّالة */
export function isTicketOverdue(t: Pick<MaintenanceTicket, 'status' | 'scheduled_date'>, today: string): boolean {
  return ACTIVE_TICKET_STATUSES.includes(t.status) && Boolean(t.scheduled_date) && (t.scheduled_date as string) < today
}

export function ticketDaysLate(t: Pick<MaintenanceTicket, 'scheduled_date'>, today: string): number | null {
  return daysLate(t.scheduled_date, today)
}

// ------------------------------------------------------
// الضمانات: الحالة مشتقة من التاريخ (لا تُخزَّن)
// ------------------------------------------------------
/** نافذة «ينتهي قريباً» بالأيام */
export const EXPIRING_SOON_DAYS = 30

export type WarrantyState = 'void' | 'upcoming' | 'active' | 'expiring' | 'expired'

export const WARRANTY_STATE_META: Record<WarrantyState, { label: string; tone: BadgeTone }> = {
  active:   { label: 'ساري',          tone: 'success' },
  expiring: { label: 'ينتهي قريباً',  tone: 'warning' },
  expired:  { label: 'منتهٍ',         tone: 'danger' },
  upcoming: { label: 'لم يبدأ بعد',   tone: 'info' },
  void:     { label: 'مُبطَل',        tone: 'neutral' },
}
export const WARRANTY_STATE_LIST = Object.keys(WARRANTY_STATE_META) as WarrantyState[]

/** عدد الأيام المتبقية حتى نهاية الضمان (شاملة: يوم النهاية نفسه = 0). سالب = انتهى */
export function warrantyDaysLeft(w: Pick<Warranty, 'end_date'>, today: string): number {
  // `0 - x` بدل `-x`: لا نريد -0 عند يوم النهاية نفسه
  return 0 - (daysLate(w.end_date, today) ?? 0)
}

export function warrantyState(
  w: Pick<Warranty, 'status' | 'start_date' | 'end_date'>, today: string, soonDays = EXPIRING_SOON_DAYS,
): WarrantyState {
  if (w.status === 'void') return 'void'
  if (w.end_date < today) return 'expired'
  if (w.start_date > today) return 'upcoming'
  return warrantyDaysLeft(w, today) <= soonDays ? 'expiring' : 'active'
}

/** هل يغطي الضمان تذكرة تُفتح اليوم؟ (نفس قاعدة create_ticket) */
export function warrantyCoversToday(w: Pick<Warranty, 'status' | 'start_date' | 'end_date'>, today: string): boolean {
  return w.status === 'active' && w.start_date <= today && today <= w.end_date
}

/** تاريخ النهاية للمعاينة: البداية + أشهر، مع قصّ اليوم إلى آخر يوم في الشهر الأقصر (كالقاعدة) */
export function computeWarrantyEnd(start: string, months: number): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(start)
  if (!m || !Number.isInteger(months) || months < 1) return null
  const y = Number(m[1]); const mo = Number(m[2]) - 1; const d = Number(m[3])
  const total = mo + months
  const ty = y + Math.floor(total / 12)
  const tm = ((total % 12) + 12) % 12
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate()
  const day = Math.min(d, lastDay)
  return `${String(ty).padStart(4, '0')}-${String(tm + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function summarizeWarranties(ws: Pick<Warranty, 'status' | 'start_date' | 'end_date'>[], today: string) {
  const out: Record<WarrantyState, number> = { active: 0, expiring: 0, expired: 0, upcoming: 0, void: 0 }
  for (const w of ws) out[warrantyState(w, today)]++
  return out
}

// ------------------------------------------------------
// الفنيون وأحمالهم
// ------------------------------------------------------
/** التذاكر الفعّالة لكل فني (لعرض الحِمل عند الإسناد) */
export function activeTicketsByTechnician(tickets: Pick<MaintenanceTicket, 'assignee_id' | 'status'>[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const t of tickets) {
    if (t.assignee_id && ACTIVE_TICKET_STATUSES.includes(t.status)) map.set(t.assignee_id, (map.get(t.assignee_id) ?? 0) + 1)
  }
  return map
}

/** الفنيون المتاحون للإسناد: النشطون، مع إبقاء المسنَد حالياً ولو أُرشف (ليظهر اسمه) */
export function assignableTechnicians(members: TeamMember[], currentId: string | null): TeamMember[] {
  return members.filter(m => m.is_active || m.id === currentId)
}

export function summarizeTickets(tickets: Pick<MaintenanceTicket, 'status' | 'priority' | 'assignee_id' | 'scheduled_date'>[], today: string) {
  const active = tickets.filter(t => ACTIVE_TICKET_STATUSES.includes(t.status))
  return {
    active: active.length,
    urgent: active.filter(t => t.priority === 'urgent' || t.priority === 'high').length,
    overdue: tickets.filter(t => isTicketOverdue(t, today)).length,
    unassigned: active.filter(t => !t.assignee_id).length,
  }
}

const PRIORITY_RANK: Record<TicketPriority, number> = { urgent: 0, high: 1, normal: 2, low: 3 }
export const ticketPriorityRank = (p: TicketPriority): number => PRIORITY_RANK[p]

// ------------------------------------------------------
// النماذج والتحقق
// ------------------------------------------------------
export interface TicketForm {
  title: string
  description: string
  category: TicketCategory
  ticket_type: TicketType
  priority: TicketPriority
  customer_id: string
  project_id: string
  warranty_id: string
  assignee_id: string
  scheduled_date: string
  governorate: string
  site_address: string
}

export const EMPTY_TICKET_FORM: TicketForm = {
  title: '', description: '', category: 'other', ticket_type: 'corrective', priority: 'normal',
  customer_id: '', project_id: '', warranty_id: '', assignee_id: '', scheduled_date: '', governorate: '', site_address: '',
}

export function ticketToForm(t: MaintenanceTicket): TicketForm {
  return {
    title: t.title, description: t.description, category: t.category, ticket_type: t.ticket_type, priority: t.priority,
    customer_id: t.customer_id ?? '', project_id: t.project_id ?? '', warranty_id: t.warranty_id ?? '',
    assignee_id: t.assignee_id ?? '', scheduled_date: t.scheduled_date ?? '', governorate: t.governorate, site_address: t.site_address,
  }
}

export type TicketErrors = Partial<Record<'title' | 'customer_id' | 'scheduled_date', string>>

export function validateTicket(form: TicketForm, creating: boolean): TicketErrors {
  const e: TicketErrors = {}
  if (!form.title.trim()) e.title = 'أدخل عنوان التذكرة'
  // العميل إلزامي عند الإنشاء (الضمان أو المشروع قد يحدّدانه في الخادم أيضاً)
  if (creating && !form.customer_id && !form.warranty_id && !form.project_id) e.customer_id = 'اختر العميل'
  if (form.ticket_type === 'preventive' && !form.scheduled_date) e.scheduled_date = 'الزيارة الوقائية تحتاج موعداً'
  return e
}

/** حمولة create_ticket */
export function createTicketPayload(f: TicketForm) {
  return {
    title: f.title.trim(), description: f.description.trim(), category: f.category, ticket_type: f.ticket_type,
    priority: f.priority, customer_id: f.customer_id || null, project_id: f.project_id || null,
    warranty_id: f.warranty_id || null, assignee_id: f.assignee_id || null, scheduled_date: f.scheduled_date || null,
    governorate: f.governorate, site_address: f.site_address.trim(),
  }
}

/** الحقول القابلة للتعديل مباشرة (العميل والمشروع والضمان والحالة لا تُعدَّل بعد الإنشاء: الخادم يرفضها) */
export function updateTicketPayload(f: TicketForm) {
  const p = createTicketPayload(f)
  return {
    title: p.title, description: p.description, category: p.category, ticket_type: p.ticket_type, priority: p.priority,
    assignee_id: p.assignee_id, scheduled_date: p.scheduled_date, governorate: p.governorate, site_address: p.site_address,
  }
}

export interface WarrantyForm {
  customer_id: string
  project_id: string
  item_name: string
  serial_number: string
  coverage_type: WarrantyCoverage
  start_date: string
  months: string
  notes: string
}

export const EMPTY_WARRANTY_FORM: WarrantyForm = {
  customer_id: '', project_id: '', item_name: '', serial_number: '', coverage_type: 'product', start_date: '', months: '12', notes: '',
}

export const warrantyToForm = (w: Warranty): WarrantyForm => ({
  customer_id: w.customer_id ?? '', project_id: w.project_id ?? '', item_name: w.item_name, serial_number: w.serial_number,
  coverage_type: w.coverage_type, start_date: w.start_date, months: String(w.months), notes: w.notes,
})

export type WarrantyErrors = Partial<Record<'customer_id' | 'item_name' | 'start_date' | 'months', string>>

export function validateWarranty(f: WarrantyForm): WarrantyErrors {
  const e: WarrantyErrors = {}
  if (!f.customer_id) e.customer_id = 'اختر العميل'
  if (!f.item_name.trim()) e.item_name = 'أدخل اسم المعدّة أو الخدمة المضمونة'
  if (!f.start_date) e.start_date = 'أدخل تاريخ بداية الضمان'
  const months = parseDecimal(f.months)
  if (!Number.isInteger(months) || months < 1 || months > 600) e.months = 'أدخل مدة بالأشهر بين 1 و600'
  return e
}

export function warrantyPayload(f: WarrantyForm) {
  return {
    customer_id: f.customer_id || null, project_id: f.project_id || null, item_name: f.item_name.trim(),
    serial_number: f.serial_number.trim(), coverage_type: f.coverage_type, start_date: f.start_date,
    months: parseDecimal(f.months), notes: f.notes.trim(),
  }
}

export const hasErrors = (e: object) => Object.keys(e).length > 0

// ------------------------------------------------------
// البحث وعرض السجل
// ------------------------------------------------------
export function ticketSearchText(t: MaintenanceTicket, customerName = ''): string {
  return [t.ticket_number, t.title, customerName, t.site_address, TICKET_CATEGORY_LABELS[t.category]].join(' ')
}

export function warrantySearchText(w: Warranty, customerName = ''): string {
  return [w.item_name, w.serial_number, customerName, COVERAGE_LABELS[w.coverage_type]].join(' ')
}

/** نص حدث في سجل التذكرة */
export function eventSummary(e: Pick<TicketEvent, 'kind' | 'body' | 'from_status' | 'to_status'>): string {
  switch (e.kind) {
    case 'created': return 'أُنشئت التذكرة'
    case 'assigned': return e.body
    case 'status': {
      const to = e.to_status ? TICKET_STATUS_META[e.to_status].label : ''
      const from = e.from_status ? TICKET_STATUS_META[e.from_status].label : ''
      return from ? `تغيّرت الحالة من «${from}» إلى «${to}»` : `الحالة: ${to}`
    }
    default: return e.body
  }
}

// ------------------------------------------------------
// أخطاء القاعدة بالعربية
// ------------------------------------------------------
export function maintenanceErrorMessage(raw: string | null | undefined): string {
  const m = raw ?? ''
  if (/INVALID_TRANSITION/.test(m)) return 'هذا الانتقال غير مسموح لحالة التذكرة الحالية'
  if (/ASSIGNEE_REQUIRED/.test(m)) return 'أسنِد التذكرة لفني قبل بدء العمل'
  if (/RESOLUTION_REQUIRED/.test(m)) return 'اكتب وصف الحل قبل تسجيل الحل'
  if (/CANCEL_REASON_REQUIRED/.test(m)) return 'اذكر سبب إلغاء التذكرة'
  if (/TICKET_CLOSED/.test(m)) return 'التذكرة مغلقة أو ملغاة. أعد فتح المغلقة أولاً لتعديلها'
  if (/ASSIGNEE_INACTIVE/.test(m)) return 'هذا الفني مؤرشف. اختر فنياً نشطاً'
  if (/MEMBER_NOT_FOUND/.test(m)) return 'الفني غير موجود'
  if (/WARRANTY_CUSTOMER_MISMATCH/.test(m)) return 'عميل الضمان غير عميل التذكرة'
  if (/WARRANTY_PROJECT_MISMATCH/.test(m)) return 'مشروع الضمان غير مشروع التذكرة'
  if (/PROJECT_CUSTOMER_MISMATCH/.test(m)) return 'عميل المشروع غير عميل التذكرة'
  if (/WARRANTY_NOT_FOUND/.test(m)) return 'الضمان غير موجود'
  if (/WARRANTY_VOID/.test(m)) return 'الضمان مُبطَل ولا يمكن تعديله أو إبطاله مرة أخرى'
  if (/VOID_REASON_REQUIRED/.test(m)) return 'اذكر سبب إبطال الضمان'
  if (/PROJECT_NOT_FOUND/.test(m)) return 'المشروع غير موجود'
  if (/CUSTOMER_REQUIRED/.test(m)) return 'اختر العميل'
  if (/CUSTOMER_NOT_FOUND/.test(m)) return 'العميل غير موجود'
  if (/TICKET_NOT_FOUND/.test(m)) return 'التذكرة غير موجودة'
  if (/TITLE_REQUIRED/.test(m)) return 'أدخل عنوان التذكرة'
  if (/FIELD_TOO_LONG/.test(m)) return 'أحد الحقول أطول من المسموح'
  if (/tickets_preventive_needs_date/.test(m)) return 'الزيارة الوقائية تحتاج موعداً'
  if (/tickets_warranty_fk/.test(m)) return 'للضمان تذاكر ولا يُحذف. أبطِله بدلاً من ذلك'
  if (/tickets_assignee_fk/.test(m)) return 'لهذا الفني تذاكر ولا يُحذف. أرشِفه بدلاً من ذلك'
  if (/warranties_months_valid/.test(m)) return 'مدة الضمان يجب أن تكون بين 1 و600 شهر'
  if (/NOT_AUTHENTICATED/.test(m)) return 'يجب تسجيل الدخول أولاً'
  if (/NOT_AUTHORIZED|row-level security|permission denied/i.test(m)) return 'لا تملك صلاحية تنفيذ هذا الإجراء'
  if (!m) return 'تعذّرت العملية'
  return m
}
