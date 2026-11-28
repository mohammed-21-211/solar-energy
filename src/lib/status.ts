import type { OrderStatus } from '../types'

export type BadgeTone = 'neutral' | 'primary' | 'accent' | 'success' | 'warning' | 'danger' | 'info'

// حالات الطلب: مصدر واحد للتسمية واللون
export const ORDER_STATUS_META: Record<OrderStatus, { label: string; tone: BadgeTone }> = {
  pending:   { label: 'قيد المراجعة', tone: 'warning' },
  confirmed: { label: 'مؤكد',         tone: 'info' },
  shipped:   { label: 'تم الشحن',     tone: 'primary' },
  delivered: { label: 'تم التسليم',   tone: 'success' },
  cancelled: { label: 'ملغي',         tone: 'danger' },
}
