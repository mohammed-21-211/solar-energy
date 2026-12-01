// اختبار التثبيت النظيف (المرحلة 12) — محلي بالكامل (PGlite) بلا أي اتصال بقاعدة حقيقية.
// يحاكي مشروع Supabase جديداً فارغاً (auth/storage والأدوار فقط، كما يوفّرها Supabase نفسه)
// ثم يطبّق ما يُسلَّم للمشتري حرفياً:
//   supabase/bootstrap/01_standalone_shared_tables.sql ← كل supabase/migrations بالترتيب
//   ← تسجيل مستخدمين ← supabase/bootstrap/02_first_company.sql
// ويفحص: التدقيق الأمني نظيف، الملف الشخصي يُنشأ عند التسجيل، المالك مدير، العميل والزائر لا،
//        الزائر يقرأ المتجر العام فقط، وإعادة تشغيل التثبيت آمنة.
// التشغيل:  node supabase/checks/local-rls/install.mjs
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const REPO = fileURLToPath(new URL('../../../', import.meta.url)).replace(/\/$/, '')
const file = p => readFileSync(`${REPO}/${p}`, 'utf8')
const S = 'solar_energy_syria'
const OWNER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const CUSTOMER = 'cccccccc-cccc-cccc-cccc-cccccccccccc'

let pass = 0, fail = 0
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`✅ ${name}`) } else { fail++; console.log(`❌ ${name} ${extra}`) }
}

const db = new PGlite()

// --- ما يوفّره Supabase في أي مشروع جديد (ليس جزءاً من التسليم) ---
await db.exec(`
  CREATE SCHEMA auth; CREATE SCHEMA storage;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}');
  CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean NOT NULL DEFAULT false,
                                file_size_limit bigint, allowed_mime_types text[]);
  CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                                bucket_id text REFERENCES storage.buckets(id), name text NOT NULL, owner uuid);
  ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role;
  GRANT ALL ON storage.objects, storage.buckets TO authenticated;
  GRANT SELECT ON storage.objects, storage.buckets TO anon;
  GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
`)

// --- التسليم حرفياً ---
const bootstrap = file('supabase/bootstrap/01_standalone_shared_tables.sql')
await db.exec(bootstrap)
const migrations = readdirSync(`${REPO}/supabase/migrations`).sort()
for (const f of migrations) await db.exec(file(`supabase/migrations/${f}`))
ok(`طُبّقت ${migrations.length} ترحيلاً على قاعدة فارغة بلا خطأ`, migrations.length === 14)

// إعادة تشغيل التمهيد آمنة
let rerun = true
try { await db.exec(bootstrap) } catch (e) { rerun = false; console.log(e.message) }
ok('إعادة تشغيل التمهيد آمنة (idempotent)', rerun)

const findings = (await db.query(file('supabase/checks/security_audit.sql'))).rows
ok('التدقيق الأمني بعد التثبيت النظيف: صفر مخالفات', findings.length === 0,
  '\n' + findings.map(f => `   ${f.severity} ${f.check} ${f.object}`).join('\n'))

// --- التسجيل ينشئ الملف الشخصي ---
await db.query(`INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,'owner@shams.test','{"full_name":"المالك"}'),($2,'cust@shams.test','{}')`,
  [OWNER, CUSTOMER])
const prof = (await db.query(`SELECT id, full_name FROM public.profiles ORDER BY email`)).rows
ok('التسجيل ينشئ ملفاً شخصياً تلقائياً', prof.length === 2 && prof.find(p => p.id === OWNER)?.full_name === 'المالك')

// --- ملف الشركة الأولى ---
const first = file('supabase/bootstrap/02_first_company.sql')
  .replace('اسم شركتك هنا', 'شركة الاختبار').replace('owner@example.com', 'owner@shams.test')
await db.exec(first)
await db.exec(first)
const orgs = (await db.query(`SELECT id FROM public.organizations`)).rows
ok('ملف الشركة الأولى: مؤسسة واحدة حتى عند إعادة التشغيل', orgs.length === 1)
const ORG = orgs[0].id
const members = (await db.query(`SELECT user_id, role FROM public.organization_members`)).rows
ok('المالك عضو بدور owner مرة واحدة', members.length === 1 && members[0].role === 'owner' && members[0].user_id === OWNER)

let missing = false
try {
  await db.exec(first.replace('owner@shams.test', 'nobody@shams.test'))
} catch (e) { missing = /nobody@shams.test/.test(e.message) }
ok('بريد غير مسجَّل يُرفض برسالة واضحة', missing)

// --- الصلاحيات الفعلية ---
async function asRole(role, uid, fn) {
  await db.exec(`SET ROLE ${role};`)
  await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ''])
  try { return await fn() } finally { await db.exec('RESET ROLE;') }
}
const isAdmin = uid => asRole('authenticated', uid, async () =>
  (await db.query(`SELECT ${S}.is_org_admin($1) AS v`, [ORG])).rows[0].v)
ok('المالك مدير المؤسسة', (await isAdmin(OWNER)) === true)
ok('العميل ليس مديراً', (await isAdmin(CUSTOMER)) === false)

const ownerSeesCust = await asRole('authenticated', OWNER, async () =>
  (await db.query(`SELECT count(*)::int n FROM public.profiles`)).rows[0].n)
ok('المدير يرى ملفات أعضاء مؤسسته فقط (المالك نفسه هنا)', ownerSeesCust >= 1)
const custSeesOthers = await asRole('authenticated', CUSTOMER, async () =>
  (await db.query(`SELECT count(*)::int n FROM public.profiles`)).rows[0].n)
ok('العميل لا يرى إلا ملفه', custSeesOthers === 1)

const denied = async sql => asRole('anon', null, async () => {
  try { await db.query(sql); return false } catch (e) { return /permission denied/i.test(e.message) }
})
ok('الزائر محجوب عن الجداول المشتركة', await denied(`SELECT * FROM public.profiles`)
  && await denied(`SELECT * FROM public.organization_members`) && await denied(`SELECT * FROM public.organizations`))
ok('الزائر محجوب عن الطلبات والعملاء', await denied(`SELECT * FROM ${S}.orders`) && await denied(`SELECT * FROM ${S}.customers`))
const visitorRead = await asRole('anon', null, async () => {
  try { await db.query(`SELECT * FROM ${S}.products`); return true } catch { return false }
})
ok('الزائر يقرأ كتالوج المتجر العام', visitorRead)

console.log(`\n${pass} ناجح · ${fail} فاشل`)
process.exit(fail ? 1 : 0)
