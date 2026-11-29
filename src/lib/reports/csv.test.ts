import { describe, expect, it } from 'vitest'
import { csvCell, reportFileName, toCsv } from './csv'

describe('csvCell', () => {
  it('يحيط بعلامات اقتباس عند الفاصلة أو الاقتباس أو سطر جديد ويضاعف الاقتباس', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('قال "نعم"')).toBe('"قال ""نعم"""')
    expect(csvCell('سطر1\nسطر2')).toBe('"سطر1\nسطر2"')
    expect(csvCell('عادي')).toBe('عادي')
  })

  it('يمنع حقن الصيغ في النص لكن لا يمسّ الأرقام السالبة الحقيقية', () => {
    expect(csvCell('=SUM(A1:A9)')).toBe("'=SUM(A1:A9)")
    expect(csvCell('+963911000000')).toBe("'+963911000000")
    expect(csvCell('-cmd')).toBe("'-cmd")
    expect(csvCell('@home')).toBe("'@home")
    expect(csvCell('\t=1')).toBe("'\t=1")
    expect(csvCell(-1500.5)).toBe('-1500.5')
  })

  it('القيم الفارغة وغير المنتهية خلية فارغة', () => {
    expect(csvCell(null)).toBe('')
    expect(csvCell(undefined)).toBe('')
    expect(csvCell(NaN)).toBe('')
    expect(csvCell(Infinity)).toBe('')
  })
})

describe('toCsv', () => {
  it('BOM + CRLF + أقسام يفصلها سطر فارغ', () => {
    const out = toCsv([
      { title: 'أ', headers: ['س', 'ص'], rows: [['x', 1], ['y', 2]] },
      { headers: ['ع'], rows: [['z']] },
    ])
    expect(out.charCodeAt(0)).toBe(0xfeff)
    expect(out.slice(1)).toBe('أ\r\nس,ص\r\nx,1\r\ny,2\r\n\r\nع\r\nz\r\n')
  })
})

describe('reportFileName', () => {
  it('اسم آمن يحفظ الحروف العربية ويستبدل الرموز بشرطة', () => {
    expect(reportFileName('تقرير المبيعات', 'csv', '2026-11-01', '2026-11-29')).toBe('تقرير-المبيعات_2026-11-01_2026-11-29.csv')
    expect(reportFileName('a/b:c*', 'pdf', '2026-01-01', '2026-01-31')).toBe('a-b-c_2026-01-01_2026-01-31.pdf')
  })
})
