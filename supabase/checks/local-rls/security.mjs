// اختبار أمان المرحلة 11 — محلي بالكامل (PGlite) بلا أي اتصال بالقاعدة المشتركة.
//   1) تطبيق كل الترحيلات ثم تشغيل supabase/checks/security_audit.sql (يجب ألا يعيد أي صف)
//   2) فحص صلاحيات الزائر/الغريب على كل جدول ودالة في المخطط (مصفوفة آلية)
//   3) نسخ احتياطي منطقي لكل الجداول ثم استعادة في قاعدة جديدة ومقارنة المحتوى
//   4) إعادة تشغيل التدقيق بعد الاستعادة
// التشغيل:  node supabase/checks/local-rls/security.mjs
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const REPO = fileURLToPath(new URL('../../../', import.meta.url)).replace(/\/$/, '')
const file = p => readFileSync(`${REPO}/${p}`, 'utf8')
const S = 'solar_energy_syria'
const ORG = '11111111-1111-1111-1111-111111111111'
const OTHER_ORG = '22222222-2222-2222-2222-222222222222'
const ADMIN = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const CUSTOMER = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
const OTHER_ADMIN = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
const STRANGER = 'dddddddd-dddd-dddd-dddd-dddddddddddd'
const PUBLIC_TABLES = ['products', 'product_categories', 'product_brands', 'company_settings']

let pass = 0, fail = 0
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`✅ ${name}`) } else { fail++; console.log(`❌ ${name} ${extra}`) }
}

async function newDb() {
  const db = new PGlite()
  await db.exec(file('supabase/checks/local-rls/bootstrap.sql'))
  await db.query(`INSERT INTO public.organizations(id,name) VALUES ($1,'Shams Pro'),($2,'تطبيق آخر')`, [ORG, OTHER_ORG])
  await db.query(`INSERT INTO public.profiles(id,email,full_name) VALUES ($1,'a@x.co','المدير'),($2,'c@x.co','عميل'),($3,'b@x.co','مدير آخر'),($4,'d@x.co','غريب')`,
    [ADMIN, CUSTOMER, OTHER_ADMIN, STRANGER])
  await db.query(`INSERT INTO public.organization_members VALUES ($1,$2,'owner'),($3,$4,'owner'),($1,$5,'member')`,
    [ORG, ADMIN, OTHER_ORG, OTHER_ADMIN, CUSTOMER])
  for (const f of readdirSync(`${REPO}/supabase/migrations`).sort()) await db.exec(file(`supabase/migrations/${f}`))
  return db
}
async function asRole(db, role, uid, fn) {
  await db.exec(`SET ROLE ${role};`)
  await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ''])
  try { return await fn() } finally { await db.exec('RESET ROLE;') }
}
const denies = async (db, role, uid, sql) =>
  asRole(db, role, uid, async () => {
    try { await db.query(sql); return false } catch (e) { return /permission denied/i.test(e.message) }
  })
const audit = async db => (await db.query(file('supabase/checks/security_audit.sql'))).rows

// ---------- 1) التدقيق الآلي ----------
const db = await newDb()
const findings = await audit(db)
ok('التدقيق الآلي بعد الترحيلات 1–13: صفر مخالفات (أخطاء وتحذيرات)', findings.length === 0,
  '\n' + findings.map(f => `   ${f.severity} ${f.check} ${f.object}`).join('\n'))

// التدقيق نفسه يكشف المخالفات فعلاً (حارس على الحارس): نفتعل ثلاث مخالفات ونتأكد من ظهورها
await db.exec(`
  CREATE TABLE ${S}._probe (id int, organization_id uuid);
  GRANT SELECT ON ${S}._probe TO anon;
  CREATE FUNCTION ${S}._probe_fn() RETURNS int LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$;`)
const probe = (await audit(db)).map(r => r.check)
for (const c of ['rls_disabled', 'anon_table_grant', 'definer_no_search_path', 'definer_public_exec', 'org_id_no_index'])
  ok(`التدقيق يكشف المخالفة المفتعلة: ${c}`, probe.includes(c))
await db.exec(`DROP TABLE ${S}._probe; DROP FUNCTION ${S}._probe_fn();`)
ok('زوال المخالفات بعد حذف الاختبارات', (await audit(db)).length === 0)

// ---------- 2) مصفوفة الصلاحيات ----------
const rels = (await db.query(`
  SELECT c.relname, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname=$1 AND c.relkind IN ('r','p','v') ORDER BY 1`, [S])).rows
