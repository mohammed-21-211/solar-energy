// اختبار الترحيل 14 (إشعارات لوحة التحكم) — محلي بالكامل (PGlite) بلا أي اتصال بالقاعدة المشتركة.
// التشغيل:  node supabase/checks/local-rls/notifications.mjs
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const REPO = fileURLToPath(new URL('../../../', import.meta.url)).replace(/\/$/, '')
const file = p => readFileSync(`${REPO}/${p}`, 'utf8')
const S = 'solar_energy_syria'
const ORG = '11111111-1111-1111-1111-111111111111'
const OTHER_ORG = '22222222-2222-2222-2222-222222222222'
const ADMIN = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const OTHER_ADMIN = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
const CUSTOMER = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
const TECH = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'
const SALES = 'ffffffff-ffff-ffff-ffff-ffffffffffff'

let pass = 0, fail = 0
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`✅ ${name}`) } else { fail++; console.log(`❌ ${name} ${extra}`) }
}

const db = new PGlite()
await db.exec(file('supabase/checks/local-rls/bootstrap.sql'))
await db.query(`INSERT INTO public.organizations(id,name) VALUES ($1,'Shams Pro'),($2,'تطبيق آخر')`, [ORG, OTHER_ORG])
await db.query(`INSERT INTO public.profiles(id,email,full_name) VALUES
  ($1,'a@x.co','المدير'),($2,'b@x.co','مدير آخر'),($3,'c@x.co','عميل المتجر'),($4,'t@x.co','فني'),($5,'s@x.co','مبيعات')`,
  [ADMIN, OTHER_ADMIN, CUSTOMER, TECH, SALES])
await db.query(`INSERT INTO public.organization_members VALUES ($1,$2,'owner'),($3,$4,'owner'),($1,$5,'member'),($1,$6,'member'),($1,$7,'member')`,
  [ORG, ADMIN, OTHER_ORG, OTHER_ADMIN, CUSTOMER, TECH, SALES])
for (const f of readdirSync(`${REPO}/supabase/migrations`).sort()) await db.exec(file(`supabase/migrations/${f}`))
await db.query(`INSERT INTO ${S}.staff_roles(organization_id,user_id,role) VALUES ($1,$2,'technician'),($1,$3,'sales')`, [ORG, TECH, SALES])

async function as(uid, sql, params = []) {
  await db.exec(`SET ROLE ${uid ? 'authenticated' : 'anon'};`)
  await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ''])
  try { return (await db.query(sql, params)).rows } finally { await db.exec('RESET ROLE;') }
}
const fails = async (uid, sql, params = []) => { try { await as(uid, sql, params); return false } catch { return true } }

// منتج للبيع
const P = (await db.query(`INSERT INTO ${S}.products (organization_id,name,price,category,stock_quantity,status)
  VALUES ($1,'لوح 550W',1500000,'panel',10,'active') RETURNING id`, [ORG])).rows[0].id

// ---------- طلب من المتجر يولّد إشعاراً ----------
const [{ id: ORDER }] = await as(CUSTOMER, `SELECT ${S}.place_order($1,$2::jsonb,'دمشق — المزة','0944123456','') AS id`,
  [ORG, JSON.stringify([{ product_id: P, quantity: 2 }])])
const all = (await db.query(`SELECT * FROM ${S}.notifications`)).rows
ok('طلب المتجر يولّد إشعاراً واحداً', all.length === 1)
const n = all[0]
ok('الإشعار من نوع new_order وقسم sales للمؤسسة نفسها', n?.kind === 'new_order' && n?.area === 'sales' && n?.organization_id === ORG)
ok('رابط الإشعار يشير إلى صفحة الطلب', n?.link === `/admin/orders/${ORDER}` && n?.entity_id === ORDER)
ok('بيانات الإشعار: الرقم والاسم والمبلغ', /^S-\d{4}-\d{4}$/.test(n?.data?.order_number) &&
  n?.data?.customer_name === 'عميل المتجر' && Number(n?.data?.total) === 3000000 && n?.data?.currency === 'SYP')
ok('العنوان يحمل رقم الطلب', n?.title === `طلب جديد ${n?.data?.order_number}`)

// ---------- الطلب اليدوي لا يولّد إشعاراً ----------
await as(ADMIN, `SELECT ${S}.create_sale($1,$2::jsonb)`, [ORG, JSON.stringify({
  recipient_name: 'زبون المحل', currency: 'SYP', items: [{ name: 'خدمة تركيب', quantity: 1, unit_price: 100000, unit: 'خدمة' }],
})]).catch(e => console.log('   (create_sale:', e.message, ')'))
const manualCount = (await db.query(`SELECT count(*)::int c FROM ${S}.orders WHERE channel='manual'`)).rows[0].c
ok('أمر البيع اليدوي أُنشئ ولم يولّد إشعاراً', manualCount === 1 &&
  (await db.query(`SELECT count(*)::int c FROM ${S}.notifications`)).rows[0].c === 1)

// ---------- من يرى الإشعار ----------
ok('المدير يرى الإشعار', (await as(ADMIN, `SELECT id FROM ${S}.notifications`)).length === 1)
ok('موظف المبيعات يرى الإشعار', (await as(SALES, `SELECT id FROM ${S}.notifications`)).length === 1)
ok('الفني (بلا قسم المبيعات) لا يرى الإشعار', (await as(TECH, `SELECT id FROM ${S}.notifications`)).length === 0)
ok('العميل لا يرى الإشعار', (await as(CUSTOMER, `SELECT id FROM ${S}.notifications`)).length === 0)
ok('مدير مؤسسة أخرى لا يرى الإشعار', (await as(OTHER_ADMIN, `SELECT id FROM ${S}.notifications`)).length === 0)
ok('الزائر محجوب عن جدول الإشعارات', await fails(null, `SELECT id FROM ${S}.notifications`))

