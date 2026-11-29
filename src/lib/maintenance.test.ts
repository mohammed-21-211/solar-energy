import { describe, expect, it } from 'vitest'
import {
  ACTIVE_TICKET_STATUSES, EMPTY_TICKET_FORM, EMPTY_WARRANTY_FORM, activeTicketsByTechnician, allowedTicketTransitions,
  assignableTechnicians, canDeleteTicket, computeWarrantyEnd, createTicketPayload, eventSummary, isTicketClosed,
  isTicketOverdue, maintenanceErrorMessage, summarizeTickets, summarizeWarranties, transitionBlocker, transitionNoteKind,
  updateTicketPayload, validateTicket, validateWarranty, warrantyCoversToday, warrantyDaysLeft, warrantyPayload,
  warrantyState, warrantyToForm, ticketToForm,
} from './maintenance'
import type { MaintenanceTicket, TeamMember, Warranty } from '../types'

const ticket = (over: Partial<MaintenanceTicket> = {}): MaintenanceTicket => ({
  id: 't1', organization_id: 'o', ticket_number: 'T-2026-0001', title: 'عطل', description: '', category: 'inverter',
  ticket_type: 'corrective', priority: 'normal', status: 'open', customer_id: 'c1', project_id: null, warranty_id: null,
  warranty_covered: null, assignee_id: null, scheduled_date: null, governorate: '', site_address: '', resolution: '',
  resolved_at: null, closed_at: null, cancel_reason: '', created_at: '', updated_at: '', ...over,
})
const warranty = (over: Partial<Warranty> = {}): Warranty => ({
  id: 'w1', organization_id: 'o', customer_id: 'c1', project_id: null, item_name: 'محوّل', serial_number: '', coverage_type: 'product',
  start_date: '2026-01-01', months: 12, end_date: '2027-01-01', status: 'active', void_reason: '', voided_at: null, notes: '',
  created_at: '', updated_at: '', ...over,
})
const tech = (id: string, active = true): TeamMember => ({
  id, organization_id: 'o', full_name: `فني ${id}`, phone: '', specialty: 'technician', notes: '', is_active: active,
  created_at: '', updated_at: '',
})

describe('انتقالات حالة التذكرة (مطابقة لدالة القاعدة)', () => {
  it('كل حالة وما تسمح به', () => {
    expect(allowedTicketTransitions('open')).toEqual(['in_progress', 'waiting_parts', 'cancelled'])
    expect(allowedTicketTransitions('in_progress')).toEqual(['waiting_parts', 'resolved', 'cancelled'])
    expect(allowedTicketTransitions('waiting_parts')).toEqual(['in_progress', 'cancelled'])
    expect(allowedTicketTransitions('resolved')).toEqual(['closed', 'in_progress'])
    expect(allowedTicketTransitions('closed')).toEqual(['in_progress'])
    expect(allowedTicketTransitions('cancelled')).toEqual([])
  })
  it('لا حل ولا إغلاق من «مفتوحة»', () => {
    expect(allowedTicketTransitions('open')).not.toContain('resolved')
    expect(allowedTicketTransitions('open')).not.toContain('closed')
  })
  it('التجميد والحذف', () => {
    expect(isTicketClosed('closed')).toBe(true)
    expect(isTicketClosed('cancelled')).toBe(true)
    expect(isTicketClosed('resolved')).toBe(false)
    expect(canDeleteTicket('open')).toBe(true)
    expect(canDeleteTicket('cancelled')).toBe(true)
    expect(canDeleteTicket('in_progress')).toBe(false)
    expect(canDeleteTicket('closed')).toBe(false)
  })
  it('ما يلزم لكل انتقال', () => {
    expect(transitionNoteKind('resolved')).toBe('resolution')
    expect(transitionNoteKind('cancelled')).toBe('reason')
    expect(transitionNoteKind('closed')).toBe('optional')
    expect(transitionBlocker({ assignee_id: null }, 'in_progress')).toMatch(/أسنِد/)
    expect(transitionBlocker({ assignee_id: 'm1' }, 'in_progress')).toBeNull()
    expect(transitionBlocker({ assignee_id: null }, 'waiting_parts')).toBeNull()
  })
})

