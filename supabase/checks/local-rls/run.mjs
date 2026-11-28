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

// ---------- 6.5) المرحلة 3: الكتالوج والمخزون (الترحيل 5) ----------
const beforeCatalog = await fingerprint()
await allowed('الترحيل 5 (الكتالوج والمخزون) يُطبَّق بلا أخطاء',
  () => db.exec(file('supabase/migrations/20260711000005_catalog_inventory.sql')))
await allowed('إعادة تطبيق الترحيل 5 (idempotent)',
  () => db.exec(file('supabase/migrations/20260711000005_catalog_inventory.sql')))
ok('الترحيل 5 لا ينشئ شيئاً خارج schema المشروع', (await fingerprint()) === beforeCatalog)

// — الفئات والعلامات والموردون —
let CAT, BRAND, SUPPLIER
await allowed('المدير ينشئ فئة وعلامة ومورّداً', () => asRole('authenticated', ADMIN, async () => {
  const c = await db.query(`INSERT INTO solar_energy_syria.product_categories(organization_id,name,slug,legacy_key,sort_order)
                            VALUES ($1,'ألواح شمسية','panels','panel',1) RETURNING id`, [ORG])
  const b = await db.query(`INSERT INTO solar_energy_syria.product_brands(organization_id,name,country)
                            VALUES ($1,'Jinko','الصين') RETURNING id`, [ORG])
  const s = await db.query(`INSERT INTO solar_energy_syria.suppliers(organization_id,name,phone)
                            VALUES ($1,'مورّد دمشق','0944000000') RETURNING id`, [ORG])
  CAT = c.rows[0].id; BRAND = b.rows[0].id; SUPPLIER = s.rows[0].id
}))

await denied('العميل لا ينشئ فئة', () => asRole('authenticated', CUSTOMER, () =>
  db.query(`INSERT INTO solar_energy_syria.product_categories(organization_id,name,slug) VALUES ($1,'تسلل','hack')`, [ORG])))
await denied('الزائر لا ينشئ فئة', () => asRole('anon', null, () =>
  db.query(`INSERT INTO solar_energy_syria.product_categories(organization_id,name,slug) VALUES ($1,'تسلل','hack2')`, [ORG])))

await asRole('anon', null, async () => {
  const r = await db.query(`SELECT count(*)::int c FROM solar_energy_syria.product_categories`)
  ok('الزائر يقرأ الفئات (فلاتر المتجر)', r.rows[0].c === 1)
})
await denied('الزائر لا يقرأ الموردين إطلاقاً', () => asRole('anon', null, () =>
  db.query(`SELECT count(*) FROM solar_energy_syria.suppliers`)))
await asRole('authenticated', CUSTOMER, async () => {
  const r = await db.query(`SELECT count(*)::int c FROM solar_energy_syria.suppliers`)
  ok('العميل المسجّل لا يرى أي مورّد', r.rows[0].c === 0)
})
await asRole('authenticated', OTHER_ADMIN, async () => {
  const r = await db.query(`SELECT count(*)::int c FROM solar_energy_syria.suppliers`)
  ok('مدير مؤسسة أخرى لا يرى موردينا', r.rows[0].c === 0)
})

// قيود الفئة
for (const [label, q] of [
  ['قيد صيغة slug يرفض حروفاً عربية', `INSERT INTO solar_energy_syria.product_categories(organization_id,name,slug) VALUES ('${ORG}','فئة','فئة')`],
  ['قيد legacy_key يرفض قيمة غير معروفة', `INSERT INTO solar_energy_syria.product_categories(organization_id,name,slug,legacy_key) VALUES ('${ORG}','فئة','cat','xx')`],
  ['لا فئتان بنفس الـ slug في المؤسسة', `INSERT INTO solar_energy_syria.product_categories(organization_id,name,slug) VALUES ('${ORG}','مكرر','panels')`],
]) {
  try { await asRole('authenticated', ADMIN, () => db.query(q)); ok(label, false, '(قُبل!)') }
  catch (e) { ok(label, /check constraint|duplicate key|violates/i.test(e.message), `(${e.message.slice(0, 70)})`) }
}

// — المنتجات الموسّعة —
let PRODUCT
await allowed('المدير ينشئ منتجاً بفئة وعلامة وSKU', () => asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`INSERT INTO solar_energy_syria.products
      (organization_id,name,price,category,category_id,brand_id,sku,model,min_stock,stock_quantity,specs)
      VALUES ($1,'لوح 550W',1800000,'accessory',$2,$3,'SKU-1','JKM550',5,0,'{"cells":144}'::jsonb)
      RETURNING id`, [ORG, CAT, BRAND])
  PRODUCT = r.rows[0].id
}))

await asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`SELECT category FROM solar_energy_syria.products WHERE id=$1`, [PRODUCT])
  ok('Trigger يضبط العمود القديم category من الفئة الجديدة', r.rows[0].category === 'panel')
})

try {
  await asRole('authenticated', ADMIN, () => db.query(`INSERT INTO solar_energy_syria.products
      (organization_id,name,price,category,sku) VALUES ($1,'منتج آخر',1,'accessory','sku-1')`, [ORG]))
  ok('SKU فريد داخل المؤسسة (غير حسّاس لحالة الأحرف)', false, '(قُبل!)')
} catch (e) { ok('SKU فريد داخل المؤسسة (غير حسّاس لحالة الأحرف)', /duplicate key/i.test(e.message)) }

await allowed('SKU فارغ لا يمنع منتجات أخرى بلا SKU', () => asRole('authenticated', ADMIN, async () => {
  await db.query(`INSERT INTO solar_energy_syria.products (organization_id,name,price,category) VALUES ($1,'بلا SKU 1',1,'accessory')`, [ORG])
  await db.query(`INSERT INTO solar_energy_syria.products (organization_id,name,price,category) VALUES ($1,'بلا SKU 2',1,'accessory')`, [ORG])
}))

// — تكلفة الشراء —
await allowed('المدير يحفظ سعر الشراء والمورّد', () => asRole('authenticated', ADMIN, () =>
  db.query(`INSERT INTO solar_energy_syria.product_costs(product_id,organization_id,purchase_price,supplier_id)
            VALUES ($1,$2,1500000,$3)`, [PRODUCT, ORG, SUPPLIER])))
await denied('الزائر لا يقرأ أسعار الشراء', () => asRole('anon', null, () =>
  db.query(`SELECT purchase_price FROM solar_energy_syria.product_costs`)))
await asRole('authenticated', CUSTOMER, async () => {
  const r = await db.query(`SELECT count(*)::int c FROM solar_energy_syria.product_costs`)
  ok('العميل المسجّل لا يرى أسعار الشراء', r.rows[0].c === 0)
})
await asRole('anon', null, async () => {
  const r = await db.query(`SELECT count(*)::int c FROM solar_energy_syria.products WHERE id=$1`, [PRODUCT])
  ok('الزائر ما زال يقرأ المنتج نفسه (سعر البيع والمخزون)', r.rows[0].c === 1)
})

// — حركات المخزون —
await asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`SELECT solar_energy_syria.adjust_stock($1, 10, 'purchase', 'شحنة أولى') AS s`, [PRODUCT])
  ok('adjust_stock يزيد المخزون ويُرجع الرصيد الجديد', r.rows[0].s === 10)
  const m = await db.query(`SELECT quantity_change, resulting_stock, movement_type, created_by
                              FROM solar_energy_syria.inventory_movements WHERE product_id=$1`, [PRODUCT])
  ok('الحركة سُجّلت بالرصيد الناتج وبمن نفّذها',
    m.rows.length === 1 && m.rows[0].quantity_change === 10 && m.rows[0].resulting_stock === 10 &&
    m.rows[0].movement_type === 'purchase' && m.rows[0].created_by === ADMIN, JSON.stringify(m.rows[0]))
})

await asRole('authenticated', ADMIN, async () => {
  let message = ''
  try { await db.query(`SELECT solar_energy_syria.adjust_stock($1, -11, 'sale', 'بيع')`, [PRODUCT]) }
  catch (e) { message = e.message }
  const after = await db.query(`SELECT stock_quantity FROM solar_energy_syria.products WHERE id=$1`, [PRODUCT])
  const moves = await db.query(`SELECT count(*)::int c FROM solar_energy_syria.inventory_movements WHERE product_id=$1`, [PRODUCT])
  ok('المخزون السالب مرفوض والرصيد والسجل لم يتغيرا',
    /INSUFFICIENT_STOCK/.test(message) && after.rows[0].stock_quantity === 10 && moves.rows[0].c === 1,
    JSON.stringify({ message: message.slice(0, 60), stock: after.rows[0].stock_quantity, moves: moves.rows[0].c }))
})

await asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`SELECT solar_energy_syria.adjust_stock($1, -4, 'sale', 'طلب') AS s`, [PRODUCT])
  ok('البيع ينقص المخزون ضمن المتاح', r.rows[0].s === 6)
})

