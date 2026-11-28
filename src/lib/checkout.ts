import { normalizePhone } from './whatsapp'

// ======================================================
// بيانات التوصيل في السلة — المحافظات والتحقق من الحقول
// ======================================================

export const GOVERNORATES = [
  'دمشق', 'ريف دمشق', 'حلب', 'حمص', 'حماة', 'اللاذقية', 'طرطوس', 'إدلب',
  'درعا', 'السويداء', 'القنيطرة', 'دير الزور', 'الرقة', 'الحسكة',
] as const

export interface DeliveryForm {
  governorate: string
  address: string
  phone: string
  notes: string
}

export type DeliveryErrors = Partial<Record<keyof DeliveryForm, string>>

export const EMPTY_DELIVERY: DeliveryForm = { governorate: '', address: '', phone: '', notes: '' }

export function validateDelivery(form: DeliveryForm): DeliveryErrors {
  const errors: DeliveryErrors = {}
  if (!form.governorate) errors.governorate = 'اختر المحافظة'
  const address = form.address.trim()
  if (!address) errors.address = 'أدخل العنوان التفصيلي'
  else if (address.length < 6) errors.address = 'العنوان قصير جداً — اذكر المنطقة والحي والشارع'
  if (!form.phone.trim()) errors.phone = 'أدخل رقم الهاتف'
  else if (!normalizePhone(form.phone)) errors.phone = 'رقم الهاتف غير صحيح، مثال: 0944123456'
  if (form.notes.length > 500) errors.notes = 'الملاحظات أطول من 500 حرف'
  return errors
}

/** العنوان كما يُحفظ في الطلب (حقل shipping_address نصي واحد) */
export function formatShippingAddress(form: DeliveryForm): string {
  return [form.governorate, form.address.trim()].filter(Boolean).join(' — ')
}
