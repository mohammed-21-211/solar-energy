import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { AuditEntry } from '../../lib/audit'
import type { ExchangeRate } from '../../lib/exchangeRates'
import type { StaffMember } from '../../lib/staff'

// ======================================================
// صفحات المرحلة 10 (الموظفون والأدوار، سجل التدقيق، أسعار الصرف) معزولة عن Supabase.
// ======================================================

const staffRow = (over: Partial<StaffMember> = {}): StaffMember => ({
  user_id: 'u1', full_name: 'سلمى البائعة', email: 'salma@example.test', role: 'sales', created_at: '2026-11-01T10:00:00Z', ...over,
})
const rate = (over: Partial<ExchangeRate> = {}): ExchangeRate => ({
  id: 'r1', organization_id: 'org', effective_on: '2026-11-20', syp_per_usd: 15200, note: 'مصرف', created_at: '', ...over,
})
const entry = (over: Partial<AuditEntry> = {}): AuditEntry => ({
  id: 1, organization_id: 'org', occurred_at: '2026-11-29T09:30:00Z', actor_id: 'a', actor_name: 'المدير', action: 'update',
  table_name: 'company_settings', record_id: 'org', changed_columns: ['name', 'phone'],
  old_data: { name: 'شمس', phone: '' }, new_data: { name: 'شمس الشام', phone: '0944' }, ...over,
})

const state = {
  staff: [] as StaffMember[], rates: [] as ExchangeRate[], entries: [] as AuditEntry[],
  missing: false, hasMore: false, found: null as { id: string; full_name: string; email: string } | null,
}
const refetch = vi.fn()
const ok = { error: null as string | null }
const staffActions = {
  isSubmitting: false,
  findUser: vi.fn(async (_e: string) => ({ ...ok, user: state.found })),
  setRole: vi.fn(async (_id: string, _r: string | null) => ({ ...ok })),
}
const rateActions = {
  isSubmitting: false,
  saveRate: vi.fn(async (_id: string | null, _f: unknown) => ({ ...ok })),
  deleteRate: vi.fn(async (_id: string) => ({ ...ok })),
}
const loadMore = vi.fn()
const auditFilters: { table: string; action: string }[] = []

vi.mock('../../hooks/useStaff', () => ({
  useStaff: () => ({ staff: state.staff, isLoading: false, error: null, missingTable: state.missing, refetch }),
  useStaffActions: () => staffActions,
}))
vi.mock('../../hooks/useExchangeRates', () => ({
  useExchangeRates: () => ({ rates: state.rates, isLoading: false, error: null, missingTable: state.missing, refetch }),
  useExchangeRateActions: () => rateActions,
}))
vi.mock('../../hooks/useAudit', () => ({
  AUDIT_PAGE_SIZE: 50,
  useAuditLog: (f: { table: string; action: string }) => {
    auditFilters.push(f)
    return { entries: state.entries, isLoading: false, isLoadingMore: false, error: null, missingTable: state.missing, hasMore: state.hasMore, loadMore, refetch }
  },
}))
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }))

import toast from 'react-hot-toast'
import AdminStaff from './Staff'
import AdminExchangeRates from './ExchangeRates'
import AdminAuditLog from './AuditLog'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/admin/staff" element={<AdminStaff />} />
        <Route path="/admin/exchange-rates" element={<AdminExchangeRates />} />
        <Route path="/admin/audit" element={<AdminAuditLog />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  Object.assign(state, { staff: [], rates: [], entries: [], missing: false, hasMore: false, found: null })
  auditFilters.length = 0
  vi.clearAllMocks()
})

