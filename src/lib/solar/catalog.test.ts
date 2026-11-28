import { describe, it, expect } from 'vitest'
import type { Product } from '../../types'
import { closestPanel, panelOptions, suggestKit } from './catalog'
import { calculateSystem } from './engine'
import type { SolarSystemInput } from './types'

const product = (over: Partial<Product>): Product => ({
  id: over.id ?? 'p',
  name: 'منتج',
  description: '',
  price: 100,
  category: 'panel',
  image_url: '',
  stock_quantity: 50,
  is_featured: false,
  created_at: '2026-01-01',
  ...over,
})

const catalog: Product[] = [
  product({ id: 'panel-550', name: 'لوح 550W', category: 'panel', power_watts: 550, price: 1_000_000 }),
  product({ id: 'panel-400', name: 'لوح 400W', category: 'panel', power_watts: 400, price: 800_000 }),
  product({ id: 'bat-5', name: 'ليثيوم 5kWh', category: 'battery', capacity_kwh: 5, voltage: 48, price: 9_000_000 }),
  product({ id: 'bat-2', name: 'ليثيوم 2.4kWh', category: 'battery', capacity_kwh: 2.4, voltage: 48, price: 5_000_000 }),
  product({ id: 'inv-3k', name: 'إنفرتر 3kW', category: 'inverter', power_watts: 3000, price: 4_000_000 }),
  product({ id: 'inv-5k', name: 'إنفرتر 5kW', category: 'inverter', power_watts: 5000, price: 6_000_000 }),
  product({ id: 'cable', name: 'كبل', category: 'accessory', price: 50_000 }),
]

const input = (over: Partial<SolarSystemInput> = {}): SolarSystemInput => ({
  systemType: 'off_grid',
  loads: [{ id: 'l1', name: 'منزل', watts: 1000, hoursPerDay: 8, quantity: 1 }],
  sunHoursPerDay: 5,
  panelWatts: 550,
  battery: { chemistry: 'lithium', autonomyDays: 1, systemVoltage: 48 },
  ...over,
})

describe('خيارات الألواح من الكتالوج', () => {
  it('الألواح فقط ولها قدرة، مرتّبة تنازلياً', () => {
    expect(panelOptions(catalog).map(p => p.id)).toEqual(['panel-550', 'panel-400'])
  })

  it('يتجاهل الألواح بلا قدرة مسجّلة', () => {
    expect(panelOptions([product({ id: 'x', category: 'panel' })])).toHaveLength(0)
  })

  it('أقرب لوح لقدرة مطلوبة', () => {
    expect(closestPanel(catalog, 500)?.id).toBe('panel-550')
    expect(closestPanel(catalog, 420)?.id).toBe('panel-400')
    expect(closestPanel([], 400)).toBeNull()
  })
})

describe('المنظومة المقترحة من الكتالوج', () => {
  const result = calculateSystem(input())
  const kit = suggestKit(result, catalog)

  it('تقترح لوحاً وبطارية وإنفرتر', () => {
    expect(kit.items.map(i => i.role)).toEqual(['panel', 'battery', 'inverter'])
    expect(kit.missing).toEqual([])
    expect(kit.total).toBe(kit.items.reduce((s, i) => s + i.lineTotal, 0))
  })

  it('عدد الألواح يغطي القدرة المطلوبة', () => {
    const panel = kit.items.find(i => i.role === 'panel')!
    expect(panel.quantity * (panel.product.power_watts ?? 0)).toBeGreaterThanOrEqual(result.recommendedPanelWatts)
  })

  it('البطاريات تغطي السعة الاسمية', () => {
    const bat = kit.items.find(i => i.role === 'battery')!
    expect(bat.quantity * (bat.product.capacity_kwh ?? 0)).toBeGreaterThanOrEqual(result.battery!.nominalKwh)
  })

  it('الإنفرتر أصغر قدرة تكفي الحمل', () => {
    const inv = kit.items.find(i => i.role === 'inverter')!
    expect(inv.product.power_watts).toBeGreaterThanOrEqual(result.inverter.continuousW)
  })

  it('مبلغ الإجمالي = مجموع البنود', () => {
    expect(kit.total).toBeGreaterThan(0)
  })

  it('ملاحظة عند اختلاف قدرة اللوح المتوفر عن المحسوب', () => {
    const r = calculateSystem(input({ panelWatts: 450 }))
    const k = suggestKit(r, catalog)
    expect(k.items.find(i => i.role === 'panel')?.note).toContain('الكتالوج')
  })

  it('يُعلم أن أكبر إنفرتر لا يكفي', () => {
    const r = calculateSystem(input({ loads: [{ id: 'big', name: 'ورشة', watts: 10_000, hoursPerDay: 8, quantity: 1 }] }))
    const k = suggestKit(r, catalog)
    expect(k.items.find(i => i.role === 'inverter')?.note).toContain('أقل من القدرة المطلوبة')
  })

  it('المخزون غير الكافي مُعلَّم', () => {
    const scarce = catalog.map(p => (p.category === 'panel' ? { ...p, stock_quantity: 1 } : p))
    const k = suggestKit(calculateSystem(input()), scarce)
    expect(k.items.find(i => i.role === 'panel')?.shortStock).toBe(true)
  })

  it('كتالوج فارغ: كل الأدوار ناقصة ولا مبلغ', () => {
    const k = suggestKit(calculateSystem(input()), [])
    expect(k.missing).toEqual(['panel', 'battery', 'inverter'])
    expect(k.total).toBeNull()
    expect(k.items).toEqual([])
  })

  it('المنظومة المربوطة بالشبكة لا تقترح بطاريات', () => {
    const k = suggestKit(calculateSystem(input({ systemType: 'on_grid' })), catalog)
    expect(k.items.some(i => i.role === 'battery')).toBe(false)
  })
})