for (const [label, uid, pattern] of [
  ['العميل لا ينفّذ حركة مخزون', CUSTOMER, /NOT_AUTHORIZED/],
  ['مدير مؤسسة أخرى لا ينفّذ حركة على منتجاتنا', OTHER_ADMIN, /NOT_AUTHORIZED/],
]) {
  let message = ''
  try { await asRole('authenticated', uid, () => db.query(`SELECT solar_energy_syria.adjust_stock($1, 5, 'purchase')`, [PRODUCT])) }
  catch (e) { message = e.message }
  ok(label, pattern.test(message), `(${message.slice(0, 60)})`)
}

let zeroMsg = ''
try { await asRole('authenticated', ADMIN, () => db.query(`SELECT solar_energy_syria.adjust_stock($1, 0, 'adjustment')`, [PRODUCT])) }
catch (e) { zeroMsg = e.message }
ok('حركة بصفر مرفوضة', /ZERO_CHANGE/.test(zeroMsg), `(${zeroMsg.slice(0, 50)})`)

let missingMsg = ''
try { await asRole('authenticated', ADMIN, () => db.query(`SELECT solar_energy_syria.adjust_stock('00000000-0000-0000-0000-000000000000', 1, 'purchase')`)) }
catch (e) { missingMsg = e.message }
ok('منتج غير موجود مرفوض', /PRODUCT_NOT_FOUND/.test(missingMsg), `(${missingMsg.slice(0, 50)})`)

await denied('الكتابة المباشرة في سجل الحركات مرفوضة (لا سياسة INSERT)', () => asRole('authenticated', ADMIN, () =>
  db.query(`INSERT INTO solar_energy_syria.inventory_movements(organization_id,product_id,movement_type,quantity_change,resulting_stock)
            VALUES ($1,$2,'purchase',999,999)`, [ORG, PRODUCT])))

await asRole('authenticated', ADMIN, async () => {
  const upd = await db.query(`UPDATE solar_energy_syria.inventory_movements SET quantity_change = 1 WHERE product_id=$1`, [PRODUCT])
  const del = await db.query(`DELETE FROM solar_energy_syria.inventory_movements WHERE product_id=$1`, [PRODUCT])
  ok('سجل الحركات غير قابل للتعديل ولا الحذف', upd.affectedRows === 0 && del.affectedRows === 0,
    JSON.stringify({ upd: upd.affectedRows, del: del.affectedRows }))
})
await asRole('authenticated', CUSTOMER, async () => {
  const r = await db.query(`SELECT count(*)::int c FROM solar_energy_syria.inventory_movements`)
  ok('العميل لا يرى سجل الحركات', r.rows[0].c === 0)
})

// — المخزون لا يتغيّر إلا عبر الدالة —
let directMsg = ''
try {
  await asRole('authenticated', ADMIN, () =>
    db.query(`UPDATE solar_energy_syria.products SET stock_quantity = 999 WHERE id=$1`, [PRODUCT]))
} catch (e) { directMsg = e.message }
await asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`SELECT stock_quantity FROM solar_energy_syria.products WHERE id=$1`, [PRODUCT])
  ok('تعديل المخزون مباشرة مرفوض (يجب المرور بـ adjust_stock)',
    /STOCK_VIA_RPC_ONLY/.test(directMsg) && r.rows[0].stock_quantity === 6,
    JSON.stringify({ msg: directMsg.slice(0, 50), stock: r.rows[0].stock_quantity }))
})
await allowed('تعديل بقية حقول المنتج ما زال مسموحاً', () => asRole('authenticated', ADMIN, () =>
  db.query(`UPDATE solar_energy_syria.products SET price = 1900000 WHERE id=$1`, [PRODUCT])))

// — الجرد (set_stock) —
await asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`SELECT solar_energy_syria.set_stock($1, 3, 'جرد شهري') AS s`, [PRODUCT])
  const m = await db.query(`SELECT quantity_change, movement_type FROM solar_energy_syria.inventory_movements
                             WHERE product_id=$1 ORDER BY created_at DESC LIMIT 1`, [PRODUCT])
  ok('set_stock يضبط الرصيد ويسجّل الفرق كتسوية',
    r.rows[0].s === 3 && m.rows[0].quantity_change === -3 && m.rows[0].movement_type === 'adjustment',
    JSON.stringify({ s: r.rows[0].s, m: m.rows[0] }))

  const same = await db.query(`SELECT solar_energy_syria.set_stock($1, 3, 'بلا تغيير') AS s`, [PRODUCT])
  const count = await db.query(`SELECT count(*)::int c FROM solar_energy_syria.inventory_movements WHERE product_id=$1`, [PRODUCT])
  ok('ضبط الرصيد على القيمة نفسها لا يسجّل حركة', same.rows[0].s === 3 && count.rows[0].c === 3, JSON.stringify(count.rows[0]))
})

