// ======================================================
// مُصيِّر ملف PDF لعرض السعر — عربي RTL حقيقي (نص قابل للتحديد والنسخ)
//
// • pdf-lib + fontkit: تضمين خط Tajawal (مجموعتا الحروف العربية واللاتينية، ثقيل وعادي)
//   وتشكيل الحروف العربية (اتصال الحروف) يتولاه fontkit.
// • bidi-js: خوارزمية الاتجاه الثنائي (Unicode UAX#9) لسطر مختلط (عربي + أرقام + لاتيني).
// • تُحمَّل هذه الوحدة عند الطلب فقط (import ديناميكي) فلا تزيد حجم التطبيق الأساسي.
//
// ما يُكتب في الملف يأتي حصراً من buildQuoteContent (quoteContent.ts) الذي لا يحوي
// التكلفة ولا الربح.
// ======================================================

import { PDFDocument, degrees, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import bidiFactory from 'bidi-js'
import arabicRegularUrl from '@fontsource/tajawal/files/tajawal-arabic-400-normal.woff?url'
import arabicBoldUrl from '@fontsource/tajawal/files/tajawal-arabic-700-normal.woff?url'
import latinRegularUrl from '@fontsource/tajawal/files/tajawal-latin-400-normal.woff?url'
import latinBoldUrl from '@fontsource/tajawal/files/tajawal-latin-700-normal.woff?url'
import type { CompanySettings } from '../../config/company'
import { parseHex } from '../colors'
import type { Quote, QuoteItem } from '../../types'
import { buildQuoteContent, pdfText } from './quoteContent'

export { quotePdfFileName } from './quoteContent'

// ------------------------------------------------------
// الواجهة العامة
// ------------------------------------------------------
export interface PdfFontBytes { arabic: Uint8Array; latin: Uint8Array }
export interface PdfFonts { regular: PdfFontBytes; bold: PdfFontBytes }

export interface QuotePdfInput {
  quote: Quote
  items: QuoteItem[]
  company: CompanySettings
}

export interface QuotePdfOptions {
  /** خطوط جاهزة (الاختبارات). الافتراضي: تُجلب من حزمة التطبيق */
  fonts?: PdfFonts
  /** شعار جاهز؛ null = بلا شعار؛ غير محدد = يُجلب من logoUrl إن وُجد */
  logo?: { bytes: Uint8Array } | null
  /** تاريخ إنشاء الملف (الاختبارات) */
  now?: Date
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`تعذّر تحميل الخط (${res.status})`)
  return new Uint8Array(await res.arrayBuffer())
}

export async function loadDefaultFonts(): Promise<PdfFonts> {
  const [regularArabic, regularLatin, boldArabic, boldLatin] = await Promise.all([
    fetchBytes(arabicRegularUrl), fetchBytes(latinRegularUrl), fetchBytes(arabicBoldUrl), fetchBytes(latinBoldUrl),
  ])
  return { regular: { arabic: regularArabic, latin: regularLatin }, bold: { arabic: boldArabic, latin: boldLatin } }
}

/** الشعار من رابط الشركة؛ أي فشل (CORS، صيغة غير مدعومة) يعني ترويسة نصية بلا شعار */
export async function loadLogo(url: string): Promise<{ bytes: Uint8Array } | null> {
  if (!url) return null
  try {
    return { bytes: await fetchBytes(url) }
  } catch {
    return null
  }
}

// ------------------------------------------------------
// مقاييس الصفحة
// ------------------------------------------------------
export const PAGE_W = 595.28 // A4
export const PAGE_H = 841.89
export const MARGIN = 40
export const CONTENT_W = PAGE_W - MARGIN * 2
export const RIGHT = PAGE_W - MARGIN
export const FOOTER_H = 44
const LINE = 1.55

export const INK = rgb(0.1, 0.12, 0.11)
export const MUTED = rgb(0.38, 0.41, 0.4)
export const HAIRLINE = rgb(0.85, 0.87, 0.86)
export const PANEL = rgb(0.965, 0.972, 0.968)
export const WHITE = rgb(1, 1, 1)

export function brandColor(hex: string, fallback: [number, number, number]): RGB {
  const c = parseHex(hex)
  return c ? rgb(c.r / 255, c.g / 255, c.b / 255) : rgb(...fallback)
}

// ------------------------------------------------------
// محرك النص: bidi + اختيار الخط + القياس + الالتفاف
// ------------------------------------------------------
const bidi = bidiFactory()

