import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Check, Plus, RotateCcw, Trash2, Upload, X } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCompanyContext } from '../../context/CompanyContext'
import { useSaveCompanySettings, MAX_BRANDING_BYTES } from '../../hooks/useCompanySettings'
import {
  hasErrors, newItemKey, validateCompanySettings, type CompanyErrors,
} from '../../lib/companySettings'
import { AA_MIN, checkBrandContrast } from '../../lib/brand'
import { SHADES, isHexColor, shadeScale, toHex } from '../../lib/colors'
import { formatNumber } from '../../lib/format'
import PageHeader from '../../components/ui/PageHeader'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Tabs, TabPanel, type TabItem } from '../../components/ui/Tabs'
import { Field, Input, Textarea } from '../../components/ui/Field'
import { Skeleton } from '../../components/ui/Skeleton'
import { DEFAULT_COMPANY, type CompanySettings } from '../../config/company'

// ======================================================
// إعدادات الشركة — هوية الشركة والألوان والتواصل ومحتوى الموقع.
// كل ما يُحفظ هنا يظهر فوراً في الموقع العام (CompanyProvider يعيد التحميل).
// الحقول الفارغة لا تظهر للزوار؛ النصوص التعريفية الفارغة تعود للقيمة المحايدة.
// ======================================================

type TabKey = 'identity' | 'colors' | 'contact' | 'content'

const TAB_ITEMS: TabItem<TabKey>[] = [
  { key: 'identity', label: 'هوية الشركة' },
  { key: 'colors', label: 'الألوان' },
  { key: 'contact', label: 'التواصل' },
  { key: 'content', label: 'محتوى الموقع' },
]

export default function AdminSettings() {
  const { settings, isLoading, missingTable, error, reload } = useCompanyContext()
  const { save, uploadBrandingFile, isSaving, isUploading } = useSaveCompanySettings()

  const [tab, setTab] = useState<TabKey>('identity')
  const [draft, setDraft] = useState<CompanySettings>(settings)
  const [errors, setErrors] = useState<CompanyErrors>({})
  const [touched, setTouched] = useState(false)

  // مزامنة النموذج مع القاعدة ما لم يكن المدير قد بدأ التعديل
  useEffect(() => {
    if (!touched) setDraft(settings)
  }, [settings, touched])

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(settings), [draft, settings])

  const set = <K extends keyof CompanySettings>(key: K, value: CompanySettings[K]) => {
    setTouched(true)
    setDraft(prev => ({ ...prev, [key]: value }))
    setErrors(prev => (prev[key as keyof CompanyErrors] ? { ...prev, [key]: undefined } : prev))
  }

  const setSocial = (key: keyof CompanySettings['social'], value: string) => {
    setTouched(true)
    setDraft(prev => ({ ...prev, social: { ...prev.social, [key]: value } }))
    setErrors(prev => (prev[key] ? { ...prev, [key]: undefined } : prev))
  }

  const handleUpload = async (file: File, kind: 'logo' | 'favicon') => {
    const { url, error: uploadError } = await uploadBrandingFile(file, kind)
    if (uploadError || !url) { toast.error(uploadError ?? 'تعذّر رفع الملف'); return }
    set(kind === 'logo' ? 'logoUrl' : 'faviconUrl', url)
    toast.success('تم رفع الملف — اضغط «حفظ الإعدادات» لتثبيته')
  }

  const handleSave = async () => {
    const found = validateCompanySettings(draft)
    setErrors(found)
    if (hasErrors(found)) { toast.error('راجع الحقول المعلّمة بالأحمر'); return }

    const { error: saveError } = await save(draft)
    if (saveError) { toast.error(saveError); return }
    toast.success('تم حفظ الإعدادات')
    setTouched(false)
    await reload()
  }

  const resetDraft = () => {
    setDraft(settings)
    setErrors({})
    setTouched(false)
  }

  return (
    <div>
      <PageHeader
        title="الإعدادات"
        description="هوية الشركة وبيانات التواصل ومحتوى الموقع — تظهر للزوار فور الحفظ."
        actions={
          <>
            {dirty && (
              <Button variant="secondary" icon={<RotateCcw className="w-4 h-4" aria-hidden />} onClick={resetDraft}>
                إلغاء التغييرات
              </Button>
            )}
            <Button onClick={handleSave} loading={isSaving} disabled={!dirty || missingTable}>
              حفظ الإعدادات
            </Button>
          </>
        }
      />

      {missingTable && (
        <div role="alert" className="mb-6 flex items-start gap-3 rounded-xl border border-warning-300 bg-warning-50 px-5 py-4">
          <AlertTriangle className="w-5 h-5 text-warning-700 flex-shrink-0 mt-0.5" aria-hidden />
          <div className="text-sm min-w-0">
            <p className="font-bold text-fg">جدول الإعدادات غير مطبّق على القاعدة بعد</p>
            <p className="text-fg-muted mt-1 leading-relaxed">
              يعمل الموقع حالياً بالقيم الافتراضية. لتفعيل الحفظ يجب تشغيل ترحيل
              <span dir="ltr" className="mx-1 font-medium break-all">20260711000003_company_settings.sql</span>
              (وترحيل التخزين لرفع الشعار).
            </p>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="mb-6 rounded-xl border border-danger-200 bg-danger-50 px-5 py-4 text-sm text-danger-700">
          تعذّر تحميل الإعدادات: {error}
        </div>
      )}

      <Tabs items={TAB_ITEMS} value={tab} onChange={setTab} label="أقسام الإعدادات" />

      {isLoading ? (
        <div className="pt-5 space-y-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : (
        <TabPanel>
          {tab === 'identity' && (
            <IdentityTab draft={draft} errors={errors} set={set} onUpload={handleUpload} uploading={isUploading} />
          )}
          {tab === 'colors' && <ColorsTab draft={draft} errors={errors} set={set} />}
          {tab === 'contact' && <ContactTab draft={draft} errors={errors} set={set} setSocial={setSocial} />}
          {tab === 'content' && <ContentTab draft={draft} errors={errors} set={set} />}
        </TabPanel>
      )}
    </div>
  )
}