describe('مواعيد الزيارات', () => {
  it('الفعّالة التي فات موعدها فقط', () => {
    expect(isTicketOverdue(ticket({ scheduled_date: '2026-11-01' }), '2026-11-29')).toBe(true)
    expect(isTicketOverdue(ticket({ scheduled_date: '2026-11-29' }), '2026-11-29')).toBe(false)
    expect(isTicketOverdue(ticket({ scheduled_date: null }), '2026-11-29')).toBe(false)
    expect(isTicketOverdue(ticket({ scheduled_date: '2026-11-01', status: 'resolved' }), '2026-11-29')).toBe(false)
    expect(isTicketOverdue(ticket({ scheduled_date: '2026-11-01', status: 'cancelled' }), '2026-11-29')).toBe(false)
  })
})

describe('حالة الضمان المشتقة من التاريخ', () => {
  const today = '2026-06-15'
  it('ساري / ينتهي قريباً / منتهٍ / لم يبدأ / مُبطَل', () => {
    expect(warrantyState(warranty({ start_date: '2026-01-01', end_date: '2027-01-01' }), today)).toBe('active')
    expect(warrantyState(warranty({ start_date: '2025-07-01', end_date: '2026-07-01' }), today)).toBe('expiring')
    expect(warrantyState(warranty({ start_date: '2025-01-01', end_date: '2026-01-01' }), today)).toBe('expired')
    expect(warrantyState(warranty({ start_date: '2026-09-01', end_date: '2027-09-01' }), today)).toBe('upcoming')
    expect(warrantyState(warranty({ status: 'void', void_reason: 'x' }), today)).toBe('void')
  })
  it('يوم النهاية نفسه ما زال ساري المفعول (شاملة) وبعده بيوم منتهٍ', () => {
    const w = warranty({ start_date: '2025-06-15', end_date: '2026-06-15' })
    expect(warrantyDaysLeft(w, today)).toBe(0)
    expect(warrantyState(w, today)).toBe('expiring')
    expect(warrantyCoversToday(w, today)).toBe(true)
    expect(warrantyState(w, '2026-06-16')).toBe('expired')
    expect(warrantyCoversToday(w, '2026-06-16')).toBe(false)
  })
  it('حدّ «ينتهي قريباً» 30 يوماً بالضبط', () => {
    expect(warrantyState(warranty({ start_date: '2025-01-01', end_date: '2026-07-15' }), today)).toBe('expiring')
    expect(warrantyState(warranty({ start_date: '2025-01-01', end_date: '2026-07-16' }), today)).toBe('active')
  })
  it('المُبطَل والذي لم يبدأ لا يغطيان تذكرة اليوم', () => {
    expect(warrantyCoversToday(warranty({ status: 'void' }), today)).toBe(false)
    expect(warrantyCoversToday(warranty({ start_date: '2026-09-01', end_date: '2027-09-01' }), today)).toBe(false)
    expect(warrantyCoversToday(warranty(), today)).toBe(true)
  })
  it('الأيام المتبقية سالبة بعد الانتهاء', () => {
    expect(warrantyDaysLeft(warranty({ end_date: '2026-06-10' }), today)).toBe(-5)
  })
  it('ملخص الضمانات', () => {
    const s = summarizeWarranties([
      warranty({ start_date: '2026-01-01', end_date: '2027-01-01' }),
      warranty({ start_date: '2025-07-01', end_date: '2026-07-01' }),
      warranty({ start_date: '2025-01-01', end_date: '2026-01-01' }),
      warranty({ status: 'void' }),
    ], today)
    expect(s).toEqual({ active: 1, expiring: 1, expired: 1, upcoming: 0, void: 1 })
  })
})

describe('حساب نهاية الضمان (يطابق القاعدة)', () => {
  it('البداية + الأشهر', () => {
    expect(computeWarrantyEnd('2026-01-01', 12)).toBe('2027-01-01')
    expect(computeWarrantyEnd('2026-06-15', 24)).toBe('2028-06-15')
    expect(computeWarrantyEnd('2026-11-29', 3)).toBe('2027-02-28')
  })
  it('الشهر الأقصر يقصّ اليوم', () => {
    expect(computeWarrantyEnd('2026-01-31', 1)).toBe('2026-02-28')
    expect(computeWarrantyEnd('2027-01-31', 1)).toBe('2027-02-28')
    expect(computeWarrantyEnd('2027-12-31', 2)).toBe('2028-02-29')
    expect(computeWarrantyEnd('2026-01-31', 24)).toBe('2028-01-31')
  })
  it('مدخلات غير صالحة', () => {
    expect(computeWarrantyEnd('', 12)).toBeNull()
    expect(computeWarrantyEnd('2026-01-01', 0)).toBeNull()
    expect(computeWarrantyEnd('2026-01-01', 1.5)).toBeNull()
  })
})