interface Face { font: PDFFont; chars: Set<number> }
interface Faces { arabic: Face; latin: Face }
interface Piece { text: string; font: PDFFont; width: number }

export const face = (font: PDFFont): Face => ({ font, chars: new Set(font.getCharacterSet()) })

/** إزالة ما لا يُرسم: محارف خارج BMP ومحارف التحكم */
function clean(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u{10000}-\u{10FFFF}]/gu, '').replace(/[\u0000-\u0009\u000b-\u001f]/g, '')
}

/**
 * يعزل الأرقام المركّبة (هاتف «+963 945 285 465»، تاريخ ISO، رقم مستند «Q-2026-0007») كمقاطع LTR داخل النص العربي (LRI…PDI).
 * بدون ذلك تأخذ المسافات بين مجموعات الرقم اتجاه الفقرة RTL فتنعكس المجموعات.
 * علامات العزل ليست في أي من الخطين فتُتخطّى عند الرسم (Painter.layout) ولا تظهر في الملف.
 */
export function isolateNumbers(text: string): string {
  // البادئة اللاتينية (Q- و S- و EXP-) تدخل في المقطع نفسه، وإلا انفصلت عن رقمها وانعكس ترتيبهما (2026-0007-Q)
  return text.replace(/(?:[A-Za-z]+-)?\+?\d[\d ()-]{4,}\d/g, m => `\u2066${m}\u2069`)
}

export class Painter {
  constructor(private regular: Faces, private bold: Faces) {}

  private pick(faces: Faces, cp: number, rtl: boolean): PDFFont | null {
    const ar = faces.arabic.chars.has(cp)
    const la = faces.latin.chars.has(cp)
    if (rtl) return ar ? faces.arabic.font : la ? faces.latin.font : null
    return la ? faces.latin.font : ar ? faces.arabic.font : null
  }

  /** قطع السطر بصرياً (من اليسار إلى اليمين) مع خطها وعرضها */
  layout(raw: string, size: number, isBold = false, ltr = false): { pieces: Piece[]; width: number } {
    const text = isolateNumbers(clean(raw))
    if (!text) return { pieces: [], width: 0 }
    const faces = isBold ? this.bold : this.regular
    // ltr: للأرقام والبريد ورقم العرض. بالاتجاه الأساسي RTL تنعكس مجموعات رقم الهاتف
    // («+963 945 285 465» ⇒ «465 285 945 963+») لأن المسافات بين الأرقام تأخذ اتجاه الفقرة.
    const { levels } = bidi.getEmbeddingLevels(text, ltr ? 'ltr' : 'rtl')

    // 1) مقاطع بمستوى اتجاه واحد (بالترتيب المنطقي)
    const runs: { level: number; text: string }[] = []
    for (let i = 0; i < text.length; i++) {
      const lvl = levels[i]
      const last = runs[runs.length - 1]
      if (last && last.level === lvl) last.text += text[i]
      else runs.push({ level: lvl, text: text[i] })
    }

    // 2) إعادة ترتيب المقاطع بصرياً (قاعدة L2): من أعلى مستوى نزولاً إلى أدنى مستوى فردي
    const order = runs.map((_, i) => i)
    const maxLevel = Math.max(...runs.map(r => r.level))
    const minOdd = Math.min(...runs.map(r => r.level).filter(l => l % 2 === 1), Infinity)
    for (let lvl = maxLevel; lvl >= minOdd && Number.isFinite(minOdd); lvl--) {
      let i = 0
      while (i < order.length) {
        if (runs[order[i]].level >= lvl) {
          let j = i
          while (j + 1 < order.length && runs[order[j + 1]].level >= lvl) j++
          const slice = order.slice(i, j + 1).reverse()
          order.splice(i, slice.length, ...slice)
          i = j + 1
        } else i++
      }
    }

    // 3) كل مقطع ⇒ قطع بحسب الخط
    const pieces: Piece[] = []
    for (const idx of order) {
      const run = runs[idx]
      const rtl = run.level % 2 === 1
      const segs: { font: PDFFont; text: string }[] = []
      for (const ch of run.text) {
        const mirrored = rtl ? bidi.getMirroredCharacter(ch) ?? ch : ch
        const font = this.pick(faces, mirrored.codePointAt(0)!, rtl)
        if (!font) continue // محرف غير موجود في الخطين: يُتخطى بدل مربع فارغ
        const last = segs[segs.length - 1]
        if (last && last.font === font) last.text += mirrored
        else segs.push({ font, text: mirrored })
      }
      // داخل مقطع RTL: أول قطعة منطقياً هي أقصى اليمين
      const ordered = rtl ? segs.reverse() : segs
      for (const s of ordered) {
        // fontkit يعيد حروف الخط العربي بترتيب بصري RTL حتى للأرقام الهندية (٢٠٢٦ ⇒ ٦٢٠٢)، والخط اللاتيني LTR.
        // لذا نعكس النص مسبقاً في الحالتين المتعاكستين: قطعة لاتينية داخل مقطع RTL،
        // وقطعة بالخط العربي داخل مقطع LTR (الأرقام)، فيخرج الرسم بالاتجاه الصحيح.
        const isArabicFace = s.font === faces.arabic.font
        const drawn = rtl !== isArabicFace ? [...s.text].reverse().join('') : s.text
        pieces.push({ text: drawn, font: s.font, width: s.font.widthOfTextAtSize(drawn, size) })
      }
    }
    return { pieces, width: pieces.reduce((a, p) => a + p.width, 0) }
  }

