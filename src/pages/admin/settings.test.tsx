import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DEFAULT_COMPANY, type CompanySettings } from '../../config/company'

// ======================================================
// صفحة الإعدادات معزولة عن Supabase: السياق وhook الحفظ مستبدلان.
// ======================================================

const save = vi.fn(async (_settings: CompanySettings) => ({ error: null as string | null }))
const uploadBrandingFile = vi.fn(async () => ({ url: 'https://cdn.test/logo.png', error: null as string | null }))
const reload = vi.fn(async () => {})

const ctx = {
  settings: { ...DEFAULT_COMPANY, name: 'شمس حلب' } as CompanySettings,
  isLoading: false,
  missingTable: false,
  error: null as string | null,
  reload,
}

vi.mock('../../context/CompanyContext', () => ({
  useCompanyContext: () => ctx,
  useCompany: () => ctx.settings,
}))

vi.mock('../../hooks/useCompanySettings', () => ({
  MAX_BRANDING_BYTES: 1024 * 1024,
  useSaveCompanySettings: () => ({ save, uploadBrandingFile, isSaving: false, isUploading: false }),
}))

const toastError = vi.fn()
const toastSuccess = vi.fn()
vi.mock('react-hot-toast', () => ({
  default: { error: (m: string) => toastError(m), success: (m: string) => toastSuccess(m) },
}))

import AdminSettings from './Settings'

beforeEach(() => {
  vi.clearAllMocks()
  ctx.settings = { ...DEFAULT_COMPANY, name: 'شمس حلب' }
  ctx.missingTable = false
  ctx.error = null
})

const saveButton = () => screen.getByRole('button', { name: 'حفظ الإعدادات' })

describe('صفحة الإعدادات', () => {
  it('تعرض التبويبات الأربعة وقيم الشركة الحالية', () => {
    render(<AdminSettings />)
    for (const label of ['هوية الشركة', 'الألوان', 'التواصل', 'محتوى الموقع']) {
      expect(screen.getByRole('tab', { name: label })).toBeInTheDocument()
    }
    expect(screen.getByLabelText(/اسم الشركة/)).toHaveValue('شمس حلب')
    // لا تغييرات بعد ⇒ الحفظ معطّل ولا زر إلغاء
    expect(saveButton()).toBeDisabled()
    expect(screen.queryByRole('button', { name: /إلغاء التغييرات/ })).toBeNull()
  })

  it('تحفظ التعديل وتعيد تحميل السياق', async () => {
    render(<AdminSettings />)
    fireEvent.change(screen.getByLabelText(/اسم الشركة/), { target: { value: 'شمس دمشق' } })
    expect(saveButton()).toBeEnabled()

    fireEvent.click(saveButton())
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    expect(save.mock.calls[0][0]).toMatchObject({ name: 'شمس دمشق' })
    await waitFor(() => expect(reload).toHaveBeenCalled())
    expect(toastSuccess).toHaveBeenCalled()
  })

  it('إلغاء التغييرات يعيد القيم المحفوظة', () => {
    render(<AdminSettings />)
    fireEvent.change(screen.getByLabelText(/اسم الشركة/), { target: { value: 'اسم آخر' } })
    fireEvent.click(screen.getByRole('button', { name: /إلغاء التغييرات/ }))
    expect(screen.getByLabelText(/اسم الشركة/)).toHaveValue('شمس حلب')
    expect(saveButton()).toBeDisabled()
  })

  it('لا تحفظ مع حقل غير صالح وتُظهر الخطأ تحت الحقل', async () => {
    render(<AdminSettings />)
    fireEvent.change(screen.getByLabelText(/اسم الشركة/), { target: { value: 'ش' } })
    fireEvent.click(saveButton())
    expect(await screen.findByText('أدخل اسم الشركة')).toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()
    expect(toastError).toHaveBeenCalled()
  })

  it('رقم هاتف غير صالح يُرفض', async () => {
    render(<AdminSettings />)
    fireEvent.click(screen.getByRole('tab', { name: 'التواصل' }))
    fireEvent.change(screen.getByLabelText('رقم واتساب'), { target: { value: '12' } })
    fireEvent.click(saveButton())
    expect(await screen.findByText(/رقم واتساب غير صالح/)).toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()
  })

  it('قبل تطبيق الترحيل: تنبيه واضح والحفظ معطّل', () => {
    ctx.missingTable = true
    render(<AdminSettings />)
    expect(screen.getByText('جدول الإعدادات غير مطبّق على القاعدة بعد')).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
  })

  it('تبويب الألوان يعرض فحص التباين ويحذّر من لون فاتح', () => {
    render(<AdminSettings />)
    fireEvent.click(screen.getByRole('tab', { name: 'الألوان' }))
    expect(screen.getAllByText('مطابق').length).toBeGreaterThanOrEqual(5)

    fireEvent.change(screen.getByLabelText('اللون الأساسي'), { target: { value: '#9BE3C4' } })
    expect(screen.getAllByText('غير مطابق').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText(/يجعل بعض النصوص غير مقروءة/)).toBeInTheDocument()
  })

  it('تبويب المحتوى: إضافة وحذف حل', () => {
    render(<AdminSettings />)
    fireEvent.click(screen.getByRole('tab', { name: 'محتوى الموقع' }))
    const before = screen.getAllByLabelText('عنوان الحل').length
    expect(before).toBe(DEFAULT_COMPANY.solutions.length)

    fireEvent.click(screen.getByRole('button', { name: /إضافة حل/ }))
    expect(screen.getAllByLabelText('عنوان الحل')).toHaveLength(before + 1)

    fireEvent.click(screen.getAllByRole('button', { name: /حذف/ })[0])
    expect(screen.getAllByLabelText('عنوان الحل')).toHaveLength(before)
  })

  it('أرقام الإنجازات تبدأ فارغة ولا تظهر في الموقع', () => {
    render(<AdminSettings />)
    fireEvent.click(screen.getByRole('tab', { name: 'محتوى الموقع' }))
    expect(screen.getByText('لا أرقام — لن يظهر القسم في الصفحة الرئيسية.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /إضافة رقم/ }))
    expect(screen.getByLabelText('القيمة')).toBeInTheDocument()
  })
})