// ---------- لا كتابة مباشرة ----------
ok('المدير لا يُدرج إشعاراً مباشرة', await fails(ADMIN, `INSERT INTO ${S}.notifications(organization_id,kind,area,title) VALUES ($1,'new_order','sales','مزيّف')`, [ORG]))
ok('المدير لا يعدّل إشعاراً', await fails(ADMIN, `UPDATE ${S}.notifications SET title='x'`))
ok('المدير لا يحذف إشعاراً', await fails(ADMIN, `DELETE FROM ${S}.notifications`))
ok('لا إدراج مباشر في notification_reads', await fails(ADMIN, `INSERT INTO ${S}.notification_reads(notification_id,user_id) VALUES ($1,$2)`, [n.id, ADMIN]))

// ---------- العدّاد والقراءة ----------
const count = async uid => (await as(uid, `SELECT ${S}.notifications_unread_count($1) AS c`, [ORG]))[0].c
ok('عدّاد غير المقروء للمدير = 1', await count(ADMIN) === 1)
ok('عدّاد الفني = 0', await count(TECH) === 0)
ok('الزائر لا يستدعي العدّاد', await fails(null, `SELECT ${S}.notifications_unread_count($1)`, [ORG]))

ok('الفني لا يعلّم إشعاراً لا يراه', (await as(TECH, `SELECT ${S}.mark_notifications_read($1::uuid[]) AS c`, [[n.id]]))[0].c === 0)
ok('المدير يعلّم الإشعار مقروءاً', (await as(ADMIN, `SELECT ${S}.mark_notifications_read($1::uuid[]) AS c`, [[n.id]]))[0].c === 1)
ok('التعليم مرتين لا يكرّر الصف', (await as(ADMIN, `SELECT ${S}.mark_notifications_read($1::uuid[]) AS c`, [[n.id]]))[0].c === 0)
ok('عدّاد المدير صار 0', await count(ADMIN) === 0)
ok('القراءة لكل مستخدم: عدّاد المبيعات ما زال 1', await count(SALES) === 1)
ok('المستخدم يرى صفوف قراءته فقط', (await as(SALES, `SELECT * FROM ${S}.notification_reads`)).length === 0 &&
  (await as(ADMIN, `SELECT * FROM ${S}.notification_reads`)).length === 1)

// طلب ثانٍ ثم «تعليم الكل»
await as(CUSTOMER, `SELECT ${S}.place_order($1,$2::jsonb,'حلب — الفرقان','0944123456','')`,
  [ORG, JSON.stringify([{ product_id: P, quantity: 1 }])])
ok('طلب ثانٍ: عدّاد المبيعات = 2', await count(SALES) === 2)
ok('تعليم الكل للمبيعات يعلّم 2', (await as(SALES, `SELECT ${S}.mark_all_notifications_read($1) AS c`, [ORG]))[0].c === 2)
ok('عدّاد المبيعات صار 0 وعدّاد المدير 1', await count(SALES) === 0 && await count(ADMIN) === 1)
ok('تعليم الكل لمؤسسة أخرى لا يعلّم شيئاً', (await as(OTHER_ADMIN, `SELECT ${S}.mark_all_notifications_read($1) AS c`, [ORG]))[0].c === 0)
ok('الزائر لا يعلّم', await fails(null, `SELECT ${S}.mark_all_notifications_read($1)`, [ORG]))

// ---------- التنظيف التلقائي ----------
await db.query(`UPDATE ${S}.notifications SET created_at = now() - interval '200 days' WHERE id=$1`, [n.id])
await as(CUSTOMER, `SELECT ${S}.place_order($1,$2::jsonb,'حمص — الوعر','0944123456','')`,
  [ORG, JSON.stringify([{ product_id: P, quantity: 1 }])])
const ids = (await db.query(`SELECT id FROM ${S}.notifications`)).rows.map(r => r.id)
ok('الإشعار الأقدم من 180 يوماً يُحذف مع قراءاته', !ids.includes(n.id) && ids.length === 2 &&
  (await db.query(`SELECT count(*)::int c FROM ${S}.notification_reads WHERE notification_id=$1`, [n.id])).rows[0].c === 0)

// ---------- التدقيق الأمني بعد الترحيل 14 ----------
const findings = (await db.query(file('supabase/checks/security_audit.sql'))).rows
ok('التدقيق الأمني: صفر مخالفات بعد الترحيل 14', findings.length === 0,
  '\n' + findings.map(f => `   ${f.severity} ${f.check} ${f.object}`).join('\n'))

// ---------- التراجع ----------
await db.exec(file('supabase/rollback/20260711_notifications_down.sql'))
const left = (await db.query(`SELECT count(*)::int c FROM pg_class c JOIN pg_namespace s ON s.oid=c.relnamespace
  WHERE s.nspname=$1 AND c.relname LIKE 'notification%'`, [S])).rows[0].c
ok('التراجع يحذف الجداول والدوال والـ Trigger', left === 0 &&
  (await db.query(`SELECT count(*)::int c FROM pg_trigger WHERE tgname='orders_notify_new'`)).rows[0].c === 0)
await as(CUSTOMER, `SELECT ${S}.place_order($1,$2::jsonb,'دمشق — المزة','0944123456','')`,
  [ORG, JSON.stringify([{ product_id: P, quantity: 1 }])])
ok('الطلب من المتجر يعمل بعد التراجع', true)

console.log(`\n${pass} نجح، ${fail} فشل`)
process.exit(fail ? 1 : 0)