  width(text: string, size: number, isBold = false, ltr = false): number {
    return this.layout(text, size, isBold, ltr).width
  }

  /**
   * يرسم سطراً؛ x نقطة التثبيت بحسب المحاذاة (right = حافة النص اليمنى).
   * مع rotate (درجات) تكون (x, y) مركز النص، ويُرسم مائلاً حول ذلك المركز.
   */
  draw(page: PDFPage, text: string, o: { x: number; y: number; size: number; bold?: boolean; color?: RGB; align?: 'right' | 'left' | 'center'; rotate?: number; ltr?: boolean }) {
    const { pieces, width } = this.layout(text, o.size, o.bold, o.ltr)
    if (pieces.length === 0) return

    if (o.rotate) {
      const rad = (o.rotate * Math.PI) / 180
      const cos = Math.cos(rad)
      const sin = Math.sin(rad)
      // نقطة البداية = المركز − نصف العرض على اتجاه الميل (مع رفع بسيط لمنتصف ارتفاع الخط)
      let px = o.x - (width / 2) * cos + (o.size * 0.3) * sin
      let py = o.y - (width / 2) * sin - (o.size * 0.3) * cos
      for (const p of pieces) {
        page.drawText(p.text, { x: px, y: py, size: o.size, font: p.font, color: o.color ?? INK, rotate: degrees(o.rotate) })
        px += p.width * cos
        py += p.width * sin
      }
      return
    }

    const align = o.align ?? 'right'
    let x = align === 'right' ? o.x - width : align === 'center' ? o.x - width / 2 : o.x
    for (const p of pieces) {
      page.drawText(p.text, { x, y: o.y, size: o.size, font: p.font, color: o.color ?? INK })
      x += p.width
    }
  }

  /** التفاف منطقي بحسب العرض، يحترم الأسطر الجديدة والكلمات الطويلة */
  wrap(text: string, size: number, maxWidth: number, isBold = false, ltr = false): string[] {
    const lines: string[] = []
    for (const paragraph of text.split('\n')) {
      if (paragraph.trim() === '') { lines.push(''); continue }
      let line = ''
      for (const word of paragraph.split(/ +/)) {
        const candidate = line ? `${line} ${word}` : word
        if (this.width(candidate, size, isBold, ltr) <= maxWidth) { line = candidate; continue }
        if (line) { lines.push(line); line = '' }
        if (this.width(word, size, isBold, ltr) <= maxWidth) { line = word; continue }
        // كلمة أطول من السطر: تقطيع بالمحارف
        let chunk = ''
        for (const ch of word) {
          if (this.width(chunk + ch, size, isBold, ltr) > maxWidth && chunk) { lines.push(chunk); chunk = '' }
          chunk += ch
        }
        line = chunk
      }
      lines.push(line)
    }
    return lines
  }
}

