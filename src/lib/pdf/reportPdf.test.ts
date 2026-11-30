// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { DEFAULT_COMPANY } from '../../config/company'
import type { ReportDoc } from '../reports/reportDocs'
import { cellText, generateReportPdf } from './reportPdf'
import type { PdfFonts } from './quotePdf'

const dir = join(process.cwd(), 'node_modules/@fontsource/tajawal/files')
const read = (f: string) => new Uint8Array(readFileSync(join(dir, f)))
const fonts: PdfFonts = {
  regular: { arabic: read('tajawal-arabic-400-normal.woff'), latin: read('tajawal-latin-400-normal.woff') },
  bold: { arabic: read('tajawal-arabic-700-normal.woff'), latin: read('tajawal-latin-700-normal.woff') },
}
const company = { ...DEFAULT_COMPANY, name: 'شمس الشام للطاقة' }

const doc = (rows: number): ReportDoc => ({
  title: 'تقرير المبيعات',
  period: '2026-11-01 — 2026-11-29',
  kpis: [
    { label: 'الإيراد (معادل ليرة)', value: '١٬٢٠٠٬٠٠٠ ل.س', hint: 'طلبات غير ملغاة' },
    { label: 'عدد الطلبات', value: '٤٢' },
    { label: 'متوسط قيمة الطلب', value: '٢٨٬٥٧١ ل.س' },
    { label: 'الإلغاءات', value: '٣', hint: '٧٪ من طلبات الفترة' },
  ],
  tables: [
    {
      title: 'أكثر المنتجات مبيعاً',
      headers: ['المنتج', 'الكمية', 'الإيراد (معادل ليرة)'],
      rows: Array.from({ length: rows }, (_, i) => [`لوح شمسي 550W موديل ${i + 1}`, i + 1.5, 1_000_000 * (i + 1)]),
      numeric: { 1: 2, 2: 0 },
    },
    { title: 'جدول فارغ', headers: ['أ', 'ب'], rows: [] },
  ],
  notes: ['الإيراد بمعادل الليرة السورية بسعر الصرف المثبَّت في كل طلب.'],
})

describe('cellText', () => {
  it('الأرقام الخام تُنسَّق بخانات العمود ولا تظهر فواصل عربية غير موجودة في الخط', () => {
    const t = doc(1).tables[0]
    expect(cellText(t, 2, 1_000_000)).toBe('1,000,000')
    expect(cellText(t, 1, 1.5)).toMatch(/^1\.5$/)
    expect(cellText(t, 0, 'نص')).toBe('نص')
    expect(cellText(t, 0, null)).toBe('—')
    expect(cellText(t, 2, -400000)).toBe('− 400,000') // السالب صريح لا علامة - مجرّدة
  })
})

describe('generateReportPdf', () => {
  it('ينتج PDF صالحاً صفحة واحدة بالعنوان والمؤلف', async () => {
    const bytes = await generateReportPdf({ doc: doc(3), company }, { fonts, logo: null, now: new Date(2026, 10, 29) })
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
    const parsed = await PDFDocument.load(bytes)
    expect(parsed.getPageCount()).toBe(1)
    expect(parsed.getTitle()).toBe('تقرير المبيعات 2026-11-01 — 2026-11-29')
    expect(parsed.getAuthor()).toBe('شمس الشام للطاقة')
  })

  it('جدول طويل يمتد على عدة صفحات دون خطأ', async () => {
    const bytes = await generateReportPdf({ doc: doc(80), company }, { fonts, logo: null, now: new Date(2026, 10, 29) })
    const parsed = await PDFDocument.load(bytes)
    expect(parsed.getPageCount()).toBeGreaterThan(1)
  })

  it('تقرير بلا أي بيانات ما زال ملفاً صالحاً', async () => {
    const empty: ReportDoc = { title: 'تقرير', period: 'x', kpis: [], tables: [{ title: 'ج', headers: ['أ', 'ب'], rows: [] }], notes: [] }
    const bytes = await generateReportPdf({ doc: empty, company }, { fonts, logo: null })
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1)
  })
})
