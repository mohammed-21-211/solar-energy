// ======================================================
// الأدوار والصلاحيات (المرحلة 10)
//
// الفرض الفعلي في قاعدة البيانات (RLS + الدوال). هذه المصفوفة للعرض فقط (إخفاء القوائم والأزرار)،
// وهي مرآة لدالة role_permissions() في الترحيل 12 — اختبار يقارن النصّين حرفياً.
// «x» = قراءة وكتابة القسم، «x_read» = قراءة فقط. المالك/المدير = كل شيء + الإعدادات والأدوار والتدقيق.
// ======================================================

export const STAFF_ROLES = ['manager', 'sales', 'accountant', 'technician', 'viewer'] as const
export type StaffRole = (typeof STAFF_ROLES)[number]
/** الدور الظاهر في الواجهة: موظف، أو admin لمالك/مدير المؤسسة */
export type AccessRole = StaffRole | 'admin'

export const ROLE_PERMISSIONS: Record<StaffRole, readonly string[]> = {
  manager: ['catalog', 'inventory', 'costs', 'crm', 'quotes', 'sales', 'payments', 'expenses', 'projects', 'maintenance'],
  sales: ['crm', 'quotes', 'sales', 'inventory_read', 'projects_read', 'maintenance_read'],
  accountant: ['payments', 'expenses', 'costs', 'sales_read', 'quotes_read', 'crm_read', 'inventory_read'],
  technician: ['maintenance', 'projects_read', 'crm_read', 'inventory_read'],
  viewer: ['crm_read', 'sales_read', 'quotes_read', 'projects_read', 'maintenance_read', 'inventory_read'],
}

/** كل صلاحيات المالك/المدير (مرآة all_permissions()) */
export const ALL_PERMISSIONS: readonly string[] = [
  'catalog', 'inventory', 'costs', 'crm', 'quotes', 'sales', 'payments', 'expenses', 'projects', 'maintenance',
  'settings', 'users', 'audit',
]

export const ROLE_META: Record<StaffRole, { label: string; description: string }> = {
  manager: {
    label: 'مدير تشغيل',
    description: 'كل الأقسام التشغيلية بما فيها التكلفة والربح. بلا الإعدادات والأدوار وسجل التدقيق.',
  },
  sales: {
    label: 'مبيعات',
    description: 'العملاء والعروض وأوامر البيع. لا يرى التكلفة ولا الربح ولا المدفوعات والمصاريف.',
  },
  accountant: {
    label: 'محاسب',
    description: 'المدفوعات والمصاريف والتكلفة والربح. يقرأ الطلبات والعروض والعملاء دون تعديلها.',
  },
  technician: {
    label: 'فني',
    description: 'تذاكر الصيانة والضمانات. يقرأ المشاريع والعملاء والمخزون. لا مالية.',
  },
  viewer: {
    label: 'مشاهد',
    description: 'قراءة العملاء والطلبات والعروض والمشاريع والصيانة فقط، بلا أي تعديل ولا مالية.',
  },
}

export function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === 'string' && (STAFF_ROLES as readonly string[]).includes(value)
}

export function roleLabel(role: string | null | undefined): string {
  if (role === 'admin') return 'مالك / مدير'
  return isStaffRole(role) ? ROLE_META[role].label : 'بلا دور'
}

/** أقسام الصلاحيات بتسمياتها العربية (لعرض مصفوفة الأدوار) */
export const AREA_LABELS: Record<string, string> = {
  catalog: 'المنتجات والكتالوج',
  inventory: 'المخزون',
  costs: 'التكلفة والربح وأسعار الشراء',
  crm: 'العملاء والمتابعات',
  quotes: 'عروض الأسعار',
  sales: 'أوامر البيع',
  payments: 'المدفوعات',
  expenses: 'المصاريف',
  projects: 'المشاريع وفريق العمل',
  maintenance: 'الصيانة والضمانات',
}
export const AREA_LIST = Object.keys(AREA_LABELS)

export type AreaLevel = 'write' | 'read' | 'none'

/** مستوى وصول مجموعة صلاحيات إلى قسم */
export function areaLevel(perms: readonly string[], area: string): AreaLevel {
  if (perms.includes(area)) return 'write'
  if (perms.includes(`${area}_read`)) return 'read'
  return 'none'
}

export const canWrite = (perms: readonly string[], area: string) => perms.includes(area)
export const canRead = (perms: readonly string[], area: string) => areaLevel(perms, area) !== 'none'

/**
 * شرط الوصول لصفحة أو عنصر قائمة:
 *  - perm: صلاحية دقيقة (مثل settings)
 *  - read: كل هذه الأقسام قابلة للقراءة
 *  - anyRead: أحد هذه الأقسام قابل للقراءة على الأقل
 *  - بلا شروط: أي موظف
 */
export interface Access {
  perm?: string
  read?: string[]
  anyRead?: string[]
}

export function canAccess(perms: readonly string[], access: Access | undefined): boolean {
  if (!access) return true
  if (access.perm && !perms.includes(access.perm)) return false
  if (access.read && !access.read.every(a => canRead(perms, a))) return false
  if (access.anyRead && !access.anyRead.some(a => canRead(perms, a))) return false
  return true
}

/** تُستخدم عند غياب دالة my_access (قبل تطبيق الترحيل 12): المدير كل شيء، وغيره لا شيء */
export function fallbackPermissions(isAdmin: boolean): string[] {
  return isAdmin ? [...ALL_PERMISSIONS] : []
}

/** يحوّل ناتج my_access إلى حالة آمنة (لا نثق بالشكل) */
export function parseAccess(raw: unknown): { role: AccessRole | null; isAdmin: boolean; permissions: string[] } {
  if (!raw || typeof raw !== 'object') return { role: null, isAdmin: false, permissions: [] }
  const r = raw as { role?: unknown; is_admin?: unknown; permissions?: unknown }
  const permissions = Array.isArray(r.permissions) ? r.permissions.filter((p): p is string => typeof p === 'string') : []
  const isAdmin = r.is_admin === true
  const role: AccessRole | null = isAdmin ? 'admin' : isStaffRole(r.role) ? r.role : null
  return { role, isAdmin, permissions }
}