let negMsg = ''
try { await asRole('authenticated', ADMIN, () => db.query(`SELECT solar_energy_syria.set_stock($1, -5, 'خطأ')`, [PRODUCT])) }
catch (e) { negMsg = e.message }
ok('set_stock يرفض قيمة سالبة', /NEGATIVE_STOCK/.test(negMsg), `(${negMsg.slice(0, 50)})`)

// — تنبيه النقص —
await asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`SELECT name, stock_quantity, min_stock, is_out_of_stock
                              FROM solar_energy_syria.low_stock_products WHERE id=$1`, [PRODUCT])
  ok('المنتج يظهر في تنبيهات النقص (٣ ≤ الحد الأدنى ٥)',
    r.rows.length === 1 && r.rows[0].stock_quantity === 3 && r.rows[0].is_out_of_stock === false)
  await db.query(`SELECT solar_energy_syria.set_stock($1, 50, 'توريد')`, [PRODUCT])
  const after = await db.query(`SELECT count(*)::int c FROM solar_energy_syria.low_stock_products WHERE id=$1`, [PRODUCT])
  ok('يختفي من التنبيهات بعد التوريد', after.rows[0].c === 0)
})

// — الترحيل 6: سحب صلاحيات الكتابة عن سجل الحركات —
const beforeM6 = await fingerprint()
await allowed('الترحيل 6 (سحب صلاحيات الحركات) يُطبَّق بلا أخطاء',
  () => db.exec(file('supabase/migrations/20260711000006_inventory_movements_revoke_writes.sql')))
await allowed('إعادة تطبيق الترحيل 6 (idempotent)',
  () => db.exec(file('supabase/migrations/20260711000006_inventory_movements_revoke_writes.sql')))
ok('الترحيل 6 لا يغيّر شيئاً خارج schema المشروع', (await fingerprint()) === beforeM6)
for (const [label, q] of [
  ['UPDATE على سجل الحركات مرفوض بالصلاحية', `UPDATE solar_energy_syria.inventory_movements SET quantity_change = 1`],
  ['DELETE على سجل الحركات مرفوض بالصلاحية', `DELETE FROM solar_energy_syria.inventory_movements`],
  ['TRUNCATE على سجل الحركات مرفوض بالصلاحية', `TRUNCATE solar_energy_syria.inventory_movements`],
]) await denied(label, () => asRole('authenticated', ADMIN, () => db.query(q)))
await asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`SELECT count(*)::int c FROM solar_energy_syria.inventory_movements WHERE product_id=$1`, [PRODUCT])
  ok('المدير ما زال يقرأ سجل الحركات بعد الترحيل 6', r.rows[0].c > 0)
  await db.query(`SELECT solar_energy_syria.adjust_stock($1, 1, 'purchase')`, [PRODUCT])
  ok('adjust_stock ما زالت تكتب الحركة بعد سحب الصلاحيات', true)
})
await allowed('سكربت تراجع الترحيل 6 يعمل',
  () => db.exec(file('supabase/rollback/20260711_inventory_movements_revoke_writes_down.sql')))

// — تراجع الترحيل 5 —
await allowed('سكربت تراجع الترحيل 5 يعمل',
  () => db.exec(file('supabase/rollback/20260711_catalog_inventory_down.sql')))
const afterDown5 = await db.query(`
  SELECT (SELECT count(*)::int FROM information_schema.tables
            WHERE table_schema='solar_energy_syria'
              AND table_name IN ('product_categories','product_brands','suppliers','product_costs','inventory_movements')) AS tables,
         (SELECT count(*)::int FROM information_schema.columns
            WHERE table_schema='solar_energy_syria' AND table_name='products'
              AND column_name IN ('sku','category_id','min_stock','status','specs')) AS cols,
         (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname='solar_energy_syria' AND p.proname IN ('adjust_stock','set_stock')) AS funcs,
         (SELECT count(*)::int FROM solar_energy_syria.products) AS products_left`)
const d5 = afterDown5.rows[0]
ok('التراجع يحذف جداول وأعمدة ودوال المرحلة 3 ويبقي المنتجات',
  d5.tables === 0 && d5.cols === 0 && d5.funcs === 0 && d5.products_left === 3, JSON.stringify(d5))
ok('بصمة public/auth بعد تراجع الترحيل 5 كما كانت', (await fingerprint()) === beforeCatalog)
await db.query(`DELETE FROM solar_energy_syria.products`)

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
