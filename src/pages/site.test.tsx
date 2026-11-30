import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import { CompanyProvider } from '../context/CompanyContext'
import { DEFAULT_COMPANY, type CompanySettings } from '../config/company'

// عزل الصفحات عن Supabase والمصادقة والسلة
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: null, profile: null, isAdmin: false, isLoading: false, signOut: vi.fn() }),
}))
vi.mock('../context/CartContext', () => ({
  useCart: () => ({ items: [], totalItems: 0, totalPrice: 0, addToCart: vi.fn(), isInCart: () => false }),
}))

// منتج تجريبي لصفحة التفاصيل (الكتالوج الحقيقي فارغ حالياً)
const SAMPLE = {
  id: 'p1', name: 'لوح شمسي 550 واط', description: 'لوح أحادي البلورة', price: 1850000, category: 'panel' as const,
  image_url: '', power_watts: 550, stock_quantity: 3, is_featured: true, created_at: '',
}
const productState = { product: SAMPLE as typeof SAMPLE | null, isLoading: false, error: null as string | null, notFound: false, refetch: vi.fn() }
vi.mock('../hooks/useProducts', async importOriginal => ({
  ...(await importOriginal<typeof import('../hooks/useProducts')>()),
  useProduct: () => productState,
  useRelatedProducts: () => [],
}))

import { Route, Routes } from 'react-router-dom'
import ProductDetail from './ProductDetail'
import Footer from '../components/Footer'
import FloatingWhatsApp from '../components/site/FloatingWhatsApp'
import Contact from './Contact'
import NotFound from './NotFound'

function wrap(ui: ReactNode, company: CompanySettings = DEFAULT_COMPANY) {
  return render(
    <CompanyProvider value={company}>
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{ui}</MemoryRouter>
    </CompanyProvider>,
  )
}

const WITH_CONTACT: CompanySettings = {
  ...DEFAULT_COMPANY,
  phone: '011 222 3333',
  whatsapp: '0944123456',
  email: 'info@example.com',
  social: { ...DEFAULT_COMPANY.social, facebook: 'https://facebook.com/x' },
}

describe('التذييل', () => {
  it('بالقيم الافتراضية: لا روابط "#" ولا أرقام أو بريد', () => {
    const { container } = wrap(<Footer />)
    expect(container.querySelector('a[href="#"]')).toBeNull()
    expect(container.querySelector('a[href^="tel:"]')).toBeNull()
    expect(container.querySelector('a[href^="mailto:"]')).toBeNull()
    expect(container.querySelector('a[href*="wa.me"]')).toBeNull()
    expect(screen.queryByText('فيسبوك')).toBeNull()
  })

  it('يعرض فقط ما عبّأه المدير', () => {
    const { container } = wrap(<Footer />, WITH_CONTACT)
    expect(container.querySelector('a[href="tel:+963112223333"]')).not.toBeNull()
    expect(container.querySelector('a[href="https://wa.me/963944123456"]')).not.toBeNull()
    expect(container.querySelector('a[href="mailto:info@example.com"]')).not.toBeNull()
    expect(screen.getByText('فيسبوك')).toBeInTheDocument()
    expect(screen.queryByText('إنستغرام')).toBeNull()
  })
})

describe('زر واتساب العائم', () => {
  it('لا يظهر بدون رقم', () => {
    const { container } = wrap(<FloatingWhatsApp />)
    expect(container).toBeEmptyDOMElement()
  })
  it('يظهر برابط صحيح عند ضبط الرقم', () => {
    wrap(<FloatingWhatsApp />, WITH_CONTACT)
    const link = screen.getByRole('link', { name: 'تواصل معنا عبر واتساب' })
    expect(link.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/963944123456\?text=/)
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })
})

describe('صفحة التواصل', () => {
  it('بدون واتساب: النموذج معطّل مع شرح', () => {
    wrap(<Contact />)
    expect(screen.getByText(/سيتفعّل هذا النموذج عند إضافة رقم واتساب/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'إرسال عبر واتساب' })).toBeDisabled()
  })
  it('مع واتساب: النموذج مفعّل وأزرار التواصل ظاهرة', () => {
    wrap(<Contact />, WITH_CONTACT)
    expect(screen.getByRole('button', { name: 'إرسال عبر واتساب' })).toBeEnabled()
    expect(screen.getByRole('link', { name: /اتصال/ })).toHaveAttribute('href', 'tel:+963112223333')
  })
})

describe('صفحة 404', () => {
  it('روابط سريعة للصفحات الأساسية', () => {
    wrap(<NotFound />)
    expect(screen.getByRole('heading', { name: 'الصفحة غير موجودة' })).toBeInTheDocument()
    for (const name of ['الرئيسية', 'المنتجات', 'الحاسبة الشمسية', 'تواصل معنا']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument()
    }
  })
})

describe('صفحة تفاصيل المنتج', () => {
  const renderAt = (company: CompanySettings = DEFAULT_COMPANY) =>
    render(
      <CompanyProvider value={company}>
        <MemoryRouter initialEntries={['/shop/p1']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes><Route path="/shop/:id" element={<ProductDetail />} /></Routes>
        </MemoryRouter>
      </CompanyProvider>,
    )

  it('يعرض الاسم والمواصفات وحالة المخزون المنخفض', () => {
    productState.product = SAMPLE
    productState.notFound = false
    renderAt()
    expect(screen.getByRole('heading', { level: 1, name: SAMPLE.name })).toBeInTheDocument()
    expect(screen.getByRole('rowheader', { name: 'القدرة' })).toBeInTheDocument()
    expect(screen.getByText(/متبقٍ 3 فقط/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /أضف إلى السلة/ })).toBeEnabled()
    // بدون رقم واتساب لا يظهر زر الاستفسار
    expect(screen.queryByText(/استفسر عن هذا المنتج/)).toBeNull()
  })

  it('زر الاستفسار يحمل اسم المنتج في الرسالة', () => {
    productState.product = SAMPLE
    renderAt(WITH_CONTACT)
    const link = screen.getByRole('link', { name: /استفسر عن هذا المنتج/ })
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain(SAMPLE.name)
  })

  it('نفاد المخزون يعطّل الإضافة', () => {
    productState.product = { ...SAMPLE, stock_quantity: 0 }
    renderAt()
    expect(screen.getByRole('button', { name: 'غير متوفر' })).toBeDisabled()
  })

  it('منتج غير موجود ⇒ رسالة واضحة ورابط عودة', () => {
    productState.product = null
    productState.notFound = true
    renderAt()
    expect(screen.getByRole('heading', { level: 1, name: 'المنتج غير موجود' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /العودة إلى المنتجات/ })).toHaveAttribute('href', '/shop')
  })
})

describe('نص البطل المرسوم مسبقاً في index.html', () => {
  it('يطابق نصوص الشركة الافتراضية (وإلا يظهر نص قديم لحظة التحميل)', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { DEFAULT_COMPANY } = await import('../config/company')
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8')
    const words = DEFAULT_COMPANY.heroTitle.split(' ')
    expect(html).toContain(`${words.slice(0, -2).join(' ')} <span class="text-sun-gradient">${words.slice(-2).join(' ')}</span>`)
    expect(html).toContain(DEFAULT_COMPANY.heroSubtitle)
    expect(html).toContain(`</span></span>${DEFAULT_COMPANY.tagline}</p>`)
  })
})