describe('الموظفون والأدوار', () => {
  it('حالة فارغة ومصفوفة الأدوار ظاهرة', () => {
    renderAt('/admin/staff')
    expect(screen.getByText('لا موظفين بعد')).toBeInTheDocument()
    const matrix = screen.getByRole('table', { name: 'صلاحيات الأدوار حسب القسم' })
    expect(within(matrix).getByRole('columnheader', { name: 'مبيعات' })).toBeInTheDocument()
    expect(within(matrix).getByRole('rowheader', { name: 'التكلفة والربح وأسعار الشراء' })).toBeInTheDocument()
  })

  it('المصفوفة تعرض التكلفة للمحاسب ومدير التشغيل فقط', () => {
    renderAt('/admin/staff')
    const row = screen.getByRole('rowheader', { name: 'التكلفة والربح وأسعار الشراء' }).closest('tr')!
    // الأعمدة: مدير تشغيل، مبيعات، محاسب، فني، مشاهد
    const cells = within(row).getAllByRole('cell').map(c => c.textContent)
    expect(cells).toEqual(['تعديل', '—', 'تعديل', '—', '—'])
  })

  it('يعرض الموظفين بأدوارهم', () => {
    state.staff = [staffRow(), staffRow({ user_id: 'u2', full_name: 'حسام المحاسب', email: 'h@example.test', role: 'accountant' })]
    renderAt('/admin/staff')
    const table = screen.getByRole('table', { name: 'الموظفون' })
    expect(within(table).getByText('سلمى البائعة')).toBeInTheDocument()
    expect(within(table).getByText('محاسب')).toBeInTheDocument()
  })

  it('تغيير دور موظف يرسل المعرّف والدور الجديد', async () => {
    state.staff = [staffRow()]
    renderAt('/admin/staff')
    fireEvent.click(screen.getAllByRole('button', { name: 'تغيير دور سلمى البائعة' })[0])
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'viewer' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }))
    await waitFor(() => expect(staffActions.setRole).toHaveBeenCalledWith('u1', 'viewer'))
    expect(toast.success).toHaveBeenCalledWith('تغيّر دور الموظف')
  })

  it('إضافة موظف: بريد غير صالح يمنع البحث', async () => {
    renderAt('/admin/staff')
    fireEvent.click(screen.getAllByRole('button', { name: 'إضافة موظف' })[0])
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByPlaceholderText('name@example.com'), { target: { value: 'abc' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'بحث' }))
    expect(await within(dialog).findByText('صيغة البريد غير صحيحة')).toBeInTheDocument()
    expect(staffActions.findUser).not.toHaveBeenCalled()
    expect(within(dialog).getByRole('button', { name: 'حفظ' })).toBeDisabled()
  })

  it('إضافة موظف: بريد بلا حساب يعرض رسالة ولا يسمح بالحفظ', async () => {
    renderAt('/admin/staff')
    fireEvent.click(screen.getAllByRole('button', { name: 'إضافة موظف' })[0])
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByPlaceholderText('name@example.com'), { target: { value: 'ghost@example.test' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'بحث' }))
    expect(await within(dialog).findByText(/لا يوجد حساب بهذا البريد/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'حفظ' })).toBeDisabled()
  })

  it('إضافة موظف: بعد العثور على الحساب يختار الدور ويحفظ', async () => {
    state.found = { id: 'u9', full_name: 'ليث الفني', email: 'layth@example.test' }
    renderAt('/admin/staff')
    fireEvent.click(screen.getAllByRole('button', { name: 'إضافة موظف' })[0])
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByPlaceholderText('name@example.com'), { target: { value: 'layth@example.test' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'بحث' }))
    expect(await within(dialog).findByText('ليث الفني')).toBeInTheDocument()
    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'technician' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }))
    await waitFor(() => expect(staffActions.setRole).toHaveBeenCalledWith('u9', 'technician'))
    expect(staffActions.findUser).toHaveBeenCalledWith('layth@example.test')
  })

  it('إزالة موظف تتطلب تأكيداً ثم ترسل دوراً فارغاً', async () => {
    state.staff = [staffRow()]
    renderAt('/admin/staff')
    fireEvent.click(screen.getAllByRole('button', { name: 'إزالة سلمى البائعة' })[0])
    expect(staffActions.setRole).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'إزالة' }))
    await waitFor(() => expect(staffActions.setRole).toHaveBeenCalledWith('u1', null))
  })

  it('خطأ من القاعدة يظهر كإشعار ولا يغلق التدفق بنجاح', async () => {
    state.staff = [staffRow()]
    staffActions.setRole.mockResolvedValueOnce({ error: 'هذه العملية لمالك الحساب أو مديره فقط' })
    renderAt('/admin/staff')
    fireEvent.click(screen.getAllByRole('button', { name: 'تغيير دور سلمى البائعة' })[0])
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'حفظ' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('هذه العملية لمالك الحساب أو مديره فقط'))
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('قبل تطبيق الترحيل: تنبيه ويُعطَّل زر الإضافة', () => {
    state.missing = true
    renderAt('/admin/staff')
    expect(screen.getByText(/20260711000012_roles_audit_fx\.sql/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'إضافة موظف' })[0]).toBeDisabled()
  })
})