describe('الفنيون وأحمالهم', () => {
  it('يعدّ التذاكر الفعّالة فقط لكل فني', () => {
    const m = activeTicketsByTechnician([
      ticket({ assignee_id: 'a', status: 'open' }), ticket({ assignee_id: 'a', status: 'in_progress' }),
      ticket({ assignee_id: 'a', status: 'resolved' }), ticket({ assignee_id: 'b', status: 'waiting_parts' }),
      ticket({ assignee_id: null }), ticket({ assignee_id: 'b', status: 'cancelled' }),
    ])
    expect(m.get('a')).toBe(2)
    expect(m.get('b')).toBe(1)
    expect(m.size).toBe(2)
  })
  it('المتاحون للإسناد: النشطون، والمسنَد حالياً ولو أُرشف', () => {
    const list = [tech('1'), tech('2', false), tech('3', false)]
    expect(assignableTechnicians(list, null).map(m => m.id)).toEqual(['1'])
    expect(assignableTechnicians(list, '2').map(m => m.id)).toEqual(['1', '2'])
  })
  it('ملخص التذاكر', () => {
    const s = summarizeTickets([
      ticket({ priority: 'urgent' }),
      ticket({ priority: 'high', assignee_id: 'a', status: 'in_progress', scheduled_date: '2026-11-01' }),
      ticket({ priority: 'low', assignee_id: 'a', status: 'resolved' }),
    ], '2026-11-29')
    expect(s).toEqual({ active: 2, urgent: 2, overdue: 1, unassigned: 1 })
    expect(ACTIVE_TICKET_STATUSES).toEqual(['open', 'in_progress', 'waiting_parts'])
  })
})

describe('النماذج والتحقق', () => {
  it('التذكرة: العنوان إلزامي والعميل عند الإنشاء', () => {
    expect(validateTicket(EMPTY_TICKET_FORM, true)).toEqual({ title: 'أدخل عنوان التذكرة', customer_id: 'اختر العميل' })
    expect(validateTicket({ ...EMPTY_TICKET_FORM, title: 'عطل', customer_id: 'c1' }, true)).toEqual({})
  })
  it('العميل غير مطلوب إن وُجد ضمان أو مشروع (الخادم يستنتجه) ولا عند التعديل', () => {
    expect(validateTicket({ ...EMPTY_TICKET_FORM, title: 'عطل', warranty_id: 'w1' }, true)).toEqual({})
    expect(validateTicket({ ...EMPTY_TICKET_FORM, title: 'عطل', project_id: 'p1' }, true)).toEqual({})
    expect(validateTicket({ ...EMPTY_TICKET_FORM, title: 'عطل' }, false)).toEqual({})
  })
  it('الزيارة الوقائية تحتاج موعداً', () => {
    const f = { ...EMPTY_TICKET_FORM, title: 'فحص', customer_id: 'c1', ticket_type: 'preventive' as const }
    expect(validateTicket(f, true).scheduled_date).toBeTruthy()
    expect(validateTicket({ ...f, scheduled_date: '2027-01-01' }, true)).toEqual({})
  })
  it('حمولة الإنشاء تحوّل الفارغ إلى null وتقصّ النص', () => {
    const p = createTicketPayload({ ...EMPTY_TICKET_FORM, title: '  عطل  ', customer_id: 'c1', site_address: ' الرقة ' })
    expect(p).toMatchObject({ title: 'عطل', customer_id: 'c1', project_id: null, warranty_id: null, assignee_id: null, scheduled_date: null, site_address: 'الرقة' })
  })
  it('حمولة التعديل لا تحوي العميل ولا المشروع ولا الضمان ولا الحالة', () => {
    const p = updateTicketPayload({ ...EMPTY_TICKET_FORM, title: 'عطل', customer_id: 'c1', warranty_id: 'w1' })
    expect(Object.keys(p).sort()).toEqual(
      ['assignee_id', 'category', 'description', 'governorate', 'priority', 'scheduled_date', 'site_address', 'ticket_type', 'title'])
  })
  it('نموذج التذكرة يعيد ما في السجل', () => {
    expect(ticketToForm(ticket({ title: 'س', scheduled_date: '2026-12-01' }))).toMatchObject({ title: 'س', scheduled_date: '2026-12-01', customer_id: 'c1' })
  })
  it('الضمان: العميل والمعدّة والبداية والمدة', () => {
    expect(Object.keys(validateWarranty(EMPTY_WARRANTY_FORM)).sort()).toEqual(['customer_id', 'item_name', 'start_date'])
    const ok = { ...EMPTY_WARRANTY_FORM, customer_id: 'c1', item_name: 'ألواح', start_date: '2026-01-01' }
    expect(validateWarranty(ok)).toEqual({})
    expect(validateWarranty({ ...ok, months: '0' }).months).toBeTruthy()
    expect(validateWarranty({ ...ok, months: '601' }).months).toBeTruthy()
    expect(validateWarranty({ ...ok, months: '12.5' }).months).toBeTruthy()
    expect(validateWarranty({ ...ok, months: '600' })).toEqual({})
  })
  it('حمولة الضمان لا تحوي تاريخ النهاية (تُحسب في القاعدة)', () => {
    const p = warrantyPayload({ ...EMPTY_WARRANTY_FORM, customer_id: 'c1', item_name: ' ألواح ', start_date: '2026-01-01', months: '24' })
    expect(p).toMatchObject({ item_name: 'ألواح', months: 24, project_id: null })
    expect('end_date' in p).toBe(false)
    expect(warrantyToForm(warranty({ months: 36 })).months).toBe('36')
  })
})

