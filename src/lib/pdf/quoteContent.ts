// ======================================================
// محتوى ملف PDF لعرض السعر — دالة نقية بلا رسم
//
// تفصل «ماذا يُكتب» عن «كيف يُرسم»: المُصيِّر (quotePdf.ts) لا يقرأ من العرض إلا ما
// يخرجه هذا النموذج، فيُختبر هنا أن الملف لا يحوي أي تكلفة أو ربح أو هامش.
// ======================================================

import type { CompanySettings } from '../../config/company'
import { formatCurrency, formatDate, formatNumber } from '../format'
import { QUOTE_CURRENCIES, currencyScale, equivalentTotal } from '../quotes'
import type { Quote, QuoteCurrency, QuoteItem } from '../../types'

export interface QuoteContentInput {
  quote: Quote
  items: QuoteItem[]
  company: CompanySettings
}

export interface PdfInfoField { label: string; value: string; ltr?: boolean }

export interface PdfTableRow {
  index: string
  name: string
  description: string
  quantity: string
  unitPrice: string
  lineTotal: string
}

export interface PdfTotalRow { label: string; value: string; emphasis?: boolean }

export interface QuoteContent {
  company: { name: string; tagline: string; contactLines: string[] }
  title: string
  quoteNumber: string
  isDraft: boolean
  recipient: { heading: string; lines: PdfInfoField[] }
  details: { heading: string; lines: PdfInfoField[] }
  subject: string
  table: {
    headers: { index: string; name: string; quantity: string; unitPrice: string; lineTotal: string }
    rows: PdfTableRow[]
  }
  totals: PdfTotalRow[]
  /** سطر توضيحي أسفل المجاميع (المعادل وسعر الصرف) */
  totalsNote: string
  terms: string
  notes: string
  footerLine: string
}

/**
 * يجعل نص التنسيق صالحاً للخط:
 * فاصلة الآلاف العربية ٬ والعشرية ٫ والنسبة ٪ ليست في خط Tajawal المضمَّن،
 * وعلامات الاتجاه والمسافات الخاصة تُزال (الاتجاه يتولاه محرك bidi في المُصيِّر).
 */
export function pdfText(value: string): string {
  return value
    .replace(/٬/g, ',')
    .replace(/٫/g, '.')
    .replace(/٪/g, '%')
    .replace(/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[\u00a0\u202f\u2009]/g, ' ')
    .replace(/\r\n?/g, '\n')
}

/**
 * مبلغ بلا رمز عملة (الرمز في عنوان العمود). يمر عبر formatCurrency ليلتزم بخانات الكسور
 * (الليرة بلا كسور، الدولار منزلتان) وبنظام الأرقام نفسه المعروض في الواجهة، ثم يُزال الرمز.
 */
function amount(value: number, currency: QuoteCurrency): string {
  const formatted = pdfText(formatCurrency(value, currency, { fractionDigits: currencyScale(currency) }))
  // الرقم وحده: رمز العملة في ar-SY يحوي نقاطاً («ل.س.») فلا يصحّ حذف المحارف بالتصفية
  return formatted.match(/[0-9٠-٩][0-9٠-٩,.]*[0-9٠-٩]|[0-9٠-٩]/)?.[0] ?? formatted
}

function money(value: number, currency: QuoteCurrency): string {
  return `${amount(value, currency)} ${QUOTE_CURRENCIES[currency].symbol}`
}

const trim = (s: string | null | undefined) => (s ?? '').trim()

