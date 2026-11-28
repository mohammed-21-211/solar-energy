// ======================================================
// الربط بالكتالوج: ترجمة نتيجة الحساب إلى منتجات حقيقية من المتجر
// دوال خالصة — تستقبل قائمة المنتجات ولا تتصل بالقاعدة.
// ======================================================

import type { Product } from '../../types'
import type { SolarSystemResult } from './types'

export type KitRole = 'panel' | 'battery' | 'inverter'

export const ROLE_LABELS: Record<KitRole, string> = {
  panel: 'الألواح الشمسية',
  battery: 'البطاريات',
  inverter: 'الإنفرتر',
}

export interface KitItem {
  role: KitRole
  product: Product
  quantity: number
  /** مجموع سعر البند (سعر الوحدة × العدد) */
  lineTotal: number
  /** ملاحظة عربية: لماذا هذا المنتج، أو ما الذي لم يتوفّر بالمقاس المطلوب */
  note?: string
  /** المخزون لا يكفي العدد المطلوب */
  shortStock: boolean
}

export interface KitSuggestion {
  items: KitItem[]
  /** الأدوار التي لا يوجد لها منتج مناسب في الكتالوج */
  missing: KitRole[]
  /** مجموع الأسعار (بعملة الكتالوج) — null إن كان أي بند ناقصاً */
  total: number | null
}

/** ألواح الكتالوج التي لها قدرة معلومة، من الأكبر إلى الأصغر */
export function panelOptions(products: Product[]): Product[] {
  return products
    .filter(p => p.category === 'panel' && typeof p.power_watts === 'number' && (p.power_watts ?? 0) > 0)
    .sort((a, b) => (b.power_watts ?? 0) - (a.power_watts ?? 0))
}

/** أقرب لوح في الكتالوج إلى قدرة مطلوبة */
export function closestPanel(products: Product[], watts: number): Product | null {
  const options = panelOptions(products)
  if (options.length === 0) return null
  return options.reduce((best, p) =>
    Math.abs((p.power_watts ?? 0) - watts) < Math.abs((best.power_watts ?? 0) - watts) ? p : best,
  )
}

function batteryOptions(products: Product[]): Product[] {
  return products
    .filter(p => p.category === 'battery' && typeof p.capacity_kwh === 'number' && (p.capacity_kwh ?? 0) > 0)
    .sort((a, b) => (a.capacity_kwh ?? 0) - (b.capacity_kwh ?? 0))
}

function inverterOptions(products: Product[]): Product[] {
  return products
    .filter(p => p.category === 'inverter' && typeof p.power_watts === 'number' && (p.power_watts ?? 0) > 0)
    .sort((a, b) => (a.power_watts ?? 0) - (b.power_watts ?? 0))
}

/**
 * يبني قائمة المنتجات المقترحة لنتيجة حساب.
 * القواعد: اللوح = المحدَّد في الحساب (أو أقرب قدرة)، البطاريات = أصغر عدد يغطي
 * السعة الاسمية، الإنفرتر = أصغر قدرة تكفي القدرة المستمرة (وإن لم تكفِ أي قدرة
 * يُقترح الأكبر المتوفر مع ملاحظة).
 */
export function suggestKit(result: SolarSystemResult, products: Product[]): KitSuggestion {
  const items: KitItem[] = []
  const missing: KitRole[] = []

  // ① الألواح
  const panel = closestPanel(products, result.panel.unitWatts)
  if (panel && result.panel.count > 0) {
    const panelWatts = panel.power_watts ?? result.panel.unitWatts
    // إن اختلفت قدرة اللوح المتوفر عن المحسوبة يُعاد حساب العدد على قدرته
    const quantity = Math.ceil(result.panel.requiredWatts / panelWatts)
    items.push({
      role: 'panel',
      product: panel,
      quantity,
      lineTotal: quantity * panel.price,
      note:
        panelWatts !== result.panel.unitWatts
          ? `الكتالوج يوفّر ألواح ${panelWatts}W؛ أُعيد حساب العدد على قدرتها.`
          : undefined,
      shortStock: panel.stock_quantity < quantity,
    })
  } else if (result.panel.count > 0) {
    missing.push('panel')
  }

  // ② البطاريات
  if (result.battery && result.battery.nominalKwh > 0) {
    const options = batteryOptions(products)
    // نفضّل بطارية تطابق جهد المنظومة إن كان الجهد مسجّلاً
    const voltageMatch = options.filter(p => !p.voltage || p.voltage === result.battery?.systemVoltage || p.voltage === result.battery?.unitVoltage)
    const pool = voltageMatch.length > 0 ? voltageMatch : options
    // أقل عدد وحدات: نختار الأكبر سعة ضمن المجموعة
    const battery = pool[pool.length - 1] ?? null
    if (battery) {
      const capacity = battery.capacity_kwh ?? 0
      const quantity = Math.ceil(result.battery.nominalKwh / capacity)
      items.push({
        role: 'battery',
        product: battery,
        quantity,
        lineTotal: quantity * battery.price,
        note: `تغطي ${(quantity * capacity).toFixed(1)} kWh من أصل ${result.battery.nominalKwh.toFixed(1)} kWh مطلوبة.`,
        shortStock: battery.stock_quantity < quantity,
      })
    } else {
      missing.push('battery')
    }
  }

  // ③ الإنفرتر
  if (result.inverter.continuousW > 0) {
    const options = inverterOptions(products)
    const fit = options.find(p => (p.power_watts ?? 0) >= result.inverter.continuousW)
    const biggest = options[options.length - 1]
    const inverter = fit ?? biggest ?? null
    if (inverter) {
      items.push({
        role: 'inverter',
        product: inverter,
        quantity: 1,
        lineTotal: inverter.price,
        note: fit
          ? undefined
          : `أكبر إنفرتر متوفر (${inverter.power_watts}W) أقل من القدرة المطلوبة (${result.inverter.continuousW}W) — يلزم إنفرتر أكبر أو توزيع الأحمال.`,
        shortStock: inverter.stock_quantity < 1,
      })
    } else {
      missing.push('inverter')
    }
  }

  const total = missing.length === 0 && items.length > 0
    ? items.reduce((sum, item) => sum + item.lineTotal, 0)
    : null

  return { items, missing, total }
}
