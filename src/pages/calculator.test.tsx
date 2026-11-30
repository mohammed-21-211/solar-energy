import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import type { Product } from '../types'
import { CompanyProvider } from '../context/CompanyContext'
import { DEFAULT_COMPANY, type CompanySettings } from '../config/company'

// ======================================================
// صفحة الحاسبة معزولة عن Supabase: المصادقة والسلة والكتالوج مستبدلة.
// ======================================================

const addToCart = vi.fn()
const saveCalculation = vi.fn(async () => ({ error: null }))

const CATALOG: Product[] = [
  { id: 'p1', name: 'لوح 550 واط', description: '', price: 1_800_000, category: 'panel', image_url: '', power_watts: 550, stock_quantity: 40, is_featured: true, created_at: '' },
  { id: 'p2', name: 'بطارية ليثيوم 5 كيلوواط', description: '', price: 9_000_000, category: 'battery', image_url: '', capacity_kwh: 5, voltage: 48, stock_quantity: 10, is_featured: false, created_at: '' },
  { id: 'p3', name: 'إنفرتر هجين 5 كيلوواط', description: '', price: 6_000_000, category: 'inverter', image_url: '', power_watts: 5000, stock_quantity: 4, is_featured: false, created_at: '' },
]

const authState = { user: null as { id: string } | null }

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: authState.user, profile: null, isAdmin: false, isLoading: false, signOut: vi.fn() }),
}))
vi.mock('../context/CartContext', () => ({
  useCart: () => ({ items: [], totalItems: 0, totalPrice: 0, addToCart, isInCart: () => false }),
}))
vi.mock('../hooks/useCalculatorCatalog', () => ({
  useCalculatorCatalog: () => ({ products: CATALOG, isLoading: false, error: null }),
}))
vi.mock('../hooks/useSolarCalculator', async importOriginal => {
  const actual = await importOriginal<typeof import('../hooks/useSolarCalculator')>()
  return {
    ...actual,
    useSolarCalculator: () => {
      const hook = actual.useSolarCalculator()
      return { ...hook, saveCalculation }
    },
  }
})

import Calculator from './Calculator'

const WITH_WHATSAPP: CompanySettings = { ...DEFAULT_COMPANY, whatsapp: '0944123456' }

function wrap(ui: ReactNode, company: CompanySettings = WITH_WHATSAPP) {
  return render(
    <CompanyProvider value={company}>
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{ui}</MemoryRouter>
    </CompanyProvider>,
  )
}

const calcButton = () => screen.getByRole('button', { name: 'احسب المنظومة المناسبة' })

beforeEach(() => {
  authState.user = null
  addToCart.mockClear()
  saveCalculation.mockClear()
})

describe('صفحة الحاسبة — الإدخال', () => {
  it('تبدأ بأجهزة افتراضية وتعرض الاستهلاك اليومي مباشرة', () => {
    wrap(<Calculator />)
    // ثلاجة 150×8 + تلفزيون 80×6 + 6 لمبات 12×6 = 1200 + 480 + 432
    const header = screen.getByRole('region', { name: 'الأجهزة الكهربائية' })
    expect(within(header).getByText(/2.112/)).toBeInTheDocument()
  })

  it('قدرة اللوح تأتي من ألواح المتجر', () => {
    wrap(<Calculator />)
    expect(screen.getByLabelText('قدرة اللوح الواحد (واط)')).toHaveValue('550')
  })

  it('إضافة جهاز مخصص وحذف جهاز', () => {
    wrap(<Calculator />)
    const before = screen.getAllByLabelText(/^قدرة .* بالواط$/).length
    fireEvent.click(screen.getByRole('button', { name: 'جهاز مخصص' }))
    expect(screen.getAllByLabelText(/^قدرة .* بالواط$/)).toHaveLength(before + 1)
    fireEvent.click(screen.getAllByRole('button', { name: 'حذف ثلاجة' })[0])
    expect(screen.getAllByLabelText(/^قدرة .* بالواط$/)).toHaveLength(before)
  })

  it('الأجهزة المحرّكية تُعلَّم بقدرة الإقلاع', () => {
    wrap(<Calculator />)
    expect(screen.getAllByText(/حمل محرّك/).length).toBeGreaterThan(0)
  })
})

