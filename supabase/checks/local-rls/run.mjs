import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// جذر المستودع — يعمل أياً كان مكان تشغيل الأمر
const REPO = fileURLToPath(new URL('../../../', import.meta.url)).replace(/\/$/, '')
const file = p => readFileSync(`${REPO}/${p}`, 'utf8')
const db = new PGlite()

let pass = 0, fail = 0
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`✅ ${name}`) }
  else { fail++; console.log(`❌ ${name} ${extra}`) }
}

async function asRole(role, uid, fn) {
  await db.exec(`SET ROLE ${role};`)
  await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ''])
  try { return await fn() } finally { await db.exec('RESET ROLE;') }
}

async function denied(label, run) {
  try { await run(); ok(label, false, '(لم يُرفض!)') }
  catch (e) { ok(label, /permission denied|row-level security/i.test(e.message), `(${e.message.slice(0, 90)})`) }
}
async function allowed(label, run) {
  try { await run(); ok(label, true) }
  catch (e) { ok(label, false, `(${e.message.slice(0, 120)})`) }
}

async function fingerprint() {
  const r = await db.query(`
    SELECT md5(string_agg(x, '|' ORDER BY x)) AS fp FROM (
      SELECT n.nspname||'.'||c.relname||':'||c.relkind::text AS x
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname IN ('public','auth','storage')
      UNION ALL
      SELECT 'pol:'||schemaname||'.'||tablename||'.'||policyname FROM pg_policies
       WHERE schemaname IN ('public','auth')
      UNION ALL
      SELECT 'fn:'||n.nspname||'.'||p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname IN ('public','auth','storage')
    ) t`)
  return r.rows[0].fp
}

// ---------- 1) البنية المشتركة المصغّرة ----------
await db.exec(readFileSync(new URL('./bootstrap.sql', import.meta.url), 'utf8'))

const ORG = '11111111-1111-1111-1111-111111111111'
const OTHER_ORG = '22222222-2222-2222-2222-222222222222'
const ADMIN = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const CUSTOMER = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
const OTHER_ADMIN = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'

await db.query(`INSERT INTO public.organizations(id,name) VALUES ($1,'Shams Pro'),($2,'تطبيق آخر')`, [ORG, OTHER_ORG])
await db.query(`INSERT INTO public.profiles(id,email,full_name) VALUES ($1,'a@x.co','المدير'),($2,'c@x.co','عميل'),($3,'b@x.co','مدير آخر')`, [ADMIN, CUSTOMER, OTHER_ADMIN])
await db.query(`INSERT INTO public.organization_members VALUES ($1,$2,'owner'),($3,$4,'owner'),($1,$5,'member')`, [ORG, ADMIN, OTHER_ORG, OTHER_ADMIN, CUSTOMER])

// ---------- 2) الترحيلان 1 و2 (الوضع الحالي للقاعدة) ----------
await db.exec(file('supabase/migrations/20260711000001_solar_energy_syria_schema.sql'))
await db.exec(file('supabase/migrations/20260711000002_solar_energy_syria_rls.sql'))
const before = await fingerprint()

// ---------- 3) ترحيلا R4 ----------
await allowed('الترحيل 3 (company_settings) يُطبَّق بلا أخطاء',
  () => db.exec(file('supabase/migrations/20260711000003_company_settings.sql')))
await allowed('الترحيل 4 (bucket الهوية) يُطبَّق بلا أخطاء',
  () => db.exec(file('supabase/migrations/20260711000004_branding_storage.sql')))
await allowed('إعادة تطبيق الترحيلين (idempotent)', async () => {
  await db.exec(file('supabase/migrations/20260711000003_company_settings.sql'))
  await db.exec(file('supabase/migrations/20260711000004_branding_storage.sql'))
})

const after = await fingerprint()
ok('لا كائنات جديدة في public/auth (البصمة متطابقة)', before === after, `(${before} → ${after})`)

const otherPolicy = await db.query(`SELECT count(*)::int c FROM pg_policies WHERE schemaname='storage' AND policyname='other_app_xrays'`)
ok('سياسة bucket التطبيق الآخر سليمة', otherPolicy.rows[0].c === 1)
const ourPolicies = await db.query(`SELECT count(*)::int c FROM pg_policies WHERE schemaname='storage' AND policyname LIKE 'shams\\_pro\\_branding\\_%'`)
ok('أربع سياسات للمشروع على storage.objects', ourPolicies.rows[0].c === 4, `(${ourPolicies.rows[0].c})`)
const bucket = await db.query(`SELECT public, file_size_limit FROM storage.buckets WHERE id='shams-pro-branding'`)
ok('bucket عام بحد ١ ميغابايت', bucket.rows[0]?.public === true && Number(bucket.rows[0]?.file_size_limit) === 1048576)

