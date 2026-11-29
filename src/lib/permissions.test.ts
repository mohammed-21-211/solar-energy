import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SECTION_ACCESS, type AdminSection } from './adminAccess'
import {
  ALL_PERMISSIONS, AREA_LIST, ROLE_PERMISSIONS, STAFF_ROLES, areaLevel, canAccess, canRead, canWrite, fallbackPermissions,
  isStaffRole, parseAccess, roleLabel,
} from './permissions'
import { DASHBOARD_NAV, visibleNav } from '../components/dashboard/navigation'

const sql = readFileSync(resolve(process.cwd(), 'supabase/migrations/20260711000012_roles_audit_fx.sql'), 'utf8')

const listOf = (raw: string) => [...raw.matchAll(/'([a-z_]+)'/g)].map(m => m[1])

describe('مصفوفة الصلاحيات تطابق القاعدة', () => {
  it('role_permissions في الترحيل 12 = ROLE_PERMISSIONS في الواجهة (لكل دور، بالترتيب)', () => {
    const body = sql.slice(sql.indexOf('FUNCTION solar_energy_syria.role_permissions'), sql.indexOf('FUNCTION solar_energy_syria.all_permissions'))
    const fromSql: Record<string, string[]> = {}
    for (const m of body.matchAll(/WHEN '(\w+)'\s+THEN ARRAY\[([^\]]*)\]/g)) fromSql[m[1]] = listOf(m[2])
    expect(Object.keys(fromSql).sort()).toEqual([...STAFF_ROLES].sort())
    for (const r of STAFF_ROLES) expect(fromSql[r], r).toEqual([...ROLE_PERMISSIONS[r]])
  })

  it('all_permissions في الترحيل = ALL_PERMISSIONS', () => {
    const body = sql.slice(sql.indexOf('FUNCTION solar_energy_syria.all_permissions'), sql.indexOf('FUNCTION solar_energy_syria.has_permission'))
    const arr = body.match(/ARRAY\[([\s\S]*?)\]/)![1]
    expect(listOf(arr)).toEqual([...ALL_PERMISSIONS])
  })

  it('قيد الأدوار في الجدول = قائمة الأدوار في الواجهة', () => {
    const m = sql.match(/staff_roles_role_valid CHECK \(role IN \(([^)]*)\)\)/)!
    expect(listOf(m[1])).toEqual([...STAFF_ROLES])
  })

  it('كل صلاحية موظف تنتمي لقسم معروف (x أو x_read)', () => {
    for (const r of STAFF_ROLES) {
      for (const p of ROLE_PERMISSIONS[r]) expect(AREA_LIST, `${r}:${p}`).toContain(p.replace(/_read$/, ''))
    }
  })
})

describe('قواعد الأدوار (خصوصية التكلفة وحدود كل دور)', () => {
  it('التكلفة والربح للمدير التشغيلي والمحاسب فقط', () => {
    const withCosts = STAFF_ROLES.filter(r => ROLE_PERMISSIONS[r].includes('costs'))
    expect(withCosts.sort()).toEqual(['accountant', 'manager'])
  })

  it('لا دور موظف يملك الإعدادات أو الأدوار أو التدقيق', () => {
    for (const r of STAFF_ROLES) for (const p of ['settings', 'users', 'audit']) expect(ROLE_PERMISSIONS[r]).not.toContain(p)
  })

  it('المشاهد قراءة فقط', () => {
    expect(ROLE_PERMISSIONS.viewer.every(p => p.endsWith('_read'))).toBe(true)
  })

  it('البائع يعدّل المبيعات ولا يرى المال', () => {
    const p = ROLE_PERMISSIONS.sales
    expect(canWrite(p, 'sales') && canWrite(p, 'quotes') && canWrite(p, 'crm')).toBe(true)
    expect(canRead(p, 'payments') || canRead(p, 'expenses') || canRead(p, 'costs')).toBe(false)
  })

  it('areaLevel يميّز الكتابة والقراءة واللا وصول', () => {
    expect(areaLevel(['crm'], 'crm')).toBe('write')
    expect(areaLevel(['crm_read'], 'crm')).toBe('read')
    expect(areaLevel(['crm_read'], 'sales')).toBe('none')
    expect(areaLevel([], 'crm')).toBe('none')
  })

  it('تسميات الأدوار', () => {
    expect(roleLabel('admin')).toBe('مالك / مدير')
    expect(roleLabel('sales')).toBe('مبيعات')
    expect(roleLabel(null)).toBe('بلا دور')
    expect(isStaffRole('manager') && !isStaffRole('admin') && !isStaffRole(5)).toBe(true)
  })
})