export function buildQuoteContent({ quote, items, company }: QuoteContentInput): QuoteContent {
  const currency = quote.currency
  const symbol = QUOTE_CURRENCIES[currency].symbol

  const contact: string[] = []
  const phones = [trim(company.phone), trim(company.phoneAlt)].filter(Boolean)
  if (phones.length) contact.push(`هاتف: ${phones.join(' / ')}`)
  if (trim(company.email)) contact.push(trim(company.email))
  if (trim(company.website)) contact.push(trim(company.website).replace(/^https?:\/\//, ''))
  const place = [trim(company.address), trim(company.city)].filter(Boolean).join('، ')

  const recipientLines: PdfInfoField[] = [{ label: 'الاسم', value: pdfText(quote.recipient_name) }]
  if (trim(quote.recipient_phone)) recipientLines.push({ label: 'الهاتف', value: pdfText(trim(quote.recipient_phone)), ltr: true })
  if (trim(quote.recipient_email)) recipientLines.push({ label: 'البريد', value: pdfText(trim(quote.recipient_email)), ltr: true })
  if (trim(quote.recipient_address)) recipientLines.push({ label: 'العنوان', value: pdfText(trim(quote.recipient_address)) })

  const detailLines: PdfInfoField[] = [
    { label: 'رقم العرض', value: quote.quote_number, ltr: true },
    { label: 'التاريخ', value: pdfText(formatDate(quote.issue_date)) },
  ]
  if (quote.valid_until) detailLines.push({ label: 'صالح حتى', value: pdfText(formatDate(quote.valid_until)) })
  detailLines.push({ label: 'العملة', value: QUOTE_CURRENCIES[currency].label })

  const rows: PdfTableRow[] = [...items]
    .sort((a, b) => a.position - b.position)
    .map((item, i) => ({
      index: pdfText(formatNumber(i + 1, 0)),
      name: pdfText(item.name),
      description: pdfText(trim(item.description)),
      quantity: `${pdfText(formatNumber(item.quantity, 3))} ${pdfText(item.unit)}`.trim(),
      unitPrice: amount(item.unit_price, currency),
      lineTotal: amount(item.line_total, currency),
    }))

  // المجاميع: الأرقام المحفوظة من الخادم (save_quote) هي المرجع، لا إعادة حساب هنا
  const totals: PdfTotalRow[] = [{ label: 'مجموع البنود', value: money(quote.subtotal, currency) }]
  if (quote.discount_amount > 0) {
    const label = quote.discount_type === 'percent' ? `الخصم (${pdfText(formatNumber(quote.discount_value, 2))}%)` : 'الخصم'
    totals.push({ label, value: `− ${money(quote.discount_amount, currency)}` })
  }
  if (quote.tax_amount > 0) {
    totals.push({ label: `الضريبة (${pdfText(formatNumber(quote.tax_rate, 2))}%)`, value: money(quote.tax_amount, currency) })
  }
  totals.push({ label: 'الإجمالي', value: money(quote.total, currency), emphasis: true })

  const equiv = equivalentTotal(quote.total, currency, quote.exchange_rate)
  const totalsNote = equiv && quote.exchange_rate
    ? `المعادل: ${money(equiv.amount, equiv.currency)} بسعر صرف ${pdfText(formatNumber(quote.exchange_rate, 2))} ل.س لكل دولار`
    : ''

  return {
    company: {
      name: trim(company.name),
      tagline: trim(company.tagline),
      contactLines: [place, ...contact].filter(Boolean),
    },
    title: 'عرض سعر',
    quoteNumber: quote.quote_number,
    isDraft: quote.status === 'draft',
    recipient: { heading: 'مقدَّم إلى', lines: recipientLines },
    details: { heading: 'تفاصيل العرض', lines: detailLines },
    subject: pdfText(trim(quote.title)),
    table: {
      headers: { index: '#', name: 'البند', quantity: 'الكمية', unitPrice: `سعر الوحدة (${symbol})`, lineTotal: `الإجمالي (${symbol})` },
      rows,
    },
    totals,
    totalsNote,
    terms: pdfText(trim(quote.terms)),
    notes: pdfText(trim(quote.notes)),
    footerLine: [trim(company.name), ...phones].filter(Boolean).join(' — '),
  }
}

/** اسم الملف: رقم العرض واسم المستلم (آمن لأنظمة الملفات) */
export function quotePdfFileName(quote: Pick<Quote, 'quote_number' | 'recipient_name'>): string {
  // eslint-disable-next-line no-control-regex
  const safe = quote.recipient_name.trim().replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '').replace(/\s+/g, '-').slice(0, 40)
  return `${quote.quote_number}${safe ? `-${safe}` : ''}.pdf`
}