// ---------- 4) سياسات RLS على company_settings ----------
await asRole('anon', null, async () => {
  const r = await db.query('SELECT count(*)::int c FROM solar_energy_syria.company_settings')
  ok('الزائر يقرأ الإعدادات (الموقع العام)', r.rows[0].c === 0)
})
await denied('الزائر لا يستطيع الكتابة', () => asRole('anon', null, () =>
  db.query(`INSERT INTO solar_energy_syria.company_settings(organization_id,name) VALUES ($1,'اختراق')`, [ORG])))

await denied('العميل (عضو عادي) لا يستطيع الكتابة', () => asRole('authenticated', CUSTOMER, () =>
  db.query(`INSERT INTO solar_energy_syria.company_settings(organization_id,name) VALUES ($1,'عميل')`, [ORG])))

await allowed('المدير ينشئ صف إعدادات مؤسسته', () => asRole('authenticated', ADMIN, () =>
  db.query(`INSERT INTO solar_energy_syria.company_settings(organization_id,name,primary_color) VALUES ($1,'شمس حلب','#1E5B45')`, [ORG])))

await allowed('المدير يعدّل إعداداته', () => asRole('authenticated', ADMIN, () =>
  db.query(`UPDATE solar_energy_syria.company_settings SET name='شمس دمشق' WHERE organization_id=$1`, [ORG])))

await asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`SELECT name, updated_at > created_at - interval '1 second' AS touched FROM solar_energy_syria.company_settings WHERE organization_id=$1`, [ORG])
  ok('Trigger updated_at يعمل والقيمة محفوظة', r.rows[0].name === 'شمس دمشق' && r.rows[0].touched === true)
})

// RLS تُخفي الصفوف: التعديل والحذف لا يرميان خطأً بل لا يصيبان أي صف
await asRole('authenticated', OTHER_ADMIN, async () => {
  const seen = await db.query(`SELECT count(*)::int c FROM solar_energy_syria.company_settings WHERE organization_id=$1`, [ORG])
  const upd = await db.query(`UPDATE solar_energy_syria.company_settings SET name='اختراق' WHERE organization_id=$1`, [ORG])
  const del = await db.query(`DELETE FROM solar_energy_syria.company_settings WHERE organization_id=$1`, [ORG])
  ok('مدير مؤسسة أخرى: يقرأ (بيانات عامة) ولا يعدّل ولا يحذف',
    seen.rows[0].c === 1 && upd.affectedRows === 0 && del.affectedRows === 0,
    JSON.stringify({ seen: seen.rows[0].c, upd: upd.affectedRows, del: del.affectedRows }))
})
await denied('لا يمكن إنشاء صف باسم مؤسسة أخرى', () => asRole('authenticated', ADMIN, () =>
  db.query(`INSERT INTO solar_energy_syria.company_settings(organization_id,name) VALUES ($1,'تسلل')`, [OTHER_ORG])))

await asRole('anon', null, async () => {
  const r = await db.query(`SELECT name FROM solar_energy_syria.company_settings WHERE organization_id=$1`, [ORG])
  ok('الزائر يرى ما حفظه المدير (الهوية تظهر في الموقع)', r.rows[0]?.name === 'شمس دمشق')
})

// صف واحد لكل مؤسسة (المفتاح الأساسي organization_id)
try {
  await asRole('authenticated', ADMIN, () =>
    db.query(`INSERT INTO solar_energy_syria.company_settings(organization_id,name) VALUES ($1,'مكرر')`, [ORG]))
  ok('لا صف ثانٍ لنفس المؤسسة', false, '(قُبل!)')
} catch (e) { ok('لا صف ثانٍ لنفس المؤسسة', /duplicate key/i.test(e.message), `(${e.message.slice(0, 60)})`) }

