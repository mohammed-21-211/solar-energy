import { formatUnit } from './format'
import type { Product } from '../types'

/** المواصفات المختصرة المعبّأة فقط (للبطاقات) */
export function productSpecs(p: Pick<Product, 'power_watts' | 'capacity_kwh' | 'voltage'>): string[] {
  return [
    p.power_watts ? formatUnit(p.power_watts, 'W', 0) : null,
    p.capacity_kwh ? formatUnit(p.capacity_kwh, 'kWh', 2) : null,
    p.voltage ? formatUnit(p.voltage, 'V', 0) : null,
  ].filter((s): s is string => Boolean(s))
}

export type StockState = 'out' | 'low' | 'in'

/** حالة التوفر — "منخفض" عند 5 قطع أو أقل */
export function stockState(quantity: number, lowThreshold = 5): StockState {
  if (quantity <= 0) return 'out'
  if (quantity <= lowThreshold) return 'low'
  return 'in'
}