type Setter = <K extends keyof CompanySettings>(key: K, value: CompanySettings[K]) => void

interface TabProps {
  draft: CompanySettings
  errors: CompanyErrors
  set: Setter
}

// ---------------- هوية الشركة ----------------

function IdentityTab({
  draft, errors, set, onUpload, uploading,
}: TabProps & { onUpload: (file: File, kind: 'logo' | 'favicon') => void; uploading: boolean }) {
  return (
    <div className="space-y-6 max-w-3xl">
      <Card title="الاسم والنصوص" description="النص الفارغ يعود إلى القيمة المحايدة الافتراضية.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="اسم الشركة" required error={errors.name}>
            <Input value={draft.name} onChange={e => set('name', e.target.value)} />
          </Field>
          <Field label="الاسم المختصر" error={errors.shortName} hint="يظهر في المساحات الضيقة.">
            <Input value={draft.shortName} onChange={e => set('shortName', e.target.value)} />
          </Field>
          <Field label="الوصف المختصر (تحت الشعار)" error={errors.tagline} className="sm:col-span-2">
            <Input value={draft.tagline} onChange={e => set('tagline', e.target.value)} />
          </Field>
          <Field label="وصف الشركة" error={errors.description} hint="يظهر في التذييل وصفحة التواصل ووصف الموقع." className="sm:col-span-2">
            <Textarea rows={3} value={draft.description} onChange={e => set('description', e.target.value)} />
          </Field>
          <Field label="عنوان البطل (الصفحة الرئيسية)" error={errors.heroTitle} className="sm:col-span-2">
            <Input value={draft.heroTitle} onChange={e => set('heroTitle', e.target.value)} />
          </Field>
          <Field label="نص البطل" error={errors.heroSubtitle} className="sm:col-span-2">
            <Textarea rows={2} value={draft.heroSubtitle} onChange={e => set('heroSubtitle', e.target.value)} />
          </Field>
          <Field label="نبذة عن الشركة" error={errors.about} hint="تظهر في صفحة «من نحن والتواصل»." className="sm:col-span-2">
            <Textarea rows={4} value={draft.about} onChange={e => set('about', e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card title="الشعار وأيقونة المتصفح" description={`رابط مباشر أو ملف حتى ${formatNumber(MAX_BRANDING_BYTES / 1024 / 1024, 0)} ميغابايت.`}>
        <div className="grid gap-6 sm:grid-cols-2">
          <ImageField
            label="شعار الشركة"
            hint="يظهر في الشريط العلوي والتذييل. فارغ = أيقونة شمس مع اسم الشركة."
            value={draft.logoUrl}
            error={errors.logoUrl}
            uploading={uploading}
            onChange={v => set('logoUrl', v)}
            onFile={f => onUpload(f, 'logo')}
          />
          <ImageField
            label="أيقونة المتصفح"
            hint="مربّعة، 32×32 أو أكبر."
            value={draft.faviconUrl}
            error={errors.faviconUrl}
            uploading={uploading}
            onChange={v => set('faviconUrl', v)}
            onFile={f => onUpload(f, 'favicon')}
          />
        </div>
      </Card>
    </div>
  )
}

function ImageField({
  label, hint, value, error, uploading, onChange, onFile,
}: {
  label: string
  hint: string
  value: string
  error?: string
  uploading: boolean
  onChange: (value: string) => void
  onFile: (file: File) => void
}) {
  return (
    <div>
      <Field label={label} hint={hint} error={error}>
        <Input type="url" dir="ltr" placeholder="https://..." value={value} onChange={e => onChange(e.target.value)} />
      </Field>
      <div className="mt-3 flex items-center gap-3">
        <label className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-neutral-300 bg-surface text-sm font-bold text-fg cursor-pointer hover:bg-neutral-100">
          {uploading ? 'جاري الرفع...' : <><Upload className="w-4 h-4" aria-hidden /> رفع ملف</>}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f) }}
          />
        </label>
        {value && (
          <>
            <img src={value} alt={`معاينة ${label}`} className="w-10 h-10 rounded-lg object-contain border border-line bg-bg" />
            <Button variant="ghost" size="sm" className="text-danger-600 hover:bg-danger-50" onClick={() => onChange('')}>
              إزالة
            </Button>
          </>
        )}
      </div>
    </div>
  )
}

