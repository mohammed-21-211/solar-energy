import { describe, expect, it } from 'vitest'
import {
  describeChange, formatAuditValue, auditTableLabel, columnLabel, summarizeChange, AUDIT_TABLE_LIST,
} from './audit'
import {
  emptyRateForm, latestRate, ratePayload, rateErrorMessage, rateOnDate, validateRate,
} from './exchangeRates'
import { staffErrorMessage, validateStaffEmail } from './staff'
import { mergeQuoteCosts, parseQuoteCosts, QUOTE_ITEM_PUBLIC_COLUMNS, QUOTE_PUBLIC_COLUMNS } from './quotes'
import type { Quote, QuoteItem } from '../types'

describe('أسعار الصرف', () => {
  const rates = [
    { effective_on: '2026-11-01', syp_per_usd: 14500 },
    { effective_on: '2026-11-20', syp_per_usd: 15200 },
    { effective_on: '2026-11-10', syp_per_usd: 14800 },
  ]

  it('السعر النافذ في تاريخ = آخر سعر بتاريخ ≤ التاريخ', () => {
    expect(rateOnDate(rates, '2026-11-15')).toBe(14800)
    expect(rateOnDate(rates, '2026-11-20')).toBe(15200)
    expect(rateOnDate(rates, '2026-12-31')).toBe(15200)
    expect(rateOnDate(rates, '2026-10-31')).toBeNull()
  })

  it('أحدث سعر، وبلا أسعار لا يُختلق شيء', () => {
    expect(latestRate(rates)).toBe(15200)
    expect(latestRate([])).toBeNull()
    expect(rateOnDate([], '2026-11-15')).toBeNull()
  })

  it('التحقق: تاريخ مطلوب وغير مستقبلي، سعر موجب ومعقول', () => {
    const today = '2026-11-29'
    const f = emptyRateForm(today)
    expect(validateRate({ ...f, syp_per_usd: '15000' }, today)).toEqual({})
    expect(validateRate(f, today).syp_per_usd).toBeTruthy()
    expect(validateRate({ ...f, syp_per_usd: '0' }, today).syp_per_usd).toBeTruthy()
    expect(validateRate({ ...f, syp_per_usd: '-3' }, today).syp_per_usd).toBeTruthy()
    expect(validateRate({ ...f, syp_per_usd: 'abc' }, today).syp_per_usd).toBeTruthy()
    expect(validateRate({ ...f, syp_per_usd: '9999999999' }, today).syp_per_usd).toBeTruthy()
    expect(validateRate({ ...f, syp_per_usd: '15000', effective_on: '2026-12-01' }, today).effective_on).toBeTruthy()
    expect(validateRate({ ...f, syp_per_usd: '15000', effective_on: '' }, today).effective_on).toBeTruthy()
    expect(validateRate({ ...f, syp_per_usd: '15000', note: 'x'.repeat(201) }, today).note).toBeTruthy()
  })

  it('الحمولة: أرقام عربية وفواصل، تقريب لمنزلتين، ملاحظة مقصوصة', () => {
    expect(ratePayload({ effective_on: '2026-11-29', syp_per_usd: '١٥٬٢٠٠٫٥٥٥', note: '  مصرف  ' }))
      .toEqual({ effective_on: '2026-11-29', syp_per_usd: 15200.56, note: 'مصرف' })
  })

  it('رسائل الأخطاء بالعربية', () => {
    expect(rateErrorMessage('duplicate key value violates unique constraint "exchange_rates_one_per_day"')).toContain('عدّله')
    expect(rateErrorMessage('new row violates row-level security policy')).toContain('مالك')
    expect(rateErrorMessage('')).toBeTruthy()
  })
})

describe('الموظفون', () => {
  it('تحقق البريد', () => {
    expect(validateStaffEmail('')).toBeTruthy()
    expect(validateStaffEmail('abc')).toBeTruthy()
    expect(validateStaffEmail('a@b')).toBeTruthy()
    expect(validateStaffEmail(' a@b.co ')).toBeNull()
  })
  it('رسائل الأخطاء', () => {
    expect(staffErrorMessage('NOT_AUTHORIZED')).toContain('مالك')
    expect(staffErrorMessage('USER_NOT_FOUND')).toContain('حساب')
    expect(staffErrorMessage('USER_IS_ADMIN')).toContain('مدير')
    expect(staffErrorMessage('INVALID_ROLE')).toContain('الدور')
  })
})

