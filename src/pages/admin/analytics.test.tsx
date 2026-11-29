import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReportData } from '../../hooks/useReports'
import { todayISO } from '../../lib/quotes'

// ======================================================
// صفحة التحليلات معزولة عن Supabase والرسوم: البيانات عبر mock لـ useReportData،
// والرسوم (Recharts) تُستبدل بعنصر بسيط لأن jsdom بلا أبعاد.
// نتحقق: أن الأرقام تُحسب من الصفوف الفعلية فقط، حالات التحميل/الخطأ/الفراغ، التبديل بين التبويبات،
// وأن CSV المُصدَّر يطابق المعروض.
// ======================================================

const empty: ReportData = { orders: [], payments: [], expenses: [], leads: [], quotes: [], projects: [], tickets: [], warranties: [] }
const state = { data: empty, isLoading: false, error: null as string | null, tab: '' }
const refetch = vi.fn()

vi.mock('../../hooks/useReports', () => ({
  useReportData: (tab: string) => { state.tab = tab; return { data: state.data, isLoading: state.isLoading, error: state.error, refetch } },
}))

vi.mock('../../components/reports/ReportCharts', () => ({
  SalesTrendChart: ({ points }: { points: unknown[] }) => <div data-testid="sales-chart">{points.length}</div>,
  FinanceChart: ({ currency }: { currency: string }) => <div data-testid={`finance-chart-${currency}`} />,
}))

const saved: { blob: Blob | null; name: string } = { blob: null, name: '' }
vi.mock('../../lib/reports/download', () => ({
  saveBlob: (blob: Blob, name: string) => { saved.blob = blob; saved.name = name },
}))

import AdminAnalytics from './Analytics'

const renderPage = () => render(<MemoryRouter><AdminAnalytics /></MemoryRouter>)
const now = () => new Date().toISOString()
/** بطاقة مؤشر بعنوانها (داخل منطقة المؤشرات فقط، فالعناوين تتكرر في الجداول) */
const kpi = (label: string) => within(screen.getByRole('region', { name: 'المؤشرات' })).getByText(label).closest('div')?.parentElement

beforeEach(() => {
  state.data = empty
  state.isLoading = false
  state.error = null
  saved.blob = null
  saved.name = ''
  refetch.mockClear()
})

describe('صفحة التحليلات', () => {
  it('تبدأ بتبويب المبيعات؛ بلا مبيعات: لا رسم ولا أرقام وهمية', () => {
    renderPage()
    expect(screen.getByRole('heading', { name: 'التحليلات' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'المبيعات', selected: true })).toBeInTheDocument()
    expect(screen.getByText('لا مبيعات في هذه الفترة.')).toBeInTheDocument()
    expect(screen.queryByTestId('sales-chart')).toBeNull()
    expect(kpi('متوسط قيمة الطلب')).toHaveTextContent('—')
  })

  it('تحسب المؤشرات من الطلبات الفعلية وتستثني الملغى', async () => {
    state.data = {
      ...empty,
      orders: [
        { id: 'a', status: 'confirmed', channel: 'online', total_amount: 1_000_000, currency: 'SYP', created_at: now(), items: [{ product_id: 'p1', name: 'لوح 550W', quantity: 2, unit_price: 500_000 }] },
        { id: 'b', status: 'cancelled', channel: 'manual', total_amount: 9_000_000, currency: 'SYP', created_at: now(), items: [] },
      ],
    }
    renderPage()
    expect(await screen.findByTestId('sales-chart')).toBeInTheDocument()
    // الإيراد = 1,000,000 فقط (الملغى خارجاً) والإلغاءات = 1
    expect(kpi('الإيراد (معادل ليرة)')).toHaveTextContent('١٬٠٠٠٬٠٠٠ ل.س')
    expect(kpi('الإلغاءات')).toHaveTextContent('١')
    expect(screen.getAllByText('لوح 550W').length).toBeGreaterThan(0)
  })

  it('حالة الخطأ تعرض رسالة وإعادة المحاولة', () => {
    state.error = 'فشل الاتصال'
    renderPage()
    expect(screen.getByText('فشل الاتصال')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /إعادة المحاولة/ }))
    expect(refetch).toHaveBeenCalled()
  })

  it('أثناء التحميل: هيكل تحميل وأزرار التصدير معطّلة', () => {
    state.isLoading = true
    renderPage()
    expect(screen.getByRole('status', { name: 'جاري التحميل' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /تصدير CSV/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /تصدير PDF/ })).toBeDisabled()
  })

  it('التبويب المالي: رسم لكل عملة لها حركة فقط، ولا جمع بين العملات', async () => {
    state.data = {
      ...empty,
      payments: [
        { amount: 1000, currency: 'SYP', voided_at: null, paid_on: todayISO(), method: 'cash' },
        { amount: 50, currency: 'USD', voided_at: null, paid_on: todayISO(), method: 'cash' },
      ],
      expenses: [],
    }
    renderPage()
    fireEvent.click(screen.getByRole('tab', { name: 'المالية' }))
    expect(state.tab).toBe('finance')
    expect(await screen.findByTestId('finance-chart-SYP')).toBeInTheDocument()
    expect(screen.getByTestId('finance-chart-USD')).toBeInTheDocument()
  })

  it('التبويب المالي بلا حركة: رسالة فراغ بدل رسم فارغ', () => {
    renderPage()
    fireEvent.click(screen.getByRole('tab', { name: 'المالية' }))
    expect(screen.getByText('لا مقبوضات ولا مصاريف في هذه الفترة.')).toBeInTheDocument()
  })

  it('تبويب العملاء: معدل الفوز فارغ (—) بلا صفقات مغلقة، ويظهر القمع حين توجد عملاء جدد', () => {
    state.data = {
      ...empty,
      leads: [{ stage: 'new', source: 'website', expected_value: null, currency: 'SYP', lost_reason: '', closed_at: null, created_at: now() }],
    }
    renderPage()
    fireEvent.click(screen.getByRole('tab', { name: 'العملاء والعروض' }))
    expect(kpi('معدل الفوز')).toHaveTextContent('—')
    expect(screen.getByText('قمع المبيعات')).toBeInTheDocument()
  })

  it('تبويب التشغيل يعرض المشاريع والضمانات من الصفوف', () => {
    state.data = {
      ...empty,
      projects: [{ status: 'in_progress', start_date: null, due_date: '2020-01-01', completed_at: null }],
      warranties: [{ status: 'active', end_date: '2099-01-01' }],
    }
    renderPage()
    fireEvent.click(screen.getByRole('tab', { name: 'التشغيل والصيانة' }))
    expect(screen.getByText('1 متأخر عن موعد التسليم'.replace('1', '١'))).toBeInTheDocument()
    expect(screen.getByText('سارية الآن')).toBeInTheDocument()
  })

  it('تصدير CSV يطابق المعروض ويحمل اسم ملف بالفترة', async () => {
    state.data = {
      ...empty,
      orders: [{ id: 'a', status: 'confirmed', channel: 'manual', total_amount: 750_000, currency: 'SYP', created_at: now(), items: [] }],
    }
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /تصدير CSV/ }))
    expect(saved.name).toMatch(/^تقرير-المبيعات_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/)
    const text = await new Promise<string>(resolve => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.readAsText(saved.blob as Blob)
    })
    await waitFor(() => expect(text).toContain('بيع مباشر,1,750000'))
    expect(text).toContain('تقرير المبيعات')
  })
})