describe('سجل التذكرة', () => {
  it('نص كل نوع حدث', () => {
    expect(eventSummary({ kind: 'created', body: '', from_status: null, to_status: 'open' })).toBe('أُنشئت التذكرة')
    expect(eventSummary({ kind: 'assigned', body: 'أُسنِدت إلى أنس', from_status: null, to_status: null })).toBe('أُسنِدت إلى أنس')
    expect(eventSummary({ kind: 'status', body: '', from_status: 'open', to_status: 'in_progress' })).toContain('«مفتوحة» إلى «قيد المعالجة»')
    expect(eventSummary({ kind: 'note', body: 'اتصلت بالعميل', from_status: null, to_status: null })).toBe('اتصلت بالعميل')
  })
})

describe('رسائل أخطاء القاعدة بالعربية', () => {
  it('الأخطاء المعروفة', () => {
    expect(maintenanceErrorMessage('INVALID_TRANSITION')).toMatch(/غير مسموح/)
    expect(maintenanceErrorMessage('ASSIGNEE_REQUIRED')).toMatch(/أسنِد/)
    expect(maintenanceErrorMessage('RESOLUTION_REQUIRED')).toMatch(/وصف الحل/)
    expect(maintenanceErrorMessage('CANCEL_REASON_REQUIRED')).toMatch(/سبب/)
    expect(maintenanceErrorMessage('TICKET_CLOSED')).toMatch(/مغلقة/)
    expect(maintenanceErrorMessage('ASSIGNEE_INACTIVE')).toMatch(/مؤرشف/)
    expect(maintenanceErrorMessage('WARRANTY_VOID')).toMatch(/مُبطَل/)
    expect(maintenanceErrorMessage('violates foreign key constraint "tickets_warranty_fk"')).toMatch(/أبطِله/)
    expect(maintenanceErrorMessage('permission denied for table')).toMatch(/صلاحية/)
  })
  it('خطأ مجهول يمرّ كما هو والفارغ برسالة عامة', () => {
    expect(maintenanceErrorMessage('شيء غريب')).toBe('شيء غريب')
    expect(maintenanceErrorMessage('')).toBe('تعذّرت العملية')
    expect(maintenanceErrorMessage(null)).toBe('تعذّرت العملية')
  })
})
