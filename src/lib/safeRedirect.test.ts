import { describe, expect, it } from 'vitest'
import { safeRedirectPath } from './safeRedirect'

describe('safeRedirectPath', () => {
  it('يقبل المسارات الداخلية', () => {
    expect(safeRedirectPath('/admin/orders')).toBe('/admin/orders')
    expect(safeRedirectPath('/cart?x=1#a')).toBe('/cart?x=1#a')
  })
  it('يرفض الروابط الخارجية والمحارف الملتبسة', () => {
    for (const bad of ['https://evil.com', '//evil.com', '/\\evil.com', '/\t/evil.com', 'javascript:alert(1)', 'admin', '', '/\u0000x'])
      expect(safeRedirectPath(bad)).toBe('/')
  })
  it('يرفض القيم غير النصية ويستخدم الاحتياطي', () => {
    expect(safeRedirectPath(undefined)).toBe('/')
    expect(safeRedirectPath(null, '/home')).toBe('/home')
    expect(safeRedirectPath({}, '/home')).toBe('/home')
  })
})
