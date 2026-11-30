// @vitest-environment node
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib'
import { DEFAULT_COMPANY } from '../../config/company'
import type { Quote, QuoteItem } from '../../types'
import { buildQuoteContent, pdfText, quotePdfFileName } from './quoteContent'
import fontkit from '@pdf-lib/fontkit'
import { face, generateQuotePdf, isolateNumbers, Painter, type PdfFonts } from './quotePdf'

const dir = join(process.cwd(), 'node_modules/@fontsource/tajawal/files')
const read = (f: string) => new Uint8Array(readFileSync(join(dir, f)))
const fonts: PdfFonts = {
  regular: { arabic: read('tajawal-arabic-400-normal.woff'), latin: read('tajawal-latin-400-normal.woff') },
  bold: { arabic: read('tajawal-arabic-700-normal.woff'), latin: read('tajawal-latin-700-normal.woff') },
}

// قيم تكلفة مميّزة نبحث عنها في المخرجات: يجب ألا تظهر أبداً
const SECRET_COST = 123456.78

const quote = (over: Partial<Quote> = {}): Quote => ({
  id: 'q1', organization_id: 'o', quote_number: 'Q-2026-0007', title: 'منظومة 5kW لمنزل في دمشق', status: 'sent',
  customer_id: null, lead_id: null, recipient_name: 'مصنع الأمل للصناعات', recipient_phone: '0911000111',
  recipient_email: 'info@amal.example', recipient_address: 'دمشق — المزة، شارع الجلاء',
  currency: 'SYP', exchange_rate: 14000, issue_date: '2026-11-29', valid_until: '2026-12-14',
  issued_at: '2026-11-29T10:00:00Z', responded_at: null, discount_type: 'percent', discount_value: 10, tax_rate: 5,
  subtotal: 2500000, discount_amount: 250000, tax_amount: 112500, total: 2362500, cost_total: SECRET_COST, uncosted_items: 1,
  notes: 'شكراً لثقتكم.', terms: 'الدفع 50% مقدماً والباقي عند التسليم.\nالضمان حسب الشركة المصنّعة.',
  source_quote_id: null, created_by: null, created_at: '2026-11-29T10:00:00Z', updated_at: '2026-11-29T10:00:00Z', ...over,
})

const item = (over: Partial<QuoteItem> = {}): QuoteItem => ({
  id: 'i1', organization_id: 'o', quote_id: 'q1', position: 1, product_id: null, name: 'لوح شمسي 550W',
  description: 'JKM550 — ضمان 120 شهراً', unit: 'قطعة', quantity: 2, unit_price: 1000000, unit_cost: SECRET_COST,
  cost_currency: 'USD', line_total: 2000000, ...over,
})

const company = { ...DEFAULT_COMPANY, name: 'شمس الشام للطاقة', phone: '0112223344', email: 'sales@example.com', city: 'دمشق' }