describe('canAccess وparseAccess', () => {
  it('الشروط: perm وread وanyRead معاً', () => {
    expect(canAccess([], undefined)).toBe(true)
    expect(canAccess(['crm_read'], { read: ['crm'] })).toBe(true)
    expect(canAccess(['crm_read'], { read: ['crm', 'sales'] })).toBe(false)
    expect(canAccess(['expenses'], { anyRead: ['payments', 'expenses'] })).toBe(true)
    expect(canAccess(['crm'], { anyRead: ['payments', 'expenses'] })).toBe(false)
    expect(canAccess(['settings'], { perm: 'settings' })).toBe(true)
    expect(canAccess(['crm'], { perm: 'settings' })).toBe(false)
  })

  it('parseAccess لا يثق بالشكل', () => {
    expect(parseAccess(null)).toEqual({ role: null, isAdmin: false, permissions: [] })
    expect(parseAccess('x')).toEqual({ role: null, isAdmin: false, permissions: [] })
    expect(parseAccess({ role: 'hacker', is_admin: false, permissions: ['a', 5, 'b'] })).toEqual({ role: null, isAdmin: false, permissions: ['a', 'b'] })
    expect(parseAccess({ role: 'sales', is_admin: false, permissions: ['sales'] }).role).toBe('sales')
    expect(parseAccess({ role: 'x', is_admin: true, permissions: [] }).role).toBe('admin')
    expect(parseAccess({ is_admin: 'true', permissions: [] }).isAdmin).toBe(false)
  })

  it('الاحتياط قبل الترحيل: المدير كل شيء وغيره لا شيء', () => {
    expect(fallbackPermissions(true)).toEqual([...ALL_PERMISSIONS])
    expect(fallbackPermissions(false)).toEqual([])
  })
})

describe('القائمة وحراس المسارات', () => {
  const sections = Object.keys(SECTION_ACCESS) as AdminSection[]
  const labelsFor = (perms: readonly string[]) => visibleNav(perms).flatMap(g => g.items.map(i => i.label))

  it('كل عنصر قائمة له قسم معرَّف في خريطة الوصول', () => {
    for (const i of DASHBOARD_NAV.flatMap(g => g.items)) expect(sections).toContain(i.section)
  })

  it('المالك/المدير يرى كل شيء بما فيه الأدوار والتدقيق وأسعار الصرف', () => {
    const all = DASHBOARD_NAV.flatMap(g => g.items).length
    expect(visibleNav(ALL_PERMISSIONS).flatMap(g => g.items)).toHaveLength(all)
    expect(labelsFor(ALL_PERMISSIONS)).toEqual(expect.arrayContaining(['الموظفون والأدوار', 'سجل التدقيق', 'أسعار الصرف']))
  })

  it('لا دور موظف يرى الإعدادات والأدوار والتدقيق وأسعار الصرف', () => {
    for (const r of STAFF_ROLES) {
      const labels = labelsFor(ROLE_PERMISSIONS[r])
      for (const hidden of ['الإعدادات', 'الموظفون والأدوار', 'سجل التدقيق', 'أسعار الصرف']) expect(labels, `${r}:${hidden}`).not.toContain(hidden)
    }
  })

  it('البائع: العملاء والعروض والطلبات، بلا المالية والصيانة التشغيلية', () => {
    const l = labelsFor(ROLE_PERMISSIONS.sales)
    expect(l).toEqual(expect.arrayContaining(['العملاء', 'عروض الأسعار', 'الطلبات']))
    expect(l).not.toContain('المصاريف')
    expect(l).not.toContain('الملخص المالي')
    expect(l).not.toContain('التحليلات')
  })

  it('المحاسب: المالية، ولا يفتح المشاريع ولا التذاكر', () => {
    const l = labelsFor(ROLE_PERMISSIONS.accountant)
    expect(l).toEqual(expect.arrayContaining(['الملخص المالي', 'المصاريف', 'الطلبات']))
    expect(l).not.toContain('مشاريع التركيب')
    expect(l).not.toContain('تذاكر الصيانة')
  })

  it('التحليلات لمن يقرأ كل أقسامها فقط (مدير التشغيل)', () => {
    expect(labelsFor(ROLE_PERMISSIONS.manager)).toContain('التحليلات')
    for (const r of ['sales', 'accountant', 'technician', 'viewer'] as const) expect(labelsFor(ROLE_PERMISSIONS[r])).not.toContain('التحليلات')
  })

  it('لا مجموعة فارغة في القائمة', () => {
    for (const r of STAFF_ROLES) for (const g of visibleNav(ROLE_PERMISSIONS[r])) expect(g.items.length).toBeGreaterThan(0)
    // بلا صلاحيات: الأقسام غير المقيَّدة فقط (المنتجات علنية أصلاً)
    expect(labelsFor([])).toEqual(['نظرة عامة', 'المنتجات', 'الكتالوج'])
  })
})
