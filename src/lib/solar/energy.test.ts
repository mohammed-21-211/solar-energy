import { describe, it, expect } from 'vitest'
import {
  connectedLoadW,
  dailyEnergyWh,
  isUsableLoad,
  largestLoadW,
  loadDailyWh,
  simultaneousLoadW,
  surgeLoadW,
  topConsumer,
} from './energy'
import type { LoadInput } from './types'

const load = (over: Partial<LoadInput> = {}): LoadInput => ({
  id: 'l1', name: 'جهاز', watts: 100, hoursPerDay: 5, quantity: 2, ...over,
})

describe('الاستهلاك اليومي', () => {
  it('قدرة × ساعات × عدد', () => {
    expect(loadDailyWh(load())).toBe(1000)
  })

  it('يجمع كل الأجهزة', () => {
    expect(dailyEnergyWh([load(), load({ id: 'l2', watts: 50, hoursPerDay: 4, quantity: 1 })])).toBe(1200)
  })

  it('يتجاهل الأجهزة غير الصالحة (قدرة أو عدد صفر)', () => {
    expect(dailyEnergyWh([load({ watts: 0 }), load({ id: 'x', quantity: 0 })])).toBe(0)
    expect(isUsableLoad(load({ watts: 0 }))).toBe(false)
    expect(isUsableLoad(load({ hoursPerDay: 0 }))).toBe(true) // جهاز احتياطي: قدرة بلا استهلاك
  })

  it('جهاز بساعات صفر لا يضيف طاقة لكنه يضيف حملاً لحظياً', () => {
    const loads = [load({ hoursPerDay: 0, quantity: 1, watts: 800 })]
    expect(dailyEnergyWh(loads)).toBe(0)
    expect(connectedLoadW(loads)).toBe(800)
  })

  it('أعلى جهاز استهلاكاً', () => {
    const big = load({ id: 'big', name: 'مكيف', watts: 1500, hoursPerDay: 6, quantity: 1 })
    expect(topConsumer([load(), big])?.load.id).toBe('big')
    expect(topConsumer([])).toBeNull()
  })
})

describe('الأحمال اللحظية', () => {
  it('مجموع الأحمال = قدرة × عدد', () => {
    expect(connectedLoadW([load(), load({ id: 'l2', watts: 300, quantity: 1 })])).toBe(500)
  })

  it('أكبر حمل منفرد', () => {
    expect(largestLoadW([load(), load({ id: 'l2', watts: 1500, quantity: 1 })])).toBe(1500)
  })

  it('عامل التزامن يخفّض الحمل اللحظي', () => {
    expect(simultaneousLoadW([load()], 0.7)).toBeCloseTo(140, 5)
  })

  it('الحمل اللحظي لا يقل عن أكبر حمل منفرد', () => {
    // مكيف 1500W وحده: 1500 × 0.5 = 750 لكنه قد يعمل وحده
    expect(simultaneousLoadW([load({ watts: 1500, quantity: 1 })], 0.5)).toBe(1500)
  })

  it('لا أحمال ⇒ صفر', () => {
    expect(simultaneousLoadW([], 0.7)).toBe(0)
    expect(surgeLoadW([], 0.7)).toBe(0)
  })
})

describe('قدرة الإقلاع', () => {
  it('أحمال بلا محرّكات: الإقلاع = الحمل اللحظي', () => {
    expect(surgeLoadW([load({ name: 'إضاءة LED (لمبة)', watts: 12, quantity: 10 })], 1)).toBe(120)
  })

  it('يأخذ مضاعف الإقلاع من قائمة الأجهزة الجاهزة عند مطابقة الاسم', () => {
    // ثلاجة 150W مضاعفها 3: 150×3 = 450 بدل 150
    const loads = [load({ name: 'ثلاجة', watts: 150, quantity: 1 }), load({ id: 'l2', name: 'إضاءة LED (لمبة)', watts: 100, quantity: 1 })]
    expect(surgeLoadW(loads, 1)).toBe(250 - 150 + 450)
  })

  it('المضاعف الصريح يتقدّم على القائمة', () => {
    const loads = [load({ name: 'ثلاجة', watts: 100, quantity: 1, surgeFactor: 6 })]
    expect(surgeLoadW(loads, 1)).toBe(600)
  })

  it('يحسب إقلاع أكبر محرّك فقط لا كل المحرّكات معاً', () => {
    const loads = [
      load({ id: 'a', name: 'مضخة', watts: 1000, quantity: 1, surgeFactor: 4 }),
      load({ id: 'b', name: 'ثلاجة', watts: 200, quantity: 1, surgeFactor: 3 }),
    ]
    // الأسوأ: المضخة تُقلع (4000) + الثلاجة تعمل (200) = 4200
    expect(surgeLoadW(loads, 1)).toBe(4200)
  })

  it('جهاز بعدد أكبر من واحد: وحدة واحدة فقط تُقلع', () => {
    const loads = [load({ name: 'ثلاجة', watts: 100, quantity: 3, surgeFactor: 3 })]
    // 300 عادي، إحداها تُقلع: 300 − 100 + 300 = 500
    expect(surgeLoadW(loads, 1)).toBe(500)
  })
})