let anonOpen = [], anonBlocked = 0
for (const r of rels) {
  const blocked = await denies(db, 'anon', null, `SELECT 1 FROM ${S}."${r.relname}" LIMIT 1`)
  if (PUBLIC_TABLES.includes(r.relname)) { if (blocked) anonOpen.push(`${r.relname} (يجب أن يُقرأ)`) }
  else if (blocked) anonBlocked++
  else anonOpen.push(r.relname)
}
ok(`الزائر محجوب عن كل جداول وعروض المخطط عدا المتجر العام (${anonBlocked} محجوب)`, anonOpen.length === 0, anonOpen.join(','))
ok('الزائر يقرأ جداول المتجر العام الأربعة', (await Promise.all(PUBLIC_TABLES.map(t =>
  asRole(db, 'anon', null, () => db.query(`SELECT 1 FROM ${S}.${t} LIMIT 1`).then(() => true, () => false))))).every(Boolean))

for (const t of PUBLIC_TABLES) {
  ok(`الزائر لا يكتب في ${t}`, await denies(db, 'anon', null, `INSERT INTO ${S}.${t} DEFAULT VALUES`) ||
    await asRole(db, 'anon', null, async () => { try { await db.query(`INSERT INTO ${S}.${t} DEFAULT VALUES`); return false } catch (e) { return /permission denied|row-level security|null value|violates/i.test(e.message) && !/^null value|violates (check|not-null)/.test(e.message) } }))
}

const fns = (await db.query(`
  SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args, p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname=$1 AND p.prokind='f'`, [S])).rows
const anonFns = []
for (const f of fns) {
  const r = await db.query(`SELECT has_function_privilege('anon', $1::oid, 'EXECUTE') AS e, has_function_privilege('authenticated', $1::oid, 'EXECUTE') AS a`, [f.oid])
  if (r.rows[0].e && f.proname !== 'can_manage_branding') anonFns.push(f.proname)
}
ok(`لا دالة (من ${fns.length}) قابلة للتنفيذ من الزائر عدا can_manage_branding`, anonFns.length === 0, anonFns.join(','))
ok('الزائر لا يستدعي adjust_stock / set_stock', (await denies(db, 'anon', null,
  `SELECT ${S}.adjust_stock(gen_random_uuid(), 1, 'restock', null, null, null, null)`)) &&
  (await denies(db, 'anon', null, `SELECT ${S}.set_stock(gen_random_uuid(), 1, null)`)))
ok('المستخدم المسجّل ما زال يصل لدوال الصلاحيات (is_org_admin/has_permission)',
  await asRole(db, 'authenticated', ADMIN, () => db.query(`SELECT ${S}.is_org_admin($1::uuid) a, ${S}.has_permission($1::uuid,'products.write') b`, [ORG]).then(r => r.rows[0].a === true, () => false)))
ok('الغريب (مسجّل بلا عضوية) ليس مديراً ولا يملك أي صلاحية',
  await asRole(db, 'authenticated', STRANGER, () => db.query(`SELECT ${S}.is_org_admin($1::uuid) a, ${S}.is_staff($1::uuid) b`, [ORG]).then(r => r.rows[0].a === false && r.rows[0].b === false)))
ok('مدير مؤسسة أخرى ليس مديراً لمؤسستنا',
  await asRole(db, 'authenticated', OTHER_ADMIN, () => db.query(`SELECT ${S}.is_org_admin($1::uuid) a`, [ORG]).then(r => r.rows[0].a === false)))

// ---------- 3) نسخ احتياطي منطقي واستعادة ----------
// بذر تلقائي: صف واحد على الأقل لكل جدول، بترتيب اعتماد المفاتيح الأجنبية، دون تشغيل المحفزات
// (الهدف قياس سلامة النسخ/الاستعادة وليس منطق الأعمال المختبر في run.mjs).
const tables = (await db.query(`
  SELECT c.oid, c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname=$1 AND c.relkind='r' ORDER BY 2`, [S])).rows
const deps = new Map(tables.map(t => [t.relname, new Set()]))
for (const r of (await db.query(`
  SELECT cl.relname child, pl.relname parent FROM pg_constraint c
    JOIN pg_class cl ON cl.oid=c.conrelid JOIN pg_class pl ON pl.oid=c.confrelid JOIN pg_namespace n ON n.oid=cl.relnamespace
   WHERE c.contype='f' AND n.nspname=$1 AND pl.relnamespace=n.oid AND cl.oid<>pl.oid`, [S])).rows) deps.get(r.child).add(r.parent)
