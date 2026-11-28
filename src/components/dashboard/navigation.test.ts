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

  it('مسار غير معروف يعرض الجذر فقط', () => {
    expect(buildBreadcrumbs('/admin/unknown')).toEqual([{ label: 'لوحة التحكم', to: '/admin' }])
  })
})
