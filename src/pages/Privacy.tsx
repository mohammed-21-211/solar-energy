import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useCompany } from '../context/CompanyContext'
import { SitePageHeader } from '../components/site/SectionHeading'

// ======================================================
// سياسة الخصوصية /privacy
// مطلوبة لنشر تسجيل الدخول بحساب Google (شاشة الموافقة) ولثقة العملاء.
// اسم الشركة والبريد من إعدادات الشركة.
// ======================================================

const LAST_UPDATED = '1 كانون الأول 2026'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold text-fg">{title}</h2>
      <div className="space-y-3 text-fg-muted leading-loose">{children}</div>
    </section>
  )
}

function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc ps-6 space-y-1.5">
      {items.map((item, i) => <li key={i}>{item}</li>)}
    </ul>
  )
}

export default function Privacy() {
  const company = useCompany()
  const name = company.name

  return (
    <>
      <SitePageHeader
        title="سياسة الخصوصية"
        description={`كيف يجمع موقع ${name} بياناتك ويستخدمها ويحميها.`}
      >
        <p className="mt-3 text-sm text-fg-muted">آخر تحديث: <span className="nums">{LAST_UPDATED}</span></p>
      </SitePageHeader>

      <div className="site-container py-8 sm:py-12">
        <article className="max-w-3xl space-y-10">
          <Section title="البيانات التي نجمعها">
            <p>نجمع فقط ما نحتاجه لخدمتك:</p>
            <List items={[
              <><strong className="text-fg">بيانات الحساب:</strong> الاسم والبريد الإلكتروني ورقم الهاتف (اختياري) عند إنشاء حساب.</>,
              <><strong className="text-fg">عند الدخول بحساب Google:</strong> نستلم من Google اسمك وبريدك الإلكتروني وصورة ملفك الشخصي فقط. لا نطّلع على كلمة مرور Google ولا على أي بيانات أخرى في حسابك.</>,
              <><strong className="text-fg">بيانات الطلبات:</strong> المنتجات والكميات وعنوان التوصيل والمحافظة ورقم الهاتف والملاحظات التي تكتبها.</>,
              <><strong className="text-fg">حسابات الطاقة:</strong> الأجهزة والأحمال التي تدخلها في حاسبة الطاقة إن اخترت حفظها.</>,
            ]} />
          </Section>

          <Section title="كيف نستخدم بياناتك">
            <List items={[
              'تسجيل دخولك وحماية حسابك.',
              'تجهيز طلباتك وتوصيلها والتواصل معك بشأنها.',
              'إعداد عروض الأسعار ومتابعة التركيب والصيانة والضمان.',
              'الرد على استفساراتك.',
            ]} />
            <p>لا نستخدم بياناتك للإعلانات، ولا نبيعها أو نؤجرها لأي جهة.</p>
          </Section>

          <Section title="بيانات Google">
            <p>
              استخدامنا للمعلومات التي نستلمها من واجهات Google ونقلها إلى أي تطبيق آخر يلتزم بـ
              {' '}
              <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer" className="font-bold text-primary-600 hover:underline">
                سياسة بيانات مستخدمي خدمات Google API
              </a>
              ، بما فيها متطلبات الاستخدام المحدود (Limited Use).
              نستخدم الاسم والبريد والصورة لإنشاء حسابك وتسجيل دخولك فقط، ولا نشاركها مع أي طرف ثالث.
            </p>
          </Section>

          <Section title="مع من نشارك البيانات">
            <List items={[
              'فريق الشركة المخوَّل فقط، وكلٌّ حسب عمله (المبيعات للطلبات، الفنيون للصيانة...).',
              'شركة التوصيل أو الفني المكلَّف: الاسم والهاتف والعنوان اللازمة لإتمام الطلب أو التركيب.',
              'مزوّد الاستضافة وقاعدة البيانات (Supabase) الذي يخزّن البيانات نيابةً عنا.',
              'الجهات الرسمية إذا طلب القانون ذلك.',
            ]} />
          </Section>

          <Section title="التخزين والحماية">
            <p>
              تُخزَّن البيانات في قاعدة بيانات مشفّرة الاتصال، وكل جدول محمي بصلاحيات تمنع أي مستخدم من رؤية بيانات غيره.
              تبقى بياناتك ما دام حسابك قائماً أو ما دامت لازمة للضمان والسجلات المحاسبية.
            </p>
          </Section>

          <Section title="التخزين في المتصفح">
            <p>
              نستخدم التخزين المحلي في متصفحك لحفظ جلسة الدخول وسلة التسوق والوضع الليلي/النهاري فقط.
              لا نستخدم ملفات تتبّع إعلانية.
            </p>
          </Section>

          <Section title="حقوقك">
            <List items={[
              'الاطلاع على بياناتك وتعديلها من صفحة حسابك.',
              'طلب حذف حسابك وبياناتك، ونحذفها خلال 30 يوماً إلا ما يلزمنا القانون بحفظه من سجلات الفواتير.',
              'إلغاء ربط حساب Google من إعدادات حسابك في Google في أي وقت.',
            ]} />
          </Section>

          <Section title="التواصل">
            <p>
              لأي سؤال عن الخصوصية أو لطلب حذف بياناتك:
              {' '}
              {company.email
                ? <a href={`mailto:${company.email}`} dir="ltr" className="font-bold text-primary-600 hover:underline">{company.email}</a>
                : <Link to="/contact" className="font-bold text-primary-600 hover:underline">صفحة التواصل</Link>}
            </p>
            <p>قد نحدّث هذه السياسة، ويظهر تاريخ آخر تحديث أعلى الصفحة.</p>
          </Section>
        </article>
      </div>
    </>
  )
}
