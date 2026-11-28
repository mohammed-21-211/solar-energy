import { describe, expect, it } from 'vitest'
import {
  THEME_STORAGE_KEY, applyTheme, readStoredPreference, resolveTheme, storePreference,
} from './theme'

describe('resolveTheme', () => {
  it('يتبع إعداد الجهاز عند اختيار system', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })

  it('يتجاهل إعداد الجهاز عند اختيار صريح', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
})

describe('حفظ التفضيل', () => {
  it('القيمة الافتراضية system عند عدم وجود تفضيل', () => {
    expect(readStoredPreference()).toBe('system')
  })

  it('يحفظ ويقرأ التفضيل', () => {
    storePreference('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')
    expect(readStoredPreference()).toBe('dark')
  })

  it('يتجاهل القيم غير الصالحة', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'purple')
    expect(readStoredPreference()).toBe('system')
  })
})

describe('applyTheme', () => {
  it('يضيف ويزيل class dark', () => {
    const el = document.createElement('html')
    applyTheme('dark', el)
    expect(el.classList.contains('dark')).toBe(true)
    applyTheme('light', el)
    expect(el.classList.contains('dark')).toBe(false)
  })
})
