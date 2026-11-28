import { describe, expect, it } from 'vitest'
import {
  ACTIVITY_TYPES, EMPTY_CONTACT_FORM, EMPTY_CUSTOMER_FORM, EMPTY_LEAD_FORM, GOVERNORATES, LEAD_STAGES,
  MANUAL_ACTIVITY_TYPES, OPEN_STAGES, STAGE_META,
  countFollowUps, crmErrorMessage, defaultFollowUpDue, findDuplicatePhone, followUpBucket,
  fromLocalInputValue, governorateLabel, groupByStage, isClosedStage, nextStage, normalizePhone,
  summarizePipeline, sumByCurrency, toLocalInputValue, validateContact, validateCustomer,
  validateFollowUp, validateLead, whatsappLink,
} from './crm'
import type { FollowUp, Lead } from '../types'

function lead(over: Partial<Lead> = {}): Lead {
  return {
    id: 'l1', organization_id: 'org', name: 'أم سامر', phone: '0933555666', email: '', governorate: 'aleppo',
    source: 'whatsapp', interest: '', expected_value: null, currency: 'SYP', stage: 'new', lost_reason: '',
    expected_close_date: null, customer_id: null, notes: '', closed_at: null, created_by: null,
    created_at: '2026-11-01T10:00:00Z', updated_at: '2026-11-01T10:00:00Z', ...over,
  }
}

describe('مراحل البيع', () => {
  it('لكل مرحلة تسمية عربية ولون، والمرحلتان النهائيتان مغلقتان فقط', () => {
    expect(LEAD_STAGES).toHaveLength(7)
    for (const s of LEAD_STAGES) expect(STAGE_META[s].label.length).toBeGreaterThan(0)
    expect(LEAD_STAGES.filter(isClosedStage)).toEqual(['won', 'lost'])
    expect(OPEN_STAGES).toEqual(['new', 'contacted', 'site_visit', 'quoted', 'negotiation'])
  })

  it('nextStage يتقدم في المسار وآخر مفتوحة تنتقل إلى «تم البيع»', () => {
    expect(nextStage('new')).toBe('contacted')
    expect(nextStage('quoted')).toBe('negotiation')
    expect(nextStage('negotiation')).toBe('won')
  })

  it('nextStage لا شيء بعد الإغلاق', () => {
    expect(nextStage('won')).toBeNull()
    expect(nextStage('lost')).toBeNull()
  })
})

describe('تجميع الأعمدة والمؤشرات', () => {
  const leads = [
    lead({ id: 'a', stage: 'new', expected_value: 100, created_at: '2026-11-01T00:00:00Z' }),
    lead({ id: 'b', stage: 'new', expected_value: 50, created_at: '2026-11-05T00:00:00Z' }),
    lead({ id: 'c', stage: 'quoted', expected_value: 10, currency: 'USD' }),
    lead({ id: 'd', stage: 'won', expected_value: 999 }),
    lead({ id: 'e', stage: 'lost', lost_reason: 'سعر' }),
    lead({ id: 'f', stage: 'won' }),
  ]

  it('groupByStage: عمود لكل مرحلة، والأحدث أولاً', () => {
    const cols = groupByStage(leads)
    expect(cols.map(c => c.stage)).toEqual(LEAD_STAGES)
    expect(cols[0].leads.map(l => l.id)).toEqual(['b', 'a'])
    expect(cols.find(c => c.stage === 'contacted')!.leads).toEqual([])
  })

  it('المجاميع لكل عملة منفصلة ولا تُجمع الليرة مع الدولار', () => {
    expect(sumByCurrency(leads.filter(l => l.stage !== 'won'))).toEqual({ SYP: 150, USD: 10 })
    expect(groupByStage(leads)[0].totals).toEqual({ SYP: 150 })
  })

  it('القيمة غير المحددة لا تُحسب صفراً مضللاً', () => {
    expect(sumByCurrency([lead({ expected_value: null })])).toEqual({})
  })

  it('summarizePipeline: مفتوحة/فوز/خسارة ونسبة الفوز', () => {
    const s = summarizePipeline(leads)
    expect(s.open).toBe(3)
    expect(s.won).toBe(2)
    expect(s.lost).toBe(1)
    expect(s.winRate).toBeCloseTo(2 / 3)
    expect(s.openValue).toEqual({ SYP: 150, USD: 10 })
  })

  it('نسبة الفوز null بلا صفقات مغلقة (لا قسمة على صفر)', () => {
    expect(summarizePipeline([lead()]).winRate).toBeNull()
    expect(summarizePipeline([]).winRate).toBeNull()
  })
})