// ---------------- الألوان ----------------

function ColorsTab({ draft, errors, set }: TabProps) {
  const checks = useMemo(
    () => checkBrandContrast(draft.primaryColor, draft.accentColor),
    [draft.primaryColor, draft.accentColor],
  )
  const failing = checks.filter(c => !c.passes)

  return (
    <div className="space-y-6 max-w-3xl">
      <Card title="لونا الهوية" description="تُشتق من هذين اللونين كل درجات الواجهة في الوضعين الفاتح والداكن.">
        <div className="grid gap-5 sm:grid-cols-2">
          <ColorField
            label="اللون الأساسي"
            hint="الأزرار والروابط والعناصر النشطة."
            value={draft.primaryColor}
            error={errors.primaryColor}
            onChange={v => set('primaryColor', v)}
            onReset={() => set('primaryColor', DEFAULT_COMPANY.primaryColor)}
          />
          <ColorField
            label="لون التمييز"
            hint="تعبئة فقط (شارات وأيقونات) مع نص داكن."
            value={draft.accentColor}
            error={errors.accentColor}
            onChange={v => set('accentColor', v)}
            onReset={() => set('accentColor', DEFAULT_COMPANY.accentColor)}
          />
        </div>
      </Card>

      <Card title="فحص التباين (WCAG AA)" description={`الحد الأدنى المطلوب للنص العادي ${AA_MIN}.`}>
        <ul className="space-y-2">
          {checks.map(c => (
            <li key={c.key} className="flex items-center justify-between gap-3 text-sm border-b border-line last:border-0 pb-2 last:pb-0">
              <span className="text-fg">{c.label}</span>
              <span className="flex items-center gap-2">
                <span className="nums font-bold text-fg">{c.ratio.toFixed(1)}</span>
                {c.passes
                  ? <Badge tone="success"><Check className="w-3 h-3 inline" aria-hidden /> مطابق</Badge>
                  : <Badge tone="danger"><X className="w-3 h-3 inline" aria-hidden /> غير مطابق</Badge>}
              </span>
            </li>
          ))}
        </ul>
        {failing.length > 0 && (
          <p className="mt-4 text-sm text-danger-700 leading-relaxed">
            اللون المختار يجعل بعض النصوص غير مقروءة لذوي ضعف البصر. اجعل اللون الأساسي أغمق
            (لتباين الأزرار في الوضع الفاتح) أو لون التمييز أغمق قليلاً، ثم أعد الفحص.
          </p>
        )}
      </Card>

      <Card title="معاينة حيّة" description="قبل الحفظ — الدرجات المشتقّة وشكل العناصر في الوضعين.">
        <div className="space-y-6">
          <ShadePreview label="الأساسي — الوضع الفاتح" hex={draft.primaryColor} mode="light" />
          <ShadePreview label="الأساسي — الوضع الداكن" hex={draft.primaryColor} mode="dark" />
          <ShadePreview label="التمييز — الوضع الفاتح" hex={draft.accentColor} mode="light" />
          <ComponentPreview primary={draft.primaryColor} accent={draft.accentColor} />
        </div>
      </Card>
    </div>
  )
}