const order = []
const seen = new Set()
const visit = t => { if (seen.has(t)) return; seen.add(t); for (const p of deps.get(t) ?? []) visit(p); order.push(t) }
tables.forEach(t => visit(t.relname))

// قيم إلزامية إضافية لجداول قيودها (CHECK) مركّبة — تُمرَّر كتعابير SQL
const PARENT = (t, c = 'id') => `(SELECT "${c}" FROM ${S}."${t}" LIMIT 1)`
const OVERRIDES = {
  customers: { phone: `'0999000001'` },
  customer_contacts: { phone: `'0999000002'` },
  leads: { phone: `'0999000003'` },
  lead_activities: { body: `'ملاحظة'`, activity_type: `'note'` },
  follow_ups: { customer_id: PARENT('customers') },
  orders: { customer_name: `'عميل'`, shipping_address: `'دمشق'`, phone: `'0999000004'` },
}

async function seed(db) {
  await db.exec(`SET session_replication_role = replica;`)
  const seeded = [], skipped = []
  for (const t of order) {
    const cols = (await db.query(`
      SELECT a.attname, format_type(a.atttypid, a.atttypmod) typ, a.attnotnull, a.atthasdef, a.attgenerated, a.attidentity
        FROM pg_attribute a WHERE a.attrelid = $1::regclass AND a.attnum>0 AND NOT a.attisdropped ORDER BY a.attnum`, [`${S}.${t}`])).rows
    const fks = (await db.query(`
      SELECT a.attname col, pl.relname parent, pa.attname pcol FROM pg_constraint c
        CROSS JOIN LATERAL unnest(c.conkey, c.confkey) k(ck, fk)
        JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.ck
        JOIN pg_class pl ON pl.oid=c.confrelid JOIN pg_attribute pa ON pa.attrelid=c.confrelid AND pa.attnum=k.fk
       WHERE c.contype='f' AND c.conrelid=$1::regclass AND pl.relnamespace = (SELECT oid FROM pg_namespace WHERE nspname=$2)`, [`${S}.${t}`, S])).rows
    const checks = (await db.query(`SELECT pg_get_constraintdef(oid) d FROM pg_constraint WHERE contype='c' AND conrelid=$1::regclass`, [`${S}.${t}`])).rows.map(r => r.d)
    const names = [], vals = []
    let n = 0, skip = false
    for (const c of cols) {
      if (c.attgenerated || c.attidentity) continue
      const fk = fks.find(f => f.col === c.attname)
      const needs = c.attnotnull && !c.atthasdef
      if (!needs && c.attname !== 'organization_id' && !(fk && fk.parent !== t && fks.filter(f => f.parent === fk.parent).length > 1)) continue
      let v
      if (c.attname === 'organization_id') v = `'${ORG}'`
      else if (fk) {
        const p = await db.query(`SELECT "${fk.pcol}" v FROM ${S}."${fk.parent}" ORDER BY ctid LIMIT 1`)
        if (!p.rows.length) { v = null } else v = `'${p.rows[0].v}'`
      } else {
        const chk = checks.find(d => d.includes(c.attname) && /'[^']+'/.test(d) && !/~\*|~/.test(d))
        const lit = chk && chk.match(/'([^']+)'/)
        if (/^uuid/.test(c.typ)) v = `gen_random_uuid()`
        else if (/jsonb?/.test(c.typ)) v = `'{}'::jsonb`
        else if (/\[\]$/.test(c.typ)) v = `'{}'`
        else if (/^(integer|bigint|smallint|numeric|double|real)/.test(c.typ)) v = `1`
        else if (/^boolean/.test(c.typ)) v = `false`
        else if (/^date/.test(c.typ)) v = `current_date`
        else if (/^timestamp/.test(c.typ)) v = `now()`
        else v = lit ? `'${lit[1]}'` : `'x${++n}'`
      }
      if (v === null) { if (needs) { skipped.push(`${t}(لا صف أب)`); skip = true; break } continue }
      names.push(`"${c.attname}"`); vals.push(v)
    }
    if (skip) continue
    for (const [col, expr] of Object.entries(OVERRIDES[t] ?? {})) {
      const i = names.indexOf(`"${col}"`)
      if (i >= 0) vals[i] = expr; else { names.push(`"${col}"`); vals.push(expr) }
    }
    if (!names.length && !cols.some(c => c.attname === 'organization_id')) { /* جدول بقيم افتراضية فقط */ }
    try {
      await db.exec(names.length
        ? `INSERT INTO ${S}."${t}" (${names.join(',')}) VALUES (${vals.join(',')})`
        : `INSERT INTO ${S}."${t}" DEFAULT VALUES`)
      seeded.push(t)
    } catch (e) { skipped.push(`${t}(${e.message.slice(0, 50)})`) }
  }
  await db.exec(`RESET session_replication_role;`)
  return { seeded, skipped }
}
const { seeded, skipped } = await seed(db)
ok(`بُذرت بيانات في ${seeded.length} من ${tables.length} جدولاً`, seeded.length >= tables.length * 0.6,
  `(تخطّي: ${skipped.join(' · ')})`)