// ------------------------------------------------------
// التوليد
// ------------------------------------------------------
export async function generateQuotePdf(input: QuotePdfInput, options: QuotePdfOptions = {}): Promise<Uint8Array> {
  const content = buildQuoteContent(input)
  const fonts = options.fonts ?? await loadDefaultFonts()
  const logoSource = options.logo !== undefined ? options.logo : await loadLogo(input.company.logoUrl)

  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const embed = (bytes: Uint8Array) => doc.embedFont(bytes, { subset: true })
  const [ra, rl, ba, bl] = await Promise.all([
    embed(fonts.regular.arabic), embed(fonts.regular.latin), embed(fonts.bold.arabic), embed(fonts.bold.latin),
  ])
  const painter = new Painter(
    { arabic: face(ra), latin: face(rl) },
    { arabic: face(ba), latin: face(bl) },
  )

  const primary = brandColor(input.company.primaryColor, [0.118, 0.357, 0.271])
  const accent = brandColor(input.company.accentColor, [0.949, 0.71, 0.227])

  const now = options.now ?? new Date()
  doc.setTitle(`${content.title} ${content.quoteNumber}`)
  doc.setAuthor(content.company.name)
  doc.setSubject(content.subject || `${content.title} لـ ${input.quote.recipient_name}`)
  doc.setProducer('Shams Pro')
  doc.setCreator('Shams Pro')
  doc.setCreationDate(now)
  doc.setModificationDate(now)

  // الشعار (PNG أو JPEG فقط؛ غيرهما يُتجاهل)
  let logo: { image: Awaited<ReturnType<PDFDocument['embedPng']>>; w: number; h: number } | null = null
  if (logoSource) {
    try {
      const b = logoSource.bytes
      const isPng = b[0] === 0x89 && b[1] === 0x50
      const isJpg = b[0] === 0xff && b[1] === 0xd8
      if (isPng || isJpg) {
        const image = isPng ? await doc.embedPng(b) : await doc.embedJpg(b)
        const scale = Math.min(56 / image.width, 56 / image.height, 1)
        logo = { image, w: image.width * scale, h: image.height * scale }
      }
    } catch { logo = null }
  }

  const pages: PDFPage[] = []
  let page!: PDFPage
  let y = 0

  const newPage = (first: boolean) => {
    page = doc.addPage([PAGE_W, PAGE_H])
    pages.push(page)
    if (content.isDraft) {
      painter.draw(page, 'مسودة', { x: PAGE_W / 2, y: PAGE_H / 2, size: 120, bold: true, color: rgb(0.93, 0.94, 0.935), rotate: 38 })
    }
    page.drawRectangle({ x: 0, y: PAGE_H - 8, width: PAGE_W, height: 8, color: primary })
    page.drawRectangle({ x: 0, y: PAGE_H - 11, width: PAGE_W, height: 3, color: accent })
    y = PAGE_H - 36
    if (!first) {
      painter.draw(page, content.company.name, { x: RIGHT, y: y - 10, size: 11, bold: true, color: primary })
      painter.draw(page, content.quoteNumber, { x: MARGIN, y: y - 10, size: 10.5, color: MUTED, align: 'left' })
      page.drawLine({ start: { x: MARGIN, y: y - 20 }, end: { x: RIGHT, y: y - 20 }, thickness: 0.6, color: HAIRLINE })
      y -= 38
    }
  }

  const ensure = (height: number, redrawTableHeader?: () => void) => {
    if (y - height < MARGIN + FOOTER_H) {
      newPage(false)
      redrawTableHeader?.()
    }
  }

  // ===== الترويسة =====
  newPage(true)
  const headerTop = y
  const textRight = logo ? RIGHT - logo.w - 12 : RIGHT
  if (logo) page.drawImage(logo.image, { x: RIGHT - logo.w, y: headerTop - logo.h, width: logo.w, height: logo.h })

  let ty = headerTop - 14
  painter.draw(page, content.company.name, { x: textRight, y: ty, size: 17, bold: true, color: primary })
  ty -= 15
  if (content.company.tagline) { painter.draw(page, content.company.tagline, { x: textRight, y: ty, size: 9.5, color: MUTED }); ty -= 13 }
  for (const line of content.company.contactLines) { painter.draw(page, line, { x: textRight, y: ty, size: 8.5, color: MUTED }); ty -= 11.5 }

  painter.draw(page, content.title, { x: MARGIN, y: headerTop - 20, size: 27, bold: true, color: primary, align: 'left' })
  painter.draw(page, content.quoteNumber, { x: MARGIN, y: headerTop - 40, size: 11.5, bold: true, color: INK, align: 'left' })
  if (content.isDraft) painter.draw(page, 'مسودة — غير صادر', { x: MARGIN, y: headerTop - 56, size: 9.5, color: MUTED, align: 'left' })

  y = Math.min(ty, headerTop - (logo ? logo.h : 0), headerTop - 62) - 10
  page.drawLine({ start: { x: MARGIN, y }, end: { x: RIGHT, y }, thickness: 0.8, color: HAIRLINE })
  y -= 18

  // ===== مربعا المستلم والتفاصيل =====
  const boxGap = 12
  const boxW = (CONTENT_W - boxGap) / 2
  const labelW = 58
  const drawBox = (right: number, box: { heading: string; lines: { label: string; value: string; ltr?: boolean }[] }) => {
    const rows = box.lines.map(l => ({ l, wrapped: painter.wrap(l.value, 10, boxW - labelW - 26, false, l.ltr) }))
    const bodyH = rows.reduce((a, r) => a + Math.max(1, r.wrapped.length) * 14, 0)
    const h = 30 + bodyH + 6
    page.drawRectangle({ x: right - boxW, y: y - h, width: boxW, height: h, color: PANEL })
    page.drawRectangle({ x: right - 3, y: y - h, width: 3, height: h, color: primary })
    painter.draw(page, box.heading, { x: right - 14, y: y - 18, size: 10, bold: true, color: primary })
    let ry = y - 36
    for (const { l, wrapped } of rows) {
      painter.draw(page, l.label, { x: right - 14, y: ry, size: 9, color: MUTED })
      wrapped.forEach((line, i) => painter.draw(page, line, { x: right - 14 - labelW, y: ry - i * 14, size: 10, bold: false, ltr: l.ltr }))
      ry -= Math.max(1, wrapped.length) * 14
    }
    return h
  }
  const h1 = drawBox(RIGHT, content.recipient)
  const h2 = drawBox(RIGHT - boxW - boxGap, content.details)
  y -= Math.max(h1, h2) + 16

  if (content.subject) {
    const lines = painter.wrap(content.subject, 12, CONTENT_W, true)
    for (const line of lines) { ensure(18); painter.draw(page, line, { x: RIGHT, y: y - 12, size: 12, bold: true }); y -= 18 }
    y -= 4
  }

  // ===== جدول البنود =====
  const cw = { idx: 26, qty: 78, unit: 92, total: 98 }
  const nameW = CONTENT_W - cw.idx - cw.qty - cw.unit - cw.total
  const xIdx = RIGHT - cw.idx
  const xName = xIdx - nameW
  const xQty = xName - cw.qty
  const xUnit = xQty - cw.unit
  const xTotal = xUnit - cw.total // = MARGIN
  const center = (x: number, w: number) => x + w / 2

  const drawTableHeader = () => {
    const h = 26
    page.drawRectangle({ x: MARGIN, y: y - h, width: CONTENT_W, height: h, color: primary })
    const t = content.table.headers
    const base = y - 17
    painter.draw(page, t.index, { x: center(xIdx, cw.idx), y: base, size: 9.5, bold: true, color: WHITE, align: 'center' })
    painter.draw(page, t.name, { x: xIdx + 0 - 8, y: base, size: 9.5, bold: true, color: WHITE })
    painter.draw(page, t.quantity, { x: center(xQty, cw.qty), y: base, size: 9.5, bold: true, color: WHITE, align: 'center' })
    painter.draw(page, t.unitPrice, { x: center(xUnit, cw.unit), y: base, size: 9.5, bold: true, color: WHITE, align: 'center' })
    painter.draw(page, t.lineTotal, { x: center(xTotal, cw.total), y: base, size: 9.5, bold: true, color: WHITE, align: 'center' })
    y -= h
  }
  ensure(26 + 40)
  drawTableHeader()

  content.table.rows.forEach((row, i) => {
    const nameLines = painter.wrap(row.name, 10, nameW - 16, true)
    const descLines = row.description ? painter.wrap(row.description, 8.5, nameW - 16) : []
    const h = Math.max(24, 10 + nameLines.length * 14 + descLines.length * 12 + 6)
    ensure(h, drawTableHeader)
    if (i % 2 === 1) page.drawRectangle({ x: MARGIN, y: y - h, width: CONTENT_W, height: h, color: PANEL })
    page.drawLine({ start: { x: MARGIN, y: y - h }, end: { x: RIGHT, y: y - h }, thickness: 0.5, color: HAIRLINE })

    let ny = y - 17
    painter.draw(page, row.index, { x: center(xIdx, cw.idx), y: ny, size: 9.5, color: MUTED, align: 'center' })
    nameLines.forEach((line, k) => painter.draw(page, line, { x: xIdx - 8, y: ny - k * 14, size: 10, bold: true }))
    descLines.forEach((line, k) => painter.draw(page, line, { x: xIdx - 8, y: ny - nameLines.length * 14 - k * 12 + 2, size: 8.5, color: MUTED }))
    ny = y - 17
    painter.draw(page, row.quantity, { x: center(xQty, cw.qty), y: ny, size: 9.5, align: 'center' })
    painter.draw(page, row.unitPrice, { x: center(xUnit, cw.unit), y: ny, size: 9.5, align: 'center' })
    painter.draw(page, row.lineTotal, { x: center(xTotal, cw.total), y: ny, size: 9.5, bold: true, align: 'center' })
    y -= h
  })
  y -= 18

  // ===== المجاميع (يسار الصفحة) =====
  const totalsW = 252
  const rowH = 22
  const emphasisH = 30
  const noteLines = content.totalsNote ? painter.wrap(content.totalsNote, 8.5, totalsW) : []
  const totalsH = content.totals.reduce((a, r) => a + (r.emphasis ? emphasisH : rowH), 0) + (noteLines.length ? noteLines.length * 11 + 8 : 0)
  ensure(totalsH + 10)
  let ky = y
  for (const r of content.totals) {
    const h = r.emphasis ? emphasisH : rowH
    if (r.emphasis) page.drawRectangle({ x: MARGIN, y: ky - h, width: totalsW, height: h, color: primary })
    else page.drawLine({ start: { x: MARGIN, y: ky - h }, end: { x: MARGIN + totalsW, y: ky - h }, thickness: 0.5, color: HAIRLINE })
    const base = ky - (r.emphasis ? 20 : 15)
    painter.draw(page, r.label, { x: MARGIN + totalsW - 10, y: base, size: r.emphasis ? 12 : 10, bold: r.emphasis, color: r.emphasis ? WHITE : INK })
    painter.draw(page, r.value, { x: MARGIN + 10, y: base, size: r.emphasis ? 12.5 : 10, bold: true, color: r.emphasis ? WHITE : INK, align: 'left' })
    ky -= h
  }
  noteLines.forEach((line, i) => painter.draw(page, line, { x: MARGIN + totalsW - 2, y: ky - 12 - i * 11, size: 8.5, color: MUTED }))
  y -= totalsH + 18

  // ===== الشروط والملاحظات =====
  const paragraphBlock = (heading: string, body: string) => {
    if (!body) return
    ensure(34)
    painter.draw(page, heading, { x: RIGHT, y: y - 12, size: 11, bold: true, color: primary })
    page.drawLine({ start: { x: MARGIN, y: y - 18 }, end: { x: RIGHT, y: y - 18 }, thickness: 0.5, color: HAIRLINE })
    y -= 30
    for (const line of painter.wrap(body, 9.5, CONTENT_W)) {
      ensure(15)
      painter.draw(page, line, { x: RIGHT, y: y - 9, size: 9.5 })
      y -= 9.5 * LINE
    }
    y -= 12
  }
  paragraphBlock('الشروط والأحكام', content.terms)
  paragraphBlock('ملاحظات', content.notes)

  // ===== التوقيع =====
  const signH = 74
  ensure(signH + 10)
  const signW = (CONTENT_W - 16) / 2
  const sign = (right: number, caption: string) => {
    page.drawRectangle({ x: right - signW, y: y - signH, width: signW, height: signH, borderColor: HAIRLINE, borderWidth: 0.8 })
    painter.draw(page, caption, { x: right - 10, y: y - 16, size: 9.5, bold: true, color: MUTED })
  }
  sign(RIGHT, 'ختم الشركة وتوقيعها')
  sign(RIGHT - signW - 16, 'موافقة العميل وتوقيعه')

  // ===== التذييل وترقيم الصفحات (بعد معرفة عدد الصفحات) =====
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: MARGIN, y: MARGIN + 24 }, end: { x: RIGHT, y: MARGIN + 24 }, thickness: 0.5, color: HAIRLINE })
    painter.draw(p, content.footerLine, { x: RIGHT, y: MARGIN + 9, size: 8.5, color: MUTED })
    painter.draw(p, pdfText(`صفحة ${new Intl.NumberFormat('ar-SY-u-nu-latn').format(i + 1)} من ${new Intl.NumberFormat('ar-SY-u-nu-latn').format(pages.length)}`),
      { x: MARGIN, y: MARGIN + 9, size: 8.5, color: MUTED, align: 'left' })
  })

  return doc.save()
}