// ---------- 5) القيود ----------
for (const [label, q, params] of [
  ['قيد صيغة اللون يرفض نصاً', `UPDATE solar_energy_syria.company_settings SET primary_color='أخضر' WHERE organization_id=$1`, [ORG]],
  ['قيد jsonb يرفض نوعاً خاطئاً للحلول', `UPDATE solar_energy_syria.company_settings SET solutions='{}'::jsonb WHERE organization_id=$1`, [ORG]],
]) {
  try { await asRole('authenticated', ADMIN, () => db.query(q, params)); ok(label, false, '(قُبل!)') }
  catch (e) { ok(label, /check constraint|violates/i.test(e.message), `(${e.message.slice(0, 80)})`) }
}

// ---------- 6) دالة مسار الشعار وسياسات التخزين ----------
await asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`SELECT
      solar_energy_syria.can_manage_branding($1||'/logo.png') AS own,
      solar_energy_syria.can_manage_branding($2||'/logo.png') AS other,
      solar_energy_syria.can_manage_branding('logo.png') AS no_folder,
      solar_energy_syria.can_manage_branding('ليس-uuid/logo.png') AS bad_uuid,
      solar_energy_syria.can_manage_branding(NULL) AS null_name`, [ORG, OTHER_ORG])
  const x = r.rows[0]
  ok('can_manage_branding: مسار مؤسسته فقط', x.own === true && x.other === false && x.no_folder === false && x.bad_uuid === false && x.null_name === false)
})

await allowed('المدير يرفع شعاراً في مجلد مؤسسته', () => asRole('authenticated', ADMIN, () =>
  db.query(`INSERT INTO storage.objects(bucket_id,name) VALUES ('shams-pro-branding', $1||'/logo.png')`, [ORG])))
await denied('المدير لا يرفع في مجلد مؤسسة أخرى', () => asRole('authenticated', ADMIN, () =>
  db.query(`INSERT INTO storage.objects(bucket_id,name) VALUES ('shams-pro-branding', $1||'/logo.png')`, [OTHER_ORG])))
await denied('العميل لا يرفع شعاراً', () => asRole('authenticated', CUSTOMER, () =>
  db.query(`INSERT INTO storage.objects(bucket_id,name) VALUES ('shams-pro-branding', $1||'/hack.png')`, [ORG])))
// bucket تطبيق آخر بلا سياسات: سياساتنا لا تمنحه أي وصول
await denied('سياساتنا لا تفتح bucket تطبيق آخر', () => asRole('authenticated', ADMIN, () =>
  db.query(`INSERT INTO storage.objects(bucket_id,name) VALUES ('media', $1||'/scan.png')`, [ORG])))
await asRole('anon', null, async () => {
  const r = await db.query(`SELECT count(*)::int c FROM storage.objects WHERE bucket_id='shams-pro-branding'`)
  ok('الشعار مقروء للزوار (bucket عام)', r.rows[0].c === 1)
})

// ---------- 7) التراجع ----------
await db.query(`DELETE FROM storage.objects WHERE bucket_id='shams-pro-branding'`)
await allowed('سكربتا التراجع يعملان', async () => {
  await db.exec(file('supabase/rollback/20260711_branding_storage_down.sql'))
  await db.exec(file('supabase/rollback/20260711_company_settings_down.sql'))
})
const left = await db.query(`
  SELECT (SELECT count(*)::int FROM information_schema.tables WHERE table_schema='solar_energy_syria' AND table_name='company_settings') AS tbl,
         (SELECT count(*)::int FROM storage.buckets WHERE id='shams-pro-branding') AS bucket,
         (SELECT count(*)::int FROM pg_policies WHERE schemaname='storage' AND policyname LIKE 'shams%') AS pol,
         (SELECT count(*)::int FROM information_schema.tables WHERE table_schema='solar_energy_syria' AND table_name='products') AS products,
         (SELECT count(*)::int FROM storage.buckets WHERE id IN ('x-rays','media')) AS other_bucket,
         (SELECT count(*)::int FROM information_schema.tables WHERE table_schema='public') AS public_tables`)
const l = left.rows[0]
ok('التراجع يحذف الجدول والـ bucket والسياسات', l.tbl === 0 && l.bucket === 0 && l.pol === 0, JSON.stringify(l))
ok('جداول المشروع السابقة والمشتركة سليمة بعد التراجع', l.products === 1 && l.other_bucket === 2 && l.public_tables === 4, JSON.stringify(l))
ok('بصمة public/auth بعد التراجع كما كانت', (await fingerprint()) === before)

console.log(`\nالنتيجة: ${pass} ناجح · ${fail} فاشل`)
process.exit(fail ? 1 : 0)