if (skipped.length) console.log(`   ⓘ جداول لم تُبذَر: ${skipped.join(' · ')}`)

const colList = async (d, t) => (await d.query(`
  SELECT string_agg(quote_ident(attname), ',' ORDER BY attnum) l FROM pg_attribute
   WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`, [`${S}.${t}`])).rows[0].l
const digest = async (d, t) => {
  const r = await d.query(`SELECT count(*)::int c, coalesce(string_agg(x, '|' ORDER BY x),'') s FROM (SELECT to_jsonb(t)::text x FROM ${S}."${t}" t) q`)
  return { c: r.rows[0].c, h: createHash('md5').update(r.rows[0].s).digest('hex') }
}

// النسخ: JSON لكل جدول (ما يعادل COPY منطقياً) + تعريف المخطط من ملفات الترحيل نفسها
const backup = {}
for (const t of order) backup[t] = (await db.query(`SELECT coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) j FROM ${S}."${t}" t`)).rows[0].j
const before = {}
for (const t of order) before[t] = await digest(db, t)
const totalRows = Object.values(before).reduce((a, b) => a + b.c, 0)
ok(`النسخ الاحتياطي التقط ${totalRows} صفاً من ${order.length} جدولاً`, totalRows >= seeded.length)

// الاستعادة في قاعدة جديدة تماماً
const db2 = await newDb()
await db2.exec(`SET session_replication_role = replica;`)
// الاستعادة = استبدال كامل: نفرغ ما زرعته الترحيلات (الأدوار، المصفوفات...) ثم نُدخل محتوى النسخة
await db2.exec(`TRUNCATE ${order.map(t => `${S}."${t}"`).join(', ')} CASCADE`)
for (const t of order) {
  const rows = backup[t]
  if (!rows.length) continue
  const cols = await colList(db2, t)
  await db2.query(`INSERT INTO ${S}."${t}" (${cols}) OVERRIDING SYSTEM VALUE SELECT ${cols} FROM jsonb_populate_recordset(null::${S}."${t}", $1::jsonb)`, [JSON.stringify(rows)])
}
await db2.exec(`RESET session_replication_role;`)
// عدّادات الهوية (identity) تُضبط على أعلى قيمة مستعادة كي لا يتصادم أول إدراج جديد
for (const r of (await db2.query(`
  SELECT c.relname t, a.attname col FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname=$1 AND a.attidentity<>'' AND NOT a.attisdropped`, [S])).rows)
  await db2.query(`SELECT setval(pg_get_serial_sequence('${S}."${r.t}"', '${r.col}'), greatest(coalesce((SELECT max("${r.col}") FROM ${S}."${r.t}"),0),1))`)
let mismatched = []
for (const t of order) {
  const a = before[t], b = await digest(db2, t)
  if (a.c !== b.c || a.h !== b.h) mismatched.push(`${t} (${a.c}→${b.c})`)
}
ok(`الاستعادة في قاعدة جديدة: كل الجداول مطابقة صفاً بصف (${order.length} جدولاً)`, mismatched.length === 0, mismatched.join(' · '))

// سلامة ما بعد الاستعادة: القيود والمفاتيح الأجنبية سليمة، الأمان لم يتغير
const bad = (await db2.query(`
  SELECT count(*)::int c FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname=$1 AND NOT c.convalidated`, [S])).rows[0].c
