// ======================================================
// تصدير CSV — منطق خالص (بلا DOM) لسهولة الاختبار
//
// • UTF-8 مع BOM كي يفتح Excel النص العربي بشكل صحيح.
// • فاصل الأسطر CRLF، وتُحاط الخلية بعلامات اقتباس عند الحاجة (RFC 4180).
// • حماية من حقن الصيغ (CSV injection): نص يبدأ بـ = + - @ أو Tab/CR يُسبق بفاصلة عليا،
//   فلا يُفسَّر كصيغة في Excel. الأرقام الحقيقية (number) لا تتأثر بما فيها السالبة.
// ======================================================

export type Cell = string | number | null | undefined

export interface CsvSection {
  /** عنوان القسم (سطر مستقل قبل الجدول)؛ اختياري */
  title?: string
  headers: string[]
  rows: Cell[][]
}

const BOM = '﻿'
const FORMULA_START = /^[=+\-@\t\r]/

/** نص خلية آمن */
export function csvCell(value: Cell): string {
  if (value === null || value === undefined) return ''
  let text: string
  if (typeof value === 'number') {
    // قيم غير منتهية لا معنى لها في ملف بيانات
    text = Number.isFinite(value) ? String(value) : ''
  } else {
    text = FORMULA_START.test(value) ? `'${value}` : value
  }
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

const line = (cells: Cell[]) => cells.map(csvCell).join(',')

/** يحوّل أقساماً (جداول) إلى نص CSV؛ يفصل بين الأقسام بسطر فارغ */
export function toCsv(sections: CsvSection[]): string {
  const blocks = sections.map(s => {
    const lines: string[] = []
    if (s.title) lines.push(line([s.title]))
    lines.push(line(s.headers))
    for (const row of s.rows) lines.push(line(row))
    return lines.join('\r\n')
  })
  return BOM + blocks.join('\r\n\r\n') + '\r\n'
}

/** اسم ملف آمن: حروف وأرقام وعربية وشرطات */
export function reportFileName(base: string, ext: 'csv' | 'pdf', from: string, to: string): string {
  const safe = base.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')
  return `${safe}_${from}_${to}.${ext}`
}
