// ======================================================
// ملف PDF للتقارير (المرحلة 9) — عربي RTL حقيقي بنفس محرك عرض السعر
// (pdf-lib + fontkit + bidi-js، نص قابل للتحديد والنسخ).
// يُحمَّل عند الطلب فقط (import ديناميكي) فلا يزيد حجم التطبيق الأساسي.
//
// المحتوى حصراً من نموذج ReportDoc (نفس ما تعرضه الصفحة)، فلا يختلف المطبوع عن المعروض.
// ======================================================

import { PDFDocument, type PDFPage } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import type { CompanySettings } from '../../config/company'
import { formatNumber } from '../format'
import type { ReportDoc, ReportTable } from '../reports/reportDocs'
import { pdfText } from './quoteContent'
import {
  CONTENT_W, FOOTER_H, HAIRLINE, INK, MARGIN, MUTED, PAGE_H, PAGE_W, PANEL, Painter, RIGHT, WHITE,
  brandColor, face, loadDefaultFonts, loadLogo, type PdfFonts,
} from './quotePdf'

export interface ReportPdfInput {
  doc: ReportDoc
  company: CompanySettings
}

export interface ReportPdfOptions {
  fonts?: PdfFonts
  logo?: { bytes: Uint8Array } | null
  /** تاريخ إنشاء الملف (الاختبارات) */
  now?: Date
}

const NF_ARAB = new Intl.NumberFormat('ar-SY-u-nu-arab')

/** نص خلية للعرض: الأرقام الخام تُنسَّق بحسب خانات العمود */
export function cellText(table: ReportTable, col: number, value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'number') {
    // السالب بـ «− » صريحة: علامة - المجرّدة تنقلب في سطر RTL (كما في خصم عرض السعر)
    const body = pdfText(formatNumber(Math.abs(value), table.numeric?.[col] ?? 0))
    return value < 0 ? `− ${body}` : body
  }
  return pdfText(value)
}