describe('محتوى الملف (لا تكلفة ولا ربح)', () => {
  it('لا يحوي أي أثر للتكلفة أو الربح أو الهامش في أي مكان', () => {
    const content = buildQuoteContent({ quote: quote(), items: [item(), item({ id: 'i2', position: 2, unit_cost: null })], company })
    const dump = JSON.stringify(content)
    expect(dump).not.toMatch(/123456|١٢٣٬?٤٥٦|١٢٣,٤٥٦/)
    expect(dump).not.toMatch(/ربح|تكلفة|هامش|cost|profit|margin/i)
  })

  it('المجاميع من القيم المحفوظة في الخادم، بصيغة الواجهة نفسها', () => {
    const c = buildQuoteContent({ quote: quote(), items: [item()], company })
    expect(c.totals.map(t => t.label)).toEqual(['مجموع البنود', 'الخصم (10%)', 'الضريبة (5%)', 'الإجمالي'])
    expect(c.totals[3]).toMatchObject({ value: '2,362,500 ل.س', emphasis: true })
    expect(c.totals[1].value).toBe('− 250,000 ل.س')
  })

  it('يخفي سطر الخصم والضريبة حين يكونان صفراً', () => {
    const c = buildQuoteContent({ quote: quote({ discount_type: 'none', discount_value: 0, discount_amount: 0, tax_rate: 0, tax_amount: 0, total: 2500000 }), items: [item()], company })
    expect(c.totals.map(t => t.label)).toEqual(['مجموع البنود', 'الإجمالي'])
  })

  it('عرض بالدولار: منزلتان عشريتان والمعادل بالليرة بسعر الصرف المثبَّت', () => {
    const c = buildQuoteContent({
      quote: quote({ currency: 'USD', exchange_rate: 14000, subtotal: 300, discount_type: 'none', discount_amount: 0, tax_amount: 0, tax_rate: 0, total: 300 }),
      items: [item({ unit_price: 100, quantity: 3, line_total: 300 })], company,
    })
    expect(c.totals[c.totals.length - 1].value).toBe('300.00 $')
    expect(c.table.rows[0].unitPrice).toBe('100.00')
    expect(c.totalsNote).toContain('4,200,000 ل.س')
    expect(c.totalsNote).toContain('14,000')
  })

  it('بلا سعر صرف لا معادل ولا سطر ملاحظة', () => {
    const c = buildQuoteContent({ quote: quote({ exchange_rate: null }), items: [item()], company })
    expect(c.totalsNote).toBe('')
  })

  it('البنود بالترتيب، والمسودة تُعلَّم، والحقول الفارغة لا تظهر', () => {
    const c = buildQuoteContent({
      quote: quote({ status: 'draft', recipient_email: '', recipient_address: '', valid_until: null }),
      items: [item({ id: 'b', position: 2, name: 'ثاني' }), item({ id: 'a', position: 1, name: 'أول' })], company,
    })
    expect(c.table.rows.map(r => r.name)).toEqual(['أول', 'ثاني'])
    expect(c.isDraft).toBe(true)
    expect(c.recipient.lines.map(l => l.label)).toEqual(['الاسم', 'الهاتف'])
    expect(c.details.lines.map(l => l.label)).not.toContain('صالح حتى')
  })

  it('pdfText يحوّل فواصل الأرقام العربية ويزيل علامات الاتجاه', () => {
    expect(pdfText('١٬٢٣٤٫٥')).toBe('١,٢٣٤.٥')
    expect(pdfText('‏١٢‎ ل.س')).toBe('١٢ ل.س')
  })

  it('اسم الملف: الرقم واسم المستلم بلا محارف ممنوعة', () => {
    expect(quotePdfFileName({ quote_number: 'Q-2026-0007', recipient_name: 'مصنع الأمل' })).toBe('Q-2026-0007-مصنع-الأمل.pdf')
    expect(quotePdfFileName({ quote_number: 'Q-1', recipient_name: 'a/b:c*d' })).toBe('Q-1-abcd.pdf')
    expect(quotePdfFileName({ quote_number: 'Q-1', recipient_name: '   ' })).toBe('Q-1.pdf')
  })
})

describe('ملف PDF', () => {
  const OUT = process.env.QUOTE_PDF_OUT

  it('يُنتج ملف PDF صالحاً بصفحة A4 وبيانات وصفية', async () => {
    const bytes = await generateQuotePdf({ quote: quote(), items: [item(), item({ id: 'i2', position: 2, name: 'عاكس هجين 5kW', unit_cost: null })], company }, { fonts, logo: null, now: new Date('2026-11-29T10:00:00Z') })
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
    expect(bytes.length).toBeGreaterThan(5_000)

    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBe(1)
    const { width, height } = doc.getPage(0).getSize()
    expect(Math.round(width)).toBe(595)
    expect(Math.round(height)).toBe(842)
    expect(doc.getTitle()).toBe('عرض سعر Q-2026-0007')
    expect(doc.getAuthor()).toBe('شمس الشام للطاقة')
    if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(join(OUT, 'single.pdf'), bytes) }
  })

  it('الخطوط مضمَّنة (يُعرض الملف بلا اعتماد على خطوط الجهاز)', async () => {
    const bytes = await generateQuotePdf({ quote: quote(), items: [item()], company }, { fonts, logo: null })
    const doc = await PDFDocument.load(bytes)
    let embedded = 0
    for (const [, obj] of doc.context.enumerateIndirectObjects()) {
      if (obj instanceof PDFDict && obj.has(PDFName.of('FontFile2'))) embedded++
    }
    // عربي + لاتيني، عادي + ثقيل
    expect(embedded).toBeGreaterThanOrEqual(3)
  })

  it('عدد كبير من البنود وشروط طويلة تمتد على عدة صفحات بلا فقدان', async () => {
    const items = Array.from({ length: 45 }, (_, i) => item({
      id: `i${i}`, position: i + 1, name: `بند رقم ${i + 1} — لوحة شمسية أحادية البلورة عالية الكفاءة`,
      description: 'وصف إضافي طويل نسبياً لاختبار الالتفاف داخل الخلية وعدم تداخل الأسطر', line_total: 2000000,
    }))
    const terms = Array.from({ length: 40 }, (_, i) => `${i + 1}. شرط رقم ${i + 1}: يلتزم الطرفان بما ورد في هذا العرض وفق الأعراف التجارية المتبعة.`).join('\n')
    const bytes = await generateQuotePdf({ quote: quote({ status: 'draft', terms }), items, company }, { fonts, logo: null })
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(3)
    if (OUT) writeFileSync(join(OUT, 'multi.pdf'), bytes)
  })

  it('نص عربي مختلط بلاتيني وأرقام وأسماء طويلة بلا فواصل لا يُسقط التوليد', async () => {
    const bytes = await generateQuotePdf({
      quote: quote({ recipient_name: 'شركة ABC للطاقة (Solar) — فرع 12', title: 'x'.repeat(200) }),
      items: [item({ name: 'JKM550M-72HL4-V Bifacial 550W ' + 'ط'.repeat(120), description: '' })], company,
    }, { fonts, logo: null })
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1)
  })

  it('شعار PNG صالح يُدرج، وشعار غير مدعوم يُتجاهل بلا خطأ', async () => {
    // PNG 1×1 شفاف
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), c => c.charCodeAt(0))
    const withLogo = await generateQuotePdf({ quote: quote(), items: [item()], company }, { fonts, logo: { bytes: png } })
    const bad = await generateQuotePdf({ quote: quote(), items: [item()], company }, { fonts, logo: { bytes: new Uint8Array([1, 2, 3, 4]) } })
    expect(new TextDecoder().decode(withLogo.slice(0, 5))).toBe('%PDF-')
    expect(new TextDecoder().decode(bad.slice(0, 5))).toBe('%PDF-')
    expect(withLogo.length).toBeGreaterThan(bad.length)
  })
})

