// ======================================================
// الأجهزة الشائعة في المنازل والمنشآت السورية
// القدرات تقديرية ومرجعها لوحات بيانات الأجهزة الشائعة في السوق؛
// مضاعف الإقلاع للمحرّكات حسب أدلة الإنفرترات (محرّك تعريفي: 3–6 أضعاف).
// ======================================================

export interface AppliancePreset {
  name: string
  watts: number
  hoursPerDay: number
  /** مضاعف قدرة الإقلاع: 1 لغير المحرّكات */
  surgeFactor: number
  group: 'home' | 'comfort' | 'kitchen' | 'water' | 'work'
}

export const APPLIANCE_PRESETS: AppliancePreset[] = [
  // إضاءة وإلكترونيات (بلا إقلاع)
  { name: 'إضاءة LED (لمبة)', watts: 12, hoursPerDay: 6, surgeFactor: 1, group: 'home' },
  { name: 'تلفزيون LED', watts: 80, hoursPerDay: 6, surgeFactor: 1, group: 'home' },
  { name: 'راوتر إنترنت', watts: 15, hoursPerDay: 24, surgeFactor: 1, group: 'home' },
  { name: 'شاحن هاتف', watts: 10, hoursPerDay: 4, surgeFactor: 1, group: 'home' },
  { name: 'جهاز كمبيوتر', watts: 200, hoursPerDay: 6, surgeFactor: 1, group: 'work' },
  { name: 'حاسوب محمول', watts: 65, hoursPerDay: 6, surgeFactor: 1, group: 'work' },
  { name: 'طابعة', watts: 350, hoursPerDay: 0.5, surgeFactor: 1.5, group: 'work' },

  // تبريد وتدفئة (محرّكات)
  { name: 'ثلاجة', watts: 150, hoursPerDay: 8, surgeFactor: 3, group: 'kitchen' },
  { name: 'فريزر', watts: 200, hoursPerDay: 8, surgeFactor: 3, group: 'kitchen' },
  { name: 'مكيف هواء (1.5 حصان)', watts: 1500, hoursPerDay: 6, surgeFactor: 5, group: 'comfort' },
  { name: 'مكيف إنفرتر (1.5 حصان)', watts: 1100, hoursPerDay: 6, surgeFactor: 1.5, group: 'comfort' },
  { name: 'مروحة سقف', watts: 75, hoursPerDay: 8, surgeFactor: 2, group: 'comfort' },
  { name: 'مدفأة كهربائية', watts: 1500, hoursPerDay: 4, surgeFactor: 1, group: 'comfort' },

  // مطبخ
  { name: 'غسالة ملابس', watts: 500, hoursPerDay: 1, surgeFactor: 3, group: 'kitchen' },
  { name: 'ميكروويف', watts: 1000, hoursPerDay: 0.5, surgeFactor: 1, group: 'kitchen' },
  { name: 'غلاية كهربائية', watts: 1500, hoursPerDay: 0.5, surgeFactor: 1, group: 'kitchen' },
  { name: 'خلاط كهربائي', watts: 400, hoursPerDay: 0.2, surgeFactor: 2, group: 'kitchen' },
  { name: 'جلاية أطباق', watts: 1200, hoursPerDay: 1, surgeFactor: 2, group: 'kitchen' },

  // مياه وزراعة
  { name: 'مضخة مياه منزلية', watts: 750, hoursPerDay: 2, surgeFactor: 4, group: 'water' },
  { name: 'مضخة غاطسة (1 حصان)', watts: 750, hoursPerDay: 4, surgeFactor: 5, group: 'water' },
  { name: 'مضخة ري (3 حصان)', watts: 2200, hoursPerDay: 5, surgeFactor: 5, group: 'water' },
  { name: 'سخان مياه كهربائي', watts: 2000, hoursPerDay: 1.5, surgeFactor: 1, group: 'water' },
]

export const APPLIANCE_GROUPS: Record<AppliancePreset['group'], string> = {
  home: 'إضاءة وإلكترونيات',
  comfort: 'تبريد وتدفئة',
  kitchen: 'المطبخ والغسيل',
  water: 'مياه وزراعة',
  work: 'مكتب وعمل',
}

export function findPreset(name: string): AppliancePreset | undefined {
  return APPLIANCE_PRESETS.find(p => p.name === name)
}

/**
 * مضاعف الإقلاع لجهاز: من القيمة المدخلة، أو من قائمة الأجهزة الجاهزة
 * بمطابقة الاسم، أو 1 إن كان الاسم غير معروف.
 */
export function surgeFactorFor(name: string, explicit?: number): number {
  if (typeof explicit === 'number' && Number.isFinite(explicit) && explicit >= 1) return explicit
  return findPreset(name)?.surgeFactor ?? 1
}