export async function generateReportPdf(input: ReportPdfInput, options: ReportPdfOptions = {}): Promise<Uint8Array> {
  const { doc: report, company } = input
  const fonts = options.fonts ?? await loadDefaultFonts()
  const logoSource = options.logo !== undefined ? options.logo : await loadLogo(company.logoUrl)

  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const embed = (bytes: Uint8Array) => doc.embedFont(bytes, { subset: true })
  const [ra, rl, ba, bl] = await Promise.all([
    embed(fonts.regular.arabic), embed(fonts.regular.latin), embed(fonts.bold.arabic), embed(fonts.bold.latin),
  ])
  const painter = new Painter({ arabic: face(ra), latin: face(rl) }, { arabic: face(ba), latin: face(bl) })
  const primary = brandColor(company.primaryColor, [0.118, 0.357, 0.271])
  const accent = brandColor(company.accentColor, [0.949, 0.71, 0.227])
  const now = options.now ?? new Date()
  const companyName = company.name.trim()

  doc.setTitle(`${report.title} ${report.period}`)
  doc.setAuthor(companyName)
  doc.setProducer('Shams Pro')
  doc.setCreator('Shams Pro')
  doc.setCreationDate(now)
  doc.setModificationDate(now)

  let logo: { image: Awaited<ReturnType<PDFDocument['embedPng']>>; w: number; h: number } | null = null
  if (logoSource) {
    try {
      const b = logoSource.bytes
      const isPng = b[0] === 0x89 && b[1] === 0x50
      const isJpg = b[0] === 0xff && b[1] === 0xd8
      if (isPng || isJpg) {
        const image = isPng ? await doc.embedPng(b) : await doc.embedJpg(b)
        const scale = Math.min(48 / image.width, 48 / image.height, 1)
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
    page.drawRectangle({ x: 0, y: PAGE_H - 8, width: PAGE_W, height: 8, color: primary })
    page.drawRectangle({ x: 0, y: PAGE_H - 11, width: PAGE_W, height: 3, color: accent })
    y = PAGE_H - 36
    if (!first) {
      painter.draw(page, companyName, { x: RIGHT, y: y - 10, size: 11, bold: true, color: primary })
      painter.draw(page, report.title, { x: MARGIN, y: y - 10, size: 10.5, color: MUTED, align: 'left' })
      page.drawLine({ start: { x: MARGIN, y: y - 20 }, end: { x: RIGHT, y: y - 20 }, thickness: 0.6, color: HAIRLINE })
      y -= 38
    }
  }
  const ensure = (height: number, redraw?: () => void) => {
    if (y - height < MARGIN + FOOTER_H) {
      newPage(false)
      redraw?.()
    }
  }

  // ===== الترويسة =====
  newPage(true)
  const top = y
  const textRight = logo ? RIGHT - logo.w - 12 : RIGHT
  if (logo) page.drawImage(logo.image, { x: RIGHT - logo.w, y: top - logo.h, width: logo.w, height: logo.h })
  painter.draw(page, companyName, { x: textRight, y: top - 14, size: 16, bold: true, color: primary })
  if (company.tagline.trim()) painter.draw(page, company.tagline.trim(), { x: textRight, y: top - 30, size: 9.5, color: MUTED })
  painter.draw(page, report.title, { x: MARGIN, y: top - 18, size: 22, bold: true, color: primary, align: 'left' })
  painter.draw(page, pdfText(report.period), { x: MARGIN, y: top - 38, size: 10.5, color: INK, align: 'left' })
  y = top - Math.max(logo ? logo.h : 0, 50) - 12
  page.drawLine({ start: { x: MARGIN, y }, end: { x: RIGHT, y }, thickness: 0.8, color: HAIRLINE })
  y -= 18

  // ===== المؤشرات: بطاقتان في كل صف =====
  const gap = 12
  const cardW = (CONTENT_W - gap) / 2
  for (let i = 0; i < report.kpis.length; i += 2) {
    const pair = report.kpis.slice(i, i + 2)
    const prepared = pair.map(k => ({
      label: k.label,
      value: painter.wrap(pdfText(k.value), 14, cardW - 26, true),
      hint: k.hint ? painter.wrap(pdfText(k.hint), 8.5, cardW - 26) : [],
    }))
    const h = Math.max(...prepared.map(p => 34 + p.value.length * 18 + (p.hint.length ? p.hint.length * 11 + 4 : 0))) + 6
    ensure(h + 8)
    prepared.forEach((p, idx) => {
      const right = RIGHT - idx * (cardW + gap)
      page.drawRectangle({ x: right - cardW, y: y - h, width: cardW, height: h, color: PANEL })
      page.drawRectangle({ x: right - 3, y: y - h, width: 3, height: h, color: primary })
      painter.draw(page, p.label, { x: right - 14, y: y - 18, size: 9.5, color: MUTED })
      let ky = y - 38
      p.value.forEach(line => { painter.draw(page, line, { x: right - 14, y: ky, size: 14, bold: true, color: INK }); ky -= 18 })
      p.hint.forEach(line => { painter.draw(page, line, { x: right - 14, y: ky + 2, size: 8.5, color: MUTED }); ky -= 11 })
    })
    y -= h + 10
  }
  y -= 8

  // ===== الجداول =====
  for (const table of report.tables) {
    const cols = table.headers.length
    // العمود الأول عريض (تسميات)، والبقية متساوية
    const firstW = cols <= 2 ? CONTENT_W * 0.62 : CONTENT_W * 0.4
    const otherW = (CONTENT_W - firstW) / Math.max(1, cols - 1)
    const widths = table.headers.map((_, c) => (c === 0 ? firstW : otherW))
    // حافة كل عمود اليمنى (RTL: العمود الأول في أقصى اليمين)
    const rights: number[] = []
    let acc = RIGHT
    for (const w of widths) { rights.push(acc); acc -= w }

    const drawHeader = () => {
      const h = 24
      page.drawRectangle({ x: MARGIN, y: y - h, width: CONTENT_W, height: h, color: primary })
      table.headers.forEach((t, c) => {
        if (c === 0) painter.draw(page, t, { x: rights[0] - 8, y: y - 16, size: 9.5, bold: true, color: WHITE })
        else painter.draw(page, t, { x: rights[c] - widths[c] / 2, y: y - 16, size: 9, bold: true, color: WHITE, align: 'center' })
      })
      y -= h
    }

    ensure(24 + 24 + 30)
    painter.draw(page, table.title, { x: RIGHT, y: y - 12, size: 11.5, bold: true, color: primary })
    y -= 22
    if (table.rows.length === 0) {
      painter.draw(page, 'لا بيانات في هذه الفترة.', { x: RIGHT, y: y - 10, size: 9.5, color: MUTED })
      y -= 28
      continue
    }
    drawHeader()
    table.rows.forEach((row, ri) => {
      const wrapped = row.map((v, c) => painter.wrap(cellText(table, c, v), 9.5, widths[c] - 14, c === 0))
      const h = Math.max(22, Math.max(...wrapped.map(w => w.length)) * 13 + 9)
      ensure(h, drawHeader)
      if (ri % 2 === 1) page.drawRectangle({ x: MARGIN, y: y - h, width: CONTENT_W, height: h, color: PANEL })
      page.drawLine({ start: { x: MARGIN, y: y - h }, end: { x: RIGHT, y: y - h }, thickness: 0.4, color: HAIRLINE })
      wrapped.forEach((lines, c) => lines.forEach((line, k) => {
        const yy = y - 15 - k * 13
        if (c === 0) painter.draw(page, line, { x: rights[0] - 8, y: yy, size: 9.5, bold: true })
        else painter.draw(page, line, { x: rights[c] - widths[c] / 2, y: yy, size: 9.5, align: 'center' })
      }))
      y -= h
    })
    if (table.note) {
      ensure(18)
      painter.draw(page, table.note, { x: RIGHT, y: y - 11, size: 8.5, color: MUTED })
      y -= 16
    }
    y -= 14
  }

  // ===== الملاحظات =====
  if (report.notes.length) {
    ensure(40)
    painter.draw(page, 'ملاحظات', { x: RIGHT, y: y - 12, size: 11, bold: true, color: primary })
    page.drawLine({ start: { x: MARGIN, y: y - 18 }, end: { x: RIGHT, y: y - 18 }, thickness: 0.5, color: HAIRLINE })
    y -= 30
    for (const note of report.notes) {
      for (const line of painter.wrap(pdfText(note), 9, CONTENT_W)) {
        ensure(14)
        painter.draw(page, line, { x: RIGHT, y: y - 9, size: 9, color: MUTED })
        y -= 14
      }
      y -= 4
    }
  }

  // ===== التذييل وترقيم الصفحات =====
  const generated = pdfText(new Intl.DateTimeFormat('ar-SY-u-nu-arab', { dateStyle: 'long' }).format(now))
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: MARGIN, y: MARGIN + 24 }, end: { x: RIGHT, y: MARGIN + 24 }, thickness: 0.5, color: HAIRLINE })
    painter.draw(p, `${companyName} — أُنشئ في ${generated}`, { x: RIGHT, y: MARGIN + 9, size: 8.5, color: MUTED })
    painter.draw(p, pdfText(`صفحة ${NF_ARAB.format(i + 1)} من ${NF_ARAB.format(pages.length)}`), { x: MARGIN, y: MARGIN + 9, size: 8.5, color: MUTED, align: 'left' })
  })

  return doc.save()
}