describe('المتابعات', () => {
  // «الآن» = 15 تشرين الثاني 2026 الساعة 14:00 بالتوقيت المحلي
  const now = new Date(2026, 10, 15, 14, 0)
  const at = (d: number, h: number) => new Date(2026, 10, d, h, 0).toISOString()
  const fu = (status: FollowUp['status'], due_at: string): Pick<FollowUp, 'status' | 'due_at'> => ({ status, due_at })

  it('تصنيف المتأخرة واليوم والقادمة', () => {
    expect(followUpBucket(fu('pending', at(14, 23)), now)).toBe('overdue')
    expect(followUpBucket(fu('pending', at(15, 0)), now)).toBe('today')
    expect(followUpBucket(fu('pending', at(15, 9)), now)).toBe('today')
    expect(followUpBucket(fu('pending', at(15, 23)), now)).toBe('today')
    expect(followUpBucket(fu('pending', at(16, 0)), now)).toBe('upcoming')
  })

  it('متابعة اليوم التي فات وقتها لا تُحسب متأخرة إلا بعد انتهاء اليوم', () => {
    expect(followUpBucket(fu('pending', at(15, 8)), now)).toBe('today')
  })

  it('المنجزة والملغاة لا تُحسب متأخرة مهما كان موعدها', () => {
    expect(followUpBucket(fu('done', at(1, 8)), now)).toBe('done')
    expect(followUpBucket(fu('cancelled', at(1, 8)), now)).toBe('cancelled')
  })

  it('countFollowUps يجمع كل الفئات', () => {
    const base = { id: 'x', organization_id: 'o', lead_id: 'l', customer_id: null, title: 't', note: '', completed_at: null, created_by: null, created_at: '', updated_at: '' }
    const list: FollowUp[] = [
      { ...base, status: 'pending', due_at: at(1, 9) },
      { ...base, status: 'pending', due_at: at(15, 9) },
      { ...base, status: 'pending', due_at: at(20, 9) },
      { ...base, status: 'done', due_at: at(1, 9) },
    ]
    expect(countFollowUps(list, now)).toEqual({ overdue: 1, today: 1, upcoming: 1, done: 1, cancelled: 0 })
  })

  it('تحويل datetime-local ذهاباً وإياباً بلا انزياح', () => {
    const iso = new Date(2026, 10, 15, 9, 30).toISOString()
    const local = toLocalInputValue(iso)
    expect(local).toBe('2026-11-15T09:30')
    expect(fromLocalInputValue(local)).toBe(iso)
  })

  it('fromLocalInputValue يرفض الفارغ وغير الصالح', () => {
    expect(fromLocalInputValue('')).toBeNull()
    expect(fromLocalInputValue('ليس تاريخاً')).toBeNull()
  })

  it('الموعد الافتراضي غداً التاسعة صباحاً', () => {
    expect(defaultFollowUpDue(now)).toBe('2026-11-16T09:00')
  })
})

describe('الهاتف والتكرار', () => {
  it('normalizePhone يوحّد الصيغ السورية والأرقام الهندية', () => {
    expect(normalizePhone('0944 111 222')).toBe('944111222')
    expect(normalizePhone('+963 944-111-222')).toBe('944111222')
    expect(normalizePhone('00963944111222')).toBe('944111222')
    expect(normalizePhone('٠٩٤٤١١١٢٢٢')).toBe('944111222')
  })

  it('findDuplicatePhone يكشف الرقم نفسه بصيغة مختلفة ويتجاهل السجل الجاري تعديله', () => {
    const rows = [{ id: 'a', phone: '0944111222' }, { id: 'b', phone: '0933000000' }]
    expect(findDuplicatePhone('+963944111222', rows)?.id).toBe('a')
    expect(findDuplicatePhone('0944111222', rows, 'a')).toBeUndefined()
    expect(findDuplicatePhone('0955999999', rows)).toBeUndefined()
  })

  it('أرقام قصيرة جداً لا تُعدّ تكراراً', () => {
    expect(findDuplicatePhone('123', [{ id: 'a', phone: '123' }])).toBeUndefined()
  })

  it('whatsappLink يبني رابطاً دولياً أو null', () => {
    expect(whatsappLink('0944111222')).toBe('https://wa.me/963944111222')
    expect(whatsappLink('+963944111222')).toBe('https://wa.me/963944111222')
    expect(whatsappLink('12')).toBeNull()
    expect(whatsappLink('')).toBeNull()
  })
})