function ColorField({
  label, hint, value, error, onChange, onReset,
}: {
  label: string
  hint: string
  value: string
  error?: string
  onChange: (value: string) => void
  onReset: () => void
}) {
  const valid = isHexColor(value)
  return (
    <div>
      <div className="flex items-start gap-2">
        <input
          type="color"
          aria-label={`${label} — منتقي الألوان`}
          value={valid ? value : '#000000'}
          onChange={e => onChange(e.target.value.toUpperCase())}
          className="mt-7 h-10 w-12 flex-shrink-0 rounded-lg border border-neutral-300 bg-surface p-1 cursor-pointer"
        />
        <Field label={label} hint={hint} error={error} className="flex-1">
          <Input dir="ltr" value={value} onChange={e => onChange(e.target.value.toUpperCase())} />
        </Field>
      </div>
      <Button variant="ghost" size="sm" className="mt-2" onClick={onReset}>إعادة اللون الافتراضي</Button>
    </div>
  )
}

function ShadePreview({ label, hex, mode }: { label: string; hex: string; mode: 'light' | 'dark' }) {
  const scale = shadeScale(hex, mode)
  if (!scale) return null
  return (
    <div>
      <p className="text-xs font-bold text-neutral-600 mb-2">{label}</p>
      <ul className="flex rounded-lg overflow-hidden border border-line">
        {SHADES.map(shade => {
          const color = toHex(scale[shade])
          return (
            <li key={shade} className="flex-1" title={`${shade} · ${color}`}>
              <span className="block h-10" style={{ backgroundColor: color }} aria-hidden />
              <span className="sr-only">{`الدرجة ${shade}: ${color}`}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function ComponentPreview({ primary, accent }: { primary: string; accent: string }) {
  const light = shadeScale(primary, 'light')
  const dark = shadeScale(primary, 'dark')
  const accentLight = shadeScale(accent, 'light')
  if (!light || !dark || !accentLight) return null

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="rounded-xl border border-line p-4" style={{ backgroundColor: '#FFFFFF' }}>
        <p className="text-xs font-bold mb-3" style={{ color: '#5B6660' }}>الوضع الفاتح</p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center h-10 px-4 rounded-lg text-sm font-bold" style={{ backgroundColor: toHex(light[500]), color: '#FFFFFF' }}>
            زر أساسي
          </span>
          <span className="inline-flex items-center h-10 px-4 rounded-lg text-sm font-bold" style={{ backgroundColor: accent, color: '#16201B' }}>
            زر ذهبي
          </span>
          <a href="#preview" onClick={e => e.preventDefault()} className="text-sm font-bold underline" style={{ color: toHex(light[600]) }}>
            رابط
          </a>
        </div>
      </div>

      <div className="rounded-xl border border-line p-4" style={{ backgroundColor: '#17201C' }}>
        <p className="text-xs font-bold mb-3" style={{ color: '#9AA8A0' }}>الوضع الداكن</p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center h-10 px-4 rounded-lg text-sm font-bold" style={{ backgroundColor: toHex(dark[500]), color: '#17201C' }}>
            زر أساسي
          </span>
          <span className="inline-flex items-center h-10 px-4 rounded-lg text-sm font-bold" style={{ backgroundColor: accent, color: '#16201B' }}>
            زر ذهبي
          </span>
          <a href="#preview" onClick={e => e.preventDefault()} className="text-sm font-bold underline" style={{ color: toHex(dark[600]) }}>
            رابط
          </a>
        </div>
      </div>
    </div>
  )
}

// ---------------- التواصل ----------------

function ContactTab({
  draft, errors, set, setSocial,
}: TabProps & { setSocial: (key: keyof CompanySettings['social'], value: string) => void }) {
  return (
    <div className="space-y-6 max-w-3xl">
      <Card title="الهواتف والبريد" description="الحقل الفارغ لا يظهر للزوار — لا أرقام وهمية ولا روابط معطّلة.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="رقم الهاتف" error={errors.phone} hint="أي صيغة: 0944123456 أو +963944123456.">
            <Input type="tel" dir="ltr" value={draft.phone} onChange={e => set('phone', e.target.value)} />
          </Field>
          <Field label="رقم إضافي" error={errors.phoneAlt}>
            <Input type="tel" dir="ltr" value={draft.phoneAlt} onChange={e => set('phoneAlt', e.target.value)} />
          </Field>
          <Field label="رقم واتساب" error={errors.whatsapp} hint="يفعّل زر واتساب العائم وأزرار الاستفسار والاستشارة.">
            <Input type="tel" dir="ltr" value={draft.whatsapp} onChange={e => set('whatsapp', e.target.value)} />
          </Field>
          <Field label="البريد الإلكتروني" error={errors.email}>
            <Input type="email" dir="ltr" value={draft.email} onChange={e => set('email', e.target.value)} />
          </Field>
          <Field label="الموقع الإلكتروني" error={errors.website}>
            <Input type="url" dir="ltr" placeholder="https://..." value={draft.website} onChange={e => set('website', e.target.value)} />
          </Field>
          <Field label="ساعات العمل" hint="مثال: السبت–الخميس 9 صباحاً – 5 مساءً.">
            <Input value={draft.workingHours} onChange={e => set('workingHours', e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card title="العنوان">
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="العنوان" className="sm:col-span-3">
            <Input value={draft.address} onChange={e => set('address', e.target.value)} />
          </Field>
          <Field label="المدينة">
            <Input value={draft.city} onChange={e => set('city', e.target.value)} />
          </Field>
          <Field label="المحافظة">
            <Input value={draft.governorate} onChange={e => set('governorate', e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card title="روابط التواصل الاجتماعي" description="الرابط الفارغ لا يظهر في التذييل.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="فيسبوك" error={errors.facebook}>
            <Input type="url" dir="ltr" placeholder="https://facebook.com/..." value={draft.social.facebook} onChange={e => setSocial('facebook', e.target.value)} />
          </Field>
          <Field label="إنستغرام" error={errors.instagram}>
            <Input type="url" dir="ltr" placeholder="https://instagram.com/..." value={draft.social.instagram} onChange={e => setSocial('instagram', e.target.value)} />
          </Field>
          <Field label="تيليغرام" error={errors.telegram}>
            <Input type="url" dir="ltr" placeholder="https://t.me/..." value={draft.social.telegram} onChange={e => setSocial('telegram', e.target.value)} />
          </Field>
        </div>
      </Card>
    </div>
  )
}

// ---------------- محتوى الموقع ----------------

function ContentTab({ draft, errors, set }: TabProps) {
  return (
    <div className="space-y-6 max-w-3xl">
      <Card
        title="الحلول"
        description="بطاقات الحلول في الصفحة الرئيسية وقائمة «نوع المنظومة» في نموذج الاستشارة."
        action={
          <Button
            variant="secondary"
            size="sm"
            icon={<Plus className="w-4 h-4" aria-hidden />}
            onClick={() => set('solutions', [...draft.solutions, { key: newItemKey('solution'), title: '', description: '' }])}
          >
            إضافة حل
          </Button>
        }
      >
        <ItemListEditor
          items={draft.solutions}
          error={errors.solutions}
          emptyLabel="لا حلول — أضف واحداً ليظهر في الصفحة الرئيسية."
          titleLabel="عنوان الحل"
          onChange={items => set('solutions', items)}
        />
      </Card>

      <Card
        title="الخدمات"
        description="قسم الخدمات في الصفحة الرئيسية وصفحة التواصل."
        action={
          <Button
            variant="secondary"
            size="sm"
            icon={<Plus className="w-4 h-4" aria-hidden />}
            onClick={() => set('services', [...draft.services, { key: newItemKey('service'), title: '', description: '' }])}
          >
            إضافة خدمة
          </Button>
        }
      >
        <ItemListEditor
          items={draft.services}
          error={errors.services}
          emptyLabel="لا خدمات — أضف واحدة ليظهر القسم."
          titleLabel="عنوان الخدمة"
          onChange={items => set('services', items)}
        />
      </Card>

      <Card
        title="أرقام الإنجازات"
        description="تُدخلها بنفسك ومسؤوليتك — القسم لا يظهر في الموقع إن كانت القائمة فارغة."
        action={
          <Button
            variant="secondary"
            size="sm"
            icon={<Plus className="w-4 h-4" aria-hidden />}
            onClick={() => set('stats', [...draft.stats, { value: '', label: '' }])}
          >
            إضافة رقم
          </Button>
        }
      >
        {draft.stats.length === 0 ? (
          <p className="text-sm text-fg-muted">لا أرقام — لن يظهر القسم في الصفحة الرئيسية.</p>
        ) : (
          <ul className="space-y-3">
            {draft.stats.map((stat, i) => (
              <li key={i} className="flex flex-wrap items-start gap-3 border border-line rounded-lg p-3">
                <Field label="القيمة" className="w-28">
                  <Input
                    value={stat.value}
                    placeholder="120"
                    onChange={e => {
                      const items = [...draft.stats]
                      items[i] = { ...stat, value: e.target.value }
                      set('stats', items)
                    }}
                  />
                </Field>
                <Field label="التسمية" className="flex-1 min-w-[12rem]">
                  <Input
                    value={stat.label}
                    placeholder="منظومة مركّبة"
                    onChange={e => {
                      const items = [...draft.stats]
                      items[i] = { ...stat, label: e.target.value }
                      set('stats', items)
                    }}
                  />
                </Field>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-danger-600 hover:bg-danger-50 mt-7"
                  icon={<Trash2 className="w-4 h-4" aria-hidden />}
                  onClick={() => set('stats', draft.stats.filter((_, j) => j !== i))}
                >
                  حذف
                </Button>
              </li>
            ))}
          </ul>
        )}
        {errors.stats && <p role="alert" className="mt-3 text-sm text-danger-600">{errors.stats}</p>}
      </Card>
    </div>
  )
}

interface ListItem { key: string; title: string; description: string }

function ItemListEditor({
  items, error, emptyLabel, titleLabel, onChange,
}: {
  items: ListItem[]
  error?: string
  emptyLabel: string
  titleLabel: string
  onChange: (items: ListItem[]) => void
}) {
  if (items.length === 0) {
    return <p className="text-sm text-fg-muted">{emptyLabel}</p>
  }

  const update = (index: number, patch: Partial<ListItem>) => {
    const next = [...items]
    next[index] = { ...next[index], ...patch }
    onChange(next)
  }

  return (
    <>
      <ul className="space-y-4">
        {items.map((item, i) => (
          <li key={item.key} className="border border-line rounded-lg p-3">
            <div className="flex items-start gap-3">
              <div className="flex-1 space-y-3">
                <Field label={titleLabel}>
                  <Input value={item.title} onChange={e => update(i, { title: e.target.value })} />
                </Field>
                <Field label="الوصف">
                  <Textarea rows={2} value={item.description} onChange={e => update(i, { description: e.target.value })} />
                </Field>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="text-danger-600 hover:bg-danger-50 mt-7"
                icon={<Trash2 className="w-4 h-4" aria-hidden />}
                onClick={() => onChange(items.filter((_, j) => j !== i))}
                aria-label={`حذف ${item.title || titleLabel}`}
              />
            </div>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-3 text-sm text-danger-600">{error}</p>}
    </>
  )
}