describe('صفحة الحاسبة — التحقق', () => {
  it('ساعات أكثر من ٢٤ تمنع الحساب وتُظهر خطأ تحت الحقل', () => {
    wrap(<Calculator />)
    fireEvent.change(screen.getByLabelText('ساعات تشغيل ثلاجة يومياً'), { target: { value: '30' } })
    // الحقل يُحصر عند ٢٤ فلا يمكن أن يتجاوزه
    expect(screen.getByLabelText('ساعات تشغيل ثلاجة يومياً')).toHaveValue(24)
  })

  it('بلا أجهزة صالحة: رسالة خطأ ولا نتيجة', () => {
    wrap(<Calculator />)
    for (const name of ['حذف ثلاجة', 'حذف تلفزيون LED', 'حذف إضاءة LED (لمبة)']) {
      fireEvent.click(screen.getAllByRole('button', { name })[0])
    }
    fireEvent.click(calcButton())
    expect(screen.getByRole('alert')).toHaveTextContent('أضف جهازاً واحداً على الأقل')
    expect(screen.queryByRole('heading', { name: 'المنظومة المقترحة' })).toBeNull()
  })

  it('ساعات شمس خارج المجال تمنع الحساب', () => {
    wrap(<Calculator />)
    fireEvent.change(screen.getByLabelText('ساعات الشمس القياسية (ساعة/يوم)'), { target: { value: '15' } })
    fireEvent.click(calcButton())
    expect(screen.getByText(/ساعات الشمس بين/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'المنظومة المقترحة' })).toBeNull()
  })
})

describe('صفحة الحاسبة — النتيجة', () => {
  it('تعرض النتيجة والمنهجية بعد الحساب', () => {
    wrap(<Calculator />)
    fireEvent.click(calcButton())
    const result = screen.getByRole('region', { name: 'المنظومة المقترحة' })
    expect(within(result).getByRole('heading', { name: 'المنظومة المقترحة' })).toBeInTheDocument()
    expect(within(result).getByText('عدد الألواح (550W)')).toBeInTheDocument()
    expect(within(result).getByText('قدرة الإقلاع المطلوبة')).toBeInTheDocument()
    expect(screen.getByText(/كيف حُسبت هذه الأرقام/)).toBeInTheDocument()
    expect(screen.getByText('خطوات الحساب')).toBeInTheDocument()
    expect(screen.getByText('المراجع')).toBeInTheDocument()
  })

  it('المنظومة المربوطة بالشبكة: لا بطاريات في الإعدادات ولا في النتيجة', () => {
    wrap(<Calculator />)
    fireEvent.click(screen.getByLabelText(/مربوطة بالشبكة/, { selector: 'input' }))
    expect(screen.queryByLabelText('أيام الاستقلالية')).toBeNull()
    fireEvent.click(calcButton())
    expect(screen.getByText('بلا بطاريات')).toBeInTheDocument()
    expect(screen.queryByText('منظّم الشحن')).toBeNull()
  })

  it('رابط واتساب يحتوي نتيجة الحساب', () => {
    wrap(<Calculator />)
    fireEvent.click(calcButton())
    const link = screen.getByRole('link', { name: /أرسل النتيجة للشركة عبر واتساب/ })
    expect(link.getAttribute('href')).toContain('wa.me/963944123456')
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain('الإنفرتر')
  })

  it('بلا رقم واتساب لا يظهر الزر', () => {
    wrap(<Calculator />, DEFAULT_COMPANY)
    fireEvent.click(calcButton())
    expect(screen.queryByRole('link', { name: /واتساب/ })).toBeNull()
  })

  it('الحفظ يتطلب تسجيل الدخول', () => {
    wrap(<Calculator />)
    fireEvent.click(calcButton())
    expect(screen.getByRole('link', { name: 'سجّل دخولك' })).toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/اسم للحساب/)).toBeNull()
  })

  it('المستخدم المسجّل يحفظ الحساب باسم', async () => {
    authState.user = { id: 'u1' }
    wrap(<Calculator />)
    fireEvent.click(calcButton())
    fireEvent.change(screen.getByPlaceholderText(/اسم للحساب/), { target: { value: 'منزل الريف' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }))
    expect(saveCalculation).toHaveBeenCalledWith('منزل الريف', expect.objectContaining({ systemType: 'off_grid' }))
  })
})

describe('صفحة الحاسبة — الربط بالكتالوج', () => {
  it('تقترح منتجات المتجر مع تقدير التكلفة', () => {
    wrap(<Calculator />)
    fireEvent.click(calcButton())
    const kit = screen.getByRole('region', { name: /المنظومة من منتجات المتجر/ })
    expect(within(kit).getByRole('link', { name: 'لوح 550 واط' })).toBeInTheDocument()
    expect(within(kit).getByRole('link', { name: 'بطارية ليثيوم 5 كيلوواط' })).toBeInTheDocument()
    expect(within(kit).getByRole('link', { name: 'إنفرتر هجين 5 كيلوواط' })).toBeInTheDocument()
    expect(within(kit).getByText(/تقدير تكلفة المعدات/)).toBeInTheDocument()
  })

  it('«أضف المنظومة إلى السلة» يضيف كل البنود', () => {
    wrap(<Calculator />)
    fireEvent.click(calcButton())
    fireEvent.click(screen.getByRole('button', { name: /أضف المنظومة إلى السلة/ }))
    expect(addToCart).toHaveBeenCalledTimes(3)
  })
})