describe('المحافظات', () => {
  it('هي نفس مناطق الحاسبة الشمسية', () => {
    expect(GOVERNORATES.length).toBeGreaterThanOrEqual(14)
    expect(governorateLabel('aleppo')).toBe('حلب')
  })
  it('قيمة غير معروفة تُعرض كما هي، والفارغة شرطة', () => {
    expect(governorateLabel('xyz')).toBe('xyz')
    expect(governorateLabel('')).toBe('—')
    expect(governorateLabel(null)).toBe('—')
  })
})

describe('التحقق من النماذج', () => {
  it('عميل: الاسم ووسيلة التواصل مطلوبان', () => {
    const e = validateCustomer(EMPTY_CUSTOMER_FORM)
    expect(e.name).toBeTruthy()
    expect(e.phone).toBeTruthy()
  })

  it('عميل صالح بهاتف فقط أو ببريد فقط', () => {
    expect(validateCustomer({ ...EMPTY_CUSTOMER_FORM, name: 'أبو خالد', phone: '0944111222' })).toEqual({})
    expect(validateCustomer({ ...EMPTY_CUSTOMER_FORM, name: 'أبو خالد', email: 'a@b.co' })).toEqual({})
  })

  it('الشركة تتطلب اسم الشركة', () => {
    const e = validateCustomer({ ...EMPTY_CUSTOMER_FORM, customer_type: 'company', name: 'م. سامر', phone: '0944111222' })
    expect(e.company_name).toBeTruthy()
  })

  it('هاتف وبريد غير صالحين', () => {
    const e = validateCustomer({ ...EMPTY_CUSTOMER_FORM, name: 'أبو خالد', phone: 'abc', email: 'x' })
    expect(e.phone).toBeTruthy()
    expect(e.email).toBeTruthy()
  })

  it('عميل محتمل: قيمة سالبة أو نصية مرفوضة، والفارغة مقبولة', () => {
    const base = { ...EMPTY_LEAD_FORM, name: 'أم سامر', phone: '0933555666' }
    expect(validateLead(base)).toEqual({})
    expect(validateLead({ ...base, expected_value: '-5' }).expected_value).toBeTruthy()
    expect(validateLead({ ...base, expected_value: 'كثير' }).expected_value).toBeTruthy()
    expect(validateLead({ ...base, expected_value: '45000000' })).toEqual({})
  })

  it('عميل محتمل: عملة صالحة فقط', () => {
    expect(validateLead({ ...EMPTY_LEAD_FORM, name: 'أم سامر', phone: '0933555666', currency: 'ليرة' }).currency).toBeTruthy()
  })

  it('متابعة: العنوان والموعد مطلوبان', () => {
    expect(validateFollowUp({ title: '', note: '', due_at: '' })).toEqual({
      title: expect.any(String), due_at: expect.any(String),
    })
    expect(validateFollowUp({ title: 'اتصال', note: '', due_at: '2026-11-16T09:00' })).toEqual({})
  })

  it('جهة اتصال: الاسم ووسيلة تواصل', () => {
    expect(validateContact(EMPTY_CONTACT_FORM).name).toBeTruthy()
    expect(validateContact({ ...EMPTY_CONTACT_FORM, name: 'خالد', phone: '0944333444' })).toEqual({})
  })
})

describe('رسائل الأخطاء', () => {
  it('تترجم أخطاء القاعدة المعروفة', () => {
    expect(crmErrorMessage('violates check constraint "leads_lost_needs_reason"')).toMatch(/سبب/)
    expect(crmErrorMessage('violates check constraint "customers_has_contact"')).toMatch(/هاتف/)
    expect(crmErrorMessage('NOT_AUTHORIZED')).toMatch(/صلاحية/)
    expect(crmErrorMessage('new row violates row-level security policy')).toMatch(/صلاحية/)
    expect(crmErrorMessage('LEAD_NOT_FOUND')).toMatch(/غير موجود/)
    expect(crmErrorMessage(null)).toBeTruthy()
  })
})

describe('الأنشطة', () => {
  it('الأنواع اليدوية لا تتضمن ما يكتبه النظام', () => {
    expect(MANUAL_ACTIVITY_TYPES).not.toContain('stage_change')
    expect(MANUAL_ACTIVITY_TYPES).not.toContain('converted')
    for (const t of MANUAL_ACTIVITY_TYPES) expect(ACTIVITY_TYPES[t]).toBeTruthy()
  })
})
