import { describe, expect, it } from 'vitest'
import { badgeLabel, notificationDetail, relativeTime, toNotification } from './notifications'
import { oauthErrorFromUrl, oauthRedirectUrl } from './oauth'

const row = {
  id: 'n1',
  kind: 'new_order',
  title: 'طلب جديد S-2026-0031',
  body: 'أحمد',
  link: '/admin/orders/abc',
  data: { total: 3000000, currency: 'SYP', order_number: 'S-2026-0031' },
  created_at: '2026-12-01T10:00:00Z',
  notification_reads: [],
}

describe('toNotification', () => {
  it('يحوّل الصف ويحسب حالة القراءة', () => {
    expect(toNotification(row)).toMatchObject({ id: 'n1', read: false, link: '/admin/orders/abc', createdAt: row.created_at })
    expect(toNotification({ ...row, notification_reads: [{ read_at: 'x' }] }).read).toBe(true)
  })
  it('يرفض الروابط الخارجية', () => {
    expect(toNotification({ ...row, link: '//evil.com' }).link).toBe('')
    expect(toNotification({ ...row, link: 'https://evil.com' }).link).toBe('')
  })
})

describe('notificationDetail', () => {
  it('اسم العميل والمبلغ بأرقام إنجليزية', () => {
    const text = notificationDetail(toNotification(row))
    expect(text).toContain('أحمد')
    expect(text).toContain('3,000,000')
    expect(text).not.toMatch(/[٠-٩]/)
  })
  it('بلا مبلغ صالح يعرض الاسم فقط', () => {
    expect(notificationDetail(toNotification({ ...row, data: {} }))).toBe('أحمد')
  })
})

describe('relativeTime', () => {
  const now = new Date('2026-12-01T12:00:00Z').getTime()
  it('الآن ثم دقائق وساعات وأيام', () => {
    expect(relativeTime('2026-12-01T11:59:50Z', now)).toBe('الآن')
    expect(relativeTime('2026-12-01T11:55:00Z', now)).toMatch(/5/)
    expect(relativeTime('2026-12-01T09:00:00Z', now)).toMatch(/3/)
    expect(relativeTime('2026-11-30T12:00:00Z', now)).toBe('أمس')
  })
  it('بعد أسبوع: تاريخ كامل بأرقام إنجليزية', () => {
    const text = relativeTime('2026-11-01T12:00:00Z', now)
    expect(text).toMatch(/2026/)
    expect(text).not.toMatch(/[٠-٩]/)
  })
  it('تاريخ غير صالح', () => { expect(relativeTime('x', now)).toBe('') })
})

describe('badgeLabel', () => {
  it('يحدّ العدد عند 99+', () => {
    expect(badgeLabel(7)).toBe('7')
    expect(badgeLabel(120)).toBe('99+')
  })
})

describe('oauth', () => {
  it('عنوان العودة: /login مع next للمسارات غير الجذر', () => {
    expect(oauthRedirectUrl('https://shop.example', '/')).toBe('https://shop.example/login')
    expect(oauthRedirectUrl('https://shop.example', '/cart')).toBe('https://shop.example/login?next=%2Fcart')
  })
  it('رسائل الخطأ بالعربية', () => {
    expect(oauthErrorFromUrl('', '')).toBeNull()
    expect(oauthErrorFromUrl('?error=access_denied&error_description=User+cancelled', '')).toBe('أُلغي تسجيل الدخول بحساب Google.')
    expect(oauthErrorFromUrl('', '#error=validation_failed&error_description=Unsupported+provider:+provider+is+not+enabled'))
      .toBe('تسجيل الدخول بحساب Google غير مفعّل حالياً.')
    expect(oauthErrorFromUrl('?error=server_error', '')).toBe('تعذّر تسجيل الدخول بحساب Google. حاول مرة أخرى.')
  })
})