describe('سجل التدقيق', () => {
  it('كل جدول مُراقَب له تسمية عربية', () => {
    for (const t of AUDIT_TABLE_LIST) expect(auditTableLabel(t)).not.toBe(t)
    expect(auditTableLabel('unknown_table')).toBe('unknown_table')
    expect(columnLabel('name')).toBe('الاسم')
    expect(columnLabel('weird_col')).toBe('weird_col')
  })

  it('التعديل: أعمدة متغيّرة بقبل وبعد منسَّقين', () => {
    const lines = describeChange({
      action: 'update', changed_columns: ['name', 'amount'],
      old_data: { name: 'أ', amount: 100, currency: 'SYP' }, new_data: { name: 'ب', amount: 250, currency: 'SYP' },
    })
    expect(lines.map(l => [l.column, l.label])).toEqual([['name', 'الاسم'], ['amount', 'المبلغ']])
    expect(lines[0].before).toBe('أ')
    expect(lines[0].after).toBe('ب')
    expect(lines[1].before).not.toBe(lines[1].after)
  })

  it('الإضافة: الحقول الأساسية فقط بلا معرّفات وأطوار فارغة', () => {
    const lines = describeChange({
      action: 'insert', changed_columns: [], old_data: null,
      new_data: { id: 'x', organization_id: 'o', name: 'عميل', phone: '', notes: null, created_at: 't' },
    })
    expect(lines.map(l => l.column)).toEqual(['name'])
    expect(lines[0].before).toBe('—')
  })

  it('الحذف: القيم السابقة في عمود «قبل»', () => {
    const lines = describeChange({ action: 'delete', changed_columns: [], old_data: { description: 'وقود' }, new_data: null })
    expect(lines[0]).toMatchObject({ before: 'وقود', after: '—' })
  })

  it('قيم فارغة وبوليانية وكائنية', () => {
    expect(formatAuditValue('x', null)).toBe('—')
    expect(formatAuditValue('x', '')).toBe('—')
    expect(formatAuditValue('x', true)).toBe('نعم')
    expect(formatAuditValue('x', false)).toBe('لا')
    expect(formatAuditValue('x', { a: 1 })).toBe('{"a":1}')
  })

  it('الملخص: أسماء الأعمدة المتغيّرة مع عدّاد الفائض، أو عنوان السجل', () => {
    expect(summarizeChange({ action: 'update', table_name: 'orders', changed_columns: ['name', 'phone'], old_data: null, new_data: null })).toBe('الاسم، الهاتف')
    expect(summarizeChange({ action: 'update', table_name: 'orders', changed_columns: ['a', 'b', 'c', 'd', 'e'], old_data: null, new_data: null })).toContain('+2')
    expect(summarizeChange({ action: 'insert', table_name: 'expenses', changed_columns: [], old_data: null, new_data: { description: 'وقود' } })).toBe('وقود')
  })
})

describe('خصوصية التكلفة في العروض', () => {
  it('أعمدة القراءة العامة لا تتضمن أي عمود تكلفة', () => {
    for (const c of ['cost_total', 'uncosted_items', 'unit_cost', 'cost_currency']) {
      expect(QUOTE_PUBLIC_COLUMNS.split(',')).not.toContain(c)
      expect(QUOTE_ITEM_PUBLIC_COLUMNS.split(',')).not.toContain(c)
    }
    expect(QUOTE_PUBLIC_COLUMNS).toContain('total')
    expect(QUOTE_ITEM_PUBLIC_COLUMNS).toContain('unit_price')
  })

  const quote = { id: 'q', total: 10 } as unknown as Quote
  const items = [{ id: 'i1' }, { id: 'i2' }] as unknown as QuoteItem[]

  it('الدمج يملأ التكلفة من الدالة', () => {
    const costs = parseQuoteCosts({ cost_total: '1300000', uncosted_items: 1, items: [{ id: 'i1', unit_cost: '650000', cost_currency: 'SYP' }, { id: 'i2', unit_cost: null, cost_currency: 'USD' }] })
    const m = mergeQuoteCosts(quote, items, costs)
    expect(m.quote?.cost_total).toBe(1300000)
    expect(m.quote?.uncosted_items).toBe(1)
    expect(m.items[0]).toMatchObject({ unit_cost: 650000, cost_currency: 'SYP' })
    expect(m.items[1]).toMatchObject({ unit_cost: null, cost_currency: 'USD' })
  })

  it('بلا تكلفة (غير مخوَّل) لا تُختلق أرقام', () => {
    const m = mergeQuoteCosts(quote, items, null)
    expect(m.quote?.cost_total).toBeNull()
    expect(m.quote?.uncosted_items).toBe(0)
    expect(m.items.every(i => i.unit_cost === null)).toBe(true)
  })

  it('parseQuoteCosts يرفض الأشكال الغريبة ويتجاوز البنود بلا معرّف', () => {
    expect(parseQuoteCosts(null)).toBeNull()
    expect(parseQuoteCosts('x')).toBeNull()
    expect(parseQuoteCosts({ items: [{ unit_cost: 1 }, { id: 'a', unit_cost: 'abc' }] })).toEqual({ cost_total: null, uncosted_items: 0, items: [{ id: 'a', unit_cost: null, cost_currency: 'SYP' }] })
  })

  it('الدمج لعرض غير موجود', () => {
    expect(mergeQuoteCosts(null, [], null)).toEqual({ quote: null, items: [] })
  })
})