describe('اتجاه الأرقام في ملف PDF', () => {
  // يبني Painter حقيقياً بالخطوط المضمَّنة ثم يقرأ ترتيب القطع المرسومة من اليسار لليمين
  const makePainter = async () => {
    const doc = await PDFDocument.create()
    doc.registerFontkit(fontkit)
    const embed = (b: Uint8Array) => doc.embedFont(b, { subset: true })
    const [ra, rl, ba, bl] = await Promise.all([embed(fonts.regular.arabic), embed(fonts.regular.latin), embed(fonts.bold.arabic), embed(fonts.bold.latin)])
    return new Painter({ arabic: face(ra), latin: face(rl) }, { arabic: face(ba), latin: face(bl) })
  }
  const visual = (p: Painter, text: string, ltr = false) => p.layout(text, 10, false, ltr).pieces.map(x => x.text).join('')

  it('رقم الهاتف بمجموعات يُرسم بترتيبه الصحيح لا معكوساً (حقل ltr)', async () => {
    const p = await makePainter()
    expect(visual(p, '+963 945 285 465', true)).toBe('+963 945 285 465')
    expect(visual(p, 'info@amal.example', true)).toBe('info@amal.example')
  })

  it('الهاتف داخل جملة عربية (ترويسة/تذييل) يبقى بترتيبه الصحيح', async () => {
    const p = await makePainter()
    const line = visual(p, 'هاتف: +963 945 285 465')
    expect(line).toContain('+963 945 285 465')
    expect(line).not.toContain('465 285 945')
  })

  it('رقم المستند بحرفه وأرقامه يبقى كما هو (Q-2026-0007 لا يصير 2026-0007-Q)', async () => {
    const p = await makePainter()
    for (const n of ['Q-2026-0007', 'S-2026-0028', 'T-2026-0004', 'EXP-2611-047']) expect(visual(p, n)).toBe(n)
    expect(visual(p, 'عرض سعر Q-2026-0007')).toContain('Q-2026-0007')
  })

  it('isolateNumbers يعزل الهواتف والتواريخ ولا يمس المبالغ والأرقام المفردة', () => {
    expect(isolateNumbers('+963 945 285 465')).toBe('\u2066+963 945 285 465\u2069')
    expect(isolateNumbers('2026-11-30')).toBe('\u20662026-11-30\u2069')
    expect(isolateNumbers('Q-2026-0007')).toBe('\u2066Q-2026-0007\u2069')
    expect(isolateNumbers('1,234,567.89')).toBe('1,234,567.89')
    expect(isolateNumbers('30 تشرين الثاني 2026')).toBe('30 تشرين الثاني 2026')
    expect(isolateNumbers('18 قطعة')).toBe('18 قطعة')
  })
})
