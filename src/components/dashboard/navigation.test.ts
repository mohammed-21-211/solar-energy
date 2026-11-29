import { describe, expect, it } from 'vitest'
import { buildBreadcrumbs } from './navigation'

describe('buildBreadcrumbs', () => {
  it('الصفحة الرئيسية للوحة عنصر واحد بدون رابط', () => {
    expect(buildBreadcrumbs('/admin')).toEqual([{ label: 'لوحة التحكم' }])
    expect(buildBreadcrumbs('/admin/')).toEqual([{ label: 'لوحة التحكم' }])
  })

  it('صفحة فرعية', () => {
    expect(buildBreadcrumbs('/admin/orders')).toEqual([
      { label: 'لوحة التحكم', to: '/admin' },
      { label: 'الطلبات' },
    ])
  })

  it('مسار أعمق يطابق القسم الأب', () => {
    expect(buildBreadcrumbs('/admin/products/abc')).toEqual([
      { label: 'لوحة التحكم', to: '/admin' },
      { label: 'المنتجات' },
    ])
  })

  it('صفحة الإعدادات', () => {
    expect(buildBreadcrumbs('/admin/settings')).toEqual([
      { label: 'لوحة التحكم', to: '/admin' },
      { label: 'الإعدادات' },
    ])
  })

  it('مسار غير معروف يعرض الجذر فقط', () => {
    expect(buildBreadcrumbs('/admin/unknown')).toEqual([{ label: 'لوحة التحكم', to: '/admin' }])
  })
})

describe('وحدة العملاء (CRM)', () => {
  it('عناصر القائمة الثلاثة موجودة في مجموعة «العملاء»', async () => {
    const { DASHBOARD_NAV } = await import('./navigation')
    const group = DASHBOARD_NAV.find(g => g.label === 'العملاء')
    expect(group?.items.map(i => i.to)).toEqual(['/admin/customers', '/admin/leads', '/admin/follow-ups'])
  })

  it('ملف العميل يطابق قسم العملاء في المسار', () => {
    expect(buildBreadcrumbs('/admin/customers/abc')).toEqual([
      { label: 'لوحة التحكم', to: '/admin' },
      { label: 'العملاء' },
    ])
  })

  it('صفحتا العملاء المحتملين والمتابعات', () => {
    expect(buildBreadcrumbs('/admin/leads')[1]).toEqual({ label: 'العملاء المحتملون' })
    expect(buildBreadcrumbs('/admin/follow-ups')[1]).toEqual({ label: 'المتابعات' })
  })
})

describe('وحدة عروض الأسعار', () => {
  it('العنصر في مجموعة «المبيعات والمخزون» قبل الطلبات', async () => {
    const { DASHBOARD_NAV } = await import('./navigation')
    const group = DASHBOARD_NAV.find(g => g.label === 'المبيعات والمخزون')
    const paths = group?.items.map(i => i.to) ?? []
    expect(paths).toContain('/admin/quotes')
    expect(paths.indexOf('/admin/quotes')).toBeLessThan(paths.indexOf('/admin/orders'))
  })

  it('صفحات العرض الفرعية (جديد، تفاصيل، تعديل) تطابق قسم عروض الأسعار', () => {
    for (const path of ['/admin/quotes', '/admin/quotes/new', '/admin/quotes/abc', '/admin/quotes/abc/edit']) {
      expect(buildBreadcrumbs(path)).toEqual([{ label: 'لوحة التحكم', to: '/admin' }, { label: 'عروض الأسعار' }])
    }
  })
})

describe('وحدة المبيعات والمالية', () => {
  it('مجموعة المالية: الملخص ثم المصاريف', async () => {
    const { DASHBOARD_NAV } = await import('./navigation')
    const group = DASHBOARD_NAV.find(g => g.label === 'المالية')
    expect(group?.items.map(i => i.to)).toEqual(['/admin/finance', '/admin/expenses'])
  })

  it('صفحات الطلب الفرعية (جديد، تفاصيل) تطابق قسم الطلبات', () => {
    for (const path of ['/admin/orders', '/admin/orders/new', '/admin/orders/abc']) {
      expect(buildBreadcrumbs(path)).toEqual([{ label: 'لوحة التحكم', to: '/admin' }, { label: 'الطلبات' }])
    }
  })

  it('صفحتا المالية والمصاريف', () => {
    expect(buildBreadcrumbs('/admin/finance')[1]).toEqual({ label: 'الملخص المالي' })
    expect(buildBreadcrumbs('/admin/expenses')[1]).toEqual({ label: 'المصاريف' })
  })
})

describe('وحدة مشاريع التركيب', () => {
  it('مجموعة «التنفيذ» تضم المشاريع وفريق العمل قبل المالية', async () => {
    const { DASHBOARD_NAV } = await import('./navigation')
    const labels = DASHBOARD_NAV.map(g => g.label)
    expect(labels.indexOf('التنفيذ')).toBeGreaterThan(-1)
    expect(labels.indexOf('التنفيذ')).toBeLessThan(labels.indexOf('المالية'))
    expect(DASHBOARD_NAV.find(g => g.label === 'التنفيذ')?.items.map(i => i.to)).toEqual(['/admin/projects', '/admin/team'])
  })

  it('صفحة المشروع تطابق قسم المشاريع في المسار', () => {
    expect(buildBreadcrumbs('/admin/projects/abc')).toEqual([
      { label: 'لوحة التحكم', to: '/admin' },
      { label: 'مشاريع التركيب' },
    ])
    expect(buildBreadcrumbs('/admin/team')[1]).toEqual({ label: 'فريق العمل' })
  })
})

describe('وحدة الصيانة', () => {
  it('مجموعة «الصيانة» تضم التذاكر والضمانات قبل المالية', async () => {
    const { DASHBOARD_NAV } = await import('./navigation')
    const labels = DASHBOARD_NAV.map(g => g.label)
    expect(labels.indexOf('الصيانة')).toBeGreaterThan(labels.indexOf('التنفيذ'))
    expect(labels.indexOf('الصيانة')).toBeLessThan(labels.indexOf('المالية'))
    expect(DASHBOARD_NAV.find(g => g.label === 'الصيانة')?.items.map(i => i.to)).toEqual(['/admin/maintenance', '/admin/warranties'])
  })

  it('صفحة التذكرة تطابق قسم الصيانة في المسار', () => {
    expect(buildBreadcrumbs('/admin/maintenance/abc')).toEqual([
      { label: 'لوحة التحكم', to: '/admin' },
      { label: 'تذاكر الصيانة' },
    ])
    expect(buildBreadcrumbs('/admin/warranties')[1]).toEqual({ label: 'الضمانات' })
  })
})

describe('وحدة التحليلات', () => {
  it('مجموعة «التقارير» بعد المالية وقبل النظام، وفيها التحليلات', async () => {
    const { DASHBOARD_NAV } = await import('./navigation')
    const labels = DASHBOARD_NAV.map(g => g.label)
    expect(labels.indexOf('التقارير')).toBeGreaterThan(labels.indexOf('المالية'))
    expect(labels.indexOf('التقارير')).toBeLessThan(labels.indexOf('النظام'))
    expect(DASHBOARD_NAV.find(g => g.label === 'التقارير')?.items.map(i => i.to)).toEqual(['/admin/analytics'])
  })

  it('مسار التنقل لصفحة التحليلات', () => {
    expect(buildBreadcrumbs('/admin/analytics')).toEqual([{ label: 'لوحة التحكم', to: '/admin' }, { label: 'التحليلات' }])
  })
})