describe('أسعار الصرف', () => {
  it('حالة فارغة: لا سعر مقترح', () => {
    renderAt('/admin/exchange-rates')
    expect(screen.getByText('لا أسعار صرف مسجّلة')).toBeInTheDocument()
    expect(screen.getByText(/لا يُقترح سعر تلقائياً/)).toBeInTheDocument()
  })

  it('يعرض الأسعار والأحدث في العنوان', () => {
    state.rates = [rate(), rate({ id: 'r0', effective_on: '2026-11-01', syp_per_usd: 14500, note: '' })]
    renderAt('/admin/exchange-rates')
    expect(screen.getByRole('table', { name: 'أسعار الصرف' })).toBeInTheDocument()
    expect(screen.getByText(/السعر الأحدث/)).toBeInTheDocument()
  })

  it('سعر صفر يُرفض في الواجهة قبل الإرسال', async () => {
    renderAt('/admin/exchange-rates')
    fireEvent.click(screen.getAllByRole('button', { name: 'إضافة سعر' })[0])
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/ليرة سورية لكل 1 دولار/), { target: { value: '0' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }))
    expect(await within(dialog).findByText('أدخل سعراً أكبر من صفر')).toBeInTheDocument()
    expect(rateActions.saveRate).not.toHaveBeenCalled()
  })

  it('إضافة سعر صالح تُرسل النموذج', async () => {
    renderAt('/admin/exchange-rates')
    fireEvent.click(screen.getAllByRole('button', { name: 'إضافة سعر' })[0])
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText(/ليرة سورية لكل 1 دولار/), { target: { value: '15300' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'حفظ' }))
    await waitFor(() => expect(rateActions.saveRate).toHaveBeenCalledTimes(1))
    expect(rateActions.saveRate.mock.calls[0][0]).toBeNull()
    expect((rateActions.saveRate.mock.calls[0][1] as { syp_per_usd: string }).syp_per_usd).toBe('15300')
  })

  it('الحذف بتأكيد', async () => {
    state.rates = [rate()]
    renderAt('/admin/exchange-rates')
    fireEvent.click(screen.getAllByRole('button', { name: /حذف سعر/ })[0])
    expect(rateActions.deleteRate).not.toHaveBeenCalled()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'حذف' }))
    await waitFor(() => expect(rateActions.deleteRate).toHaveBeenCalledWith('r1'))
  })
})

describe('سجل التدقيق', () => {
  it('حالة فارغة', () => {
    renderAt('/admin/audit')
    expect(screen.getByText('لا أحداث مسجّلة')).toBeInTheDocument()
  })

  it('يعرض المنفّذ والإجراء والقسم والأعمدة المتغيّرة', () => {
    state.entries = [entry()]
    renderAt('/admin/audit')
    const table = screen.getByRole('table', { name: 'سجل التدقيق' })
    expect(within(table).getByText('المدير')).toBeInTheDocument()
    expect(within(table).getByText('تعديل')).toBeInTheDocument()
    expect(within(table).getByText('إعدادات الشركة')).toBeInTheDocument()
    expect(within(table).getByText('الاسم، الهاتف')).toBeInTheDocument()
  })

  it('فتح حدث يعرض قبل وبعد', () => {
    state.entries = [entry()]
    renderAt('/admin/audit')
    fireEvent.click(screen.getByText('الاسم، الهاتف'))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('شمس الشام')).toBeInTheDocument()
    expect(within(dialog).getByText('0944')).toBeInTheDocument()
    expect(within(dialog).getByText('شمس')).toBeInTheDocument()
  })

  it('التصفية تُمرَّر إلى الجلب، و«تحميل المزيد» عند وجود صفحة تالية', () => {
    state.entries = [entry()]
    state.hasMore = true
    renderAt('/admin/audit')
    fireEvent.change(screen.getByLabelText('تصفية حسب القسم'), { target: { value: 'expenses' } })
    fireEvent.change(screen.getByLabelText('تصفية حسب الإجراء'), { target: { value: 'delete' } })
    expect(auditFilters.at(-1)).toEqual({ table: 'expenses', action: 'delete' })
    fireEvent.click(screen.getByRole('button', { name: /تحميل المزيد/ }))
    expect(loadMore).toHaveBeenCalled()
  })

  it('لا زر «تحميل المزيد» بلا صفحة تالية', () => {
    state.entries = [entry()]
    renderAt('/admin/audit')
    expect(screen.queryByRole('button', { name: /تحميل المزيد/ })).not.toBeInTheDocument()
  })

  it('السجل إلحاقي: لا أزرار تعديل أو حذف للأحداث', () => {
    state.entries = [entry()]
    renderAt('/admin/audit')
    expect(screen.queryByRole('button', { name: /^(حذف|تعديل|إزالة)$/ })).not.toBeInTheDocument()
  })
})