ok('كل القيود صالحة بعد الاستعادة', bad === 0)
const orphan = []
for (const r of (await db2.query(`
  SELECT cl.relname child, string_agg(quote_ident(a.attname),',' ORDER BY k.ord) cc, pl.relname parent, string_agg(quote_ident(pa.attname),',' ORDER BY k.ord) pc
    FROM pg_constraint c JOIN pg_class cl ON cl.oid=c.conrelid JOIN pg_class pl ON pl.oid=c.confrelid JOIN pg_namespace n ON n.oid=cl.relnamespace
    CROSS JOIN LATERAL unnest(c.conkey, c.confkey) WITH ORDINALITY k(ck, fk, ord)
    JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.ck JOIN pg_attribute pa ON pa.attrelid=c.confrelid AND pa.attnum=k.fk
   WHERE c.contype='f' AND n.nspname=$1 AND pl.relnamespace=n.oid GROUP BY c.oid, cl.relname, pl.relname`, [S])).rows) {
  const on = r.cc.split(',').map((x, i) => `c.${x} = p.${r.pc.split(',')[i]}`).join(' AND ')
  const nn = r.cc.split(',').map(x => `c.${x} IS NOT NULL`).join(' AND ')
  const o = (await db2.query(`SELECT count(*)::int n FROM ${S}.${r.child} c WHERE ${nn} AND NOT EXISTS (SELECT 1 FROM ${S}.${r.parent} p WHERE ${on})`)).rows[0].n
  if (o) orphan.push(`${r.child}→${r.parent}`)
}
ok('لا صفوف يتيمة (مفاتيح أجنبية معلّقة) بعد الاستعادة', orphan.length === 0, orphan.join(','))
ok('التدقيق الأمني نظيف على القاعدة المستعادة', (await audit(db2)).length === 0)
ok('الزائر محجوب عن البيانات المستعادة (orders)', await denies(db2, 'anon', null, `SELECT 1 FROM ${S}.orders LIMIT 1`))
ok('الغريب لا يرى أي صف خاص بعد الاستعادة', await asRole(db2, 'authenticated', STRANGER, async () => {
  for (const t of order.filter(x => !PUBLIC_TABLES.includes(x))) {
    try { const r = await db2.query(`SELECT count(*)::int c FROM ${S}."${t}"`); if (r.rows[0].c) return false } catch { /* permission denied = محجوب */ }
  }
  return true
}))
ok('مدير مؤسسة أخرى لا يرى أي صف من بيانات مؤسستنا بعد الاستعادة', await asRole(db2, 'authenticated', OTHER_ADMIN, async () => {
  const leaks = []
  for (const t of order.filter(x => !PUBLIC_TABLES.includes(x))) {
    const hasOrg = (await db2.query(`SELECT 1 FROM pg_attribute WHERE attrelid=$1::regclass AND attname='organization_id' AND NOT attisdropped`, [`${S}.${t}`])).rows.length
    if (!hasOrg) continue
    try { const r = await db2.query(`SELECT count(*)::int c FROM ${S}."${t}" WHERE organization_id = $1`, [ORG]); if (r.rows[0].c) leaks.push(t) } catch { /* محجوب */ }
  }
  if (leaks.length) console.log('   تسرّب:', leaks.join(','))
  return leaks.length === 0
}))
ok('بصمة public/auth/storage لم تتغير (لا كائنات جديدة خارج المخطط)', await (async () => {
  const fp = d => d.query(`SELECT md5(string_agg(n.nspname||'.'||c.relname, '|' ORDER BY 1)) f FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','auth','storage')`).then(r => r.rows[0].f)
  return (await fp(db)) === (await fp(db2))
})())

// ---------- 5) الترحيل 13: إعادة التطبيق والتراجع ----------
await db2.exec(file('supabase/migrations/20260711000013_security_hardening.sql'))
ok('إعادة تطبيق الترحيل 13 بلا أخطاء (idempotent) والتدقيق نظيف', (await audit(db2)).length === 0)
await db2.exec(file('supabase/rollback/20260711_security_hardening_down.sql'))
const idxLeft = (await db2.query(`SELECT count(*)::int c FROM pg_indexes WHERE schemaname=$1 AND indexname LIKE 'idx\\_%'`, [S])).rows[0].c
ok('التراجع يحذف فهارس الترحيل 13 ويعيد وضع ما بعد الترحيل 2 (التدقيق يكشف المخالفات من جديد)',
  idxLeft === 0 && (await audit(db2)).some(f => f.check === 'anon_table_grant'), `(idx=${idxLeft})`)
await db2.exec(file('supabase/migrations/20260711000013_security_hardening.sql'))
ok('إعادة التطبيق بعد التراجع تُرجع التدقيق إلى النظافة', (await audit(db2)).length === 0)

console.log(`\nالنتيجة: ${pass} ناجح · ${fail} فاشل`)
process.exit(fail ? 1 : 0)
