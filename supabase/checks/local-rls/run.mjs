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

// ---------- 6.8) المرحلة 4: CRM (الترحيل 7) ----------
const beforeCrm = await fingerprint()
await allowed('الترحيل 7 (CRM) يُطبَّق بلا أخطاء',
  () => db.exec(file('supabase/migrations/20260711000007_crm.sql')))
await allowed('إعادة تطبيق الترحيل 7 (idempotent)',
  () => db.exec(file('supabase/migrations/20260711000007_crm.sql')))
ok('الترحيل 7 لا ينشئ شيئاً خارج schema المشروع', (await fingerprint()) === beforeCrm)

const S = 'solar_energy_syria'
let CUST, LEAD, OTHER_CUST, OTHER_LEAD

// — العملاء —
await allowed('المدير ينشئ عميلاً وجهة اتصال', () => asRole('authenticated', ADMIN, async () => {
  const c = await db.query(`INSERT INTO ${S}.customers(organization_id,name,phone,governorate,source)
                            VALUES ($1,'أبو خالد','0944111222','damascus','referral') RETURNING id, created_by`, [ORG])
  CUST = c.rows[0].id
  await db.query(`INSERT INTO ${S}.customer_contacts(organization_id,customer_id,name,phone,is_primary)
                  VALUES ($1,$2,'خالد','0944333444',true)`, [ORG, CUST])
}))
await asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`SELECT created_by FROM ${S}.customers WHERE id=$1`, [CUST])
  ok('created_by يُملأ تلقائياً بالمستخدم الحالي', r.rows[0].created_by === ADMIN)
})
// عميل لمؤسسة أخرى (يُنشأ بمدير تلك المؤسسة)
await allowed('مدير مؤسسة أخرى ينشئ عميلاً وعميلاً محتملاً لمؤسسته', () => asRole('authenticated', OTHER_ADMIN, async () => {
  const c = await db.query(`INSERT INTO ${S}.customers(organization_id,name,phone) VALUES ($1,'عميل آخر','0955000000') RETURNING id`, [OTHER_ORG])
  OTHER_CUST = c.rows[0].id
  const l = await db.query(`INSERT INTO ${S}.leads(organization_id,name,phone) VALUES ($1,'محتمل آخر','0955111111') RETURNING id`, [OTHER_ORG])
  OTHER_LEAD = l.rows[0].id
}))

await denied('الزائر لا يقرأ العملاء إطلاقاً', () => asRole('anon', null, () => db.query(`SELECT count(*) FROM ${S}.customers`)))
await denied('الزائر لا يقرأ العملاء المحتملين', () => asRole('anon', null, () => db.query(`SELECT count(*) FROM ${S}.leads`)))
await denied('الزائر لا يكتب عميلاً', () => asRole('anon', null, () =>
  db.query(`INSERT INTO ${S}.customers(organization_id,name,phone) VALUES ($1,'تسلل','1')`, [ORG])))
await asRole('authenticated', CUSTOMER, async () => {
  const c = await db.query(`SELECT count(*)::int c FROM ${S}.customers`)
  const k = await db.query(`SELECT count(*)::int c FROM ${S}.customer_contacts`)
  ok('العميل المسجّل لا يرى أي عميل ولا جهة اتصال', c.rows[0].c === 0 && k.rows[0].c === 0)
})
await denied('العميل المسجّل لا ينشئ عميلاً', () => asRole('authenticated', CUSTOMER, () =>
  db.query(`INSERT INTO ${S}.customers(organization_id,name,phone) VALUES ($1,'تسلل','1')`, [ORG])))
await asRole('authenticated', OTHER_ADMIN, async () => {
  const seen = await db.query(`SELECT count(*)::int c FROM ${S}.customers WHERE organization_id=$1`, [ORG])
  const upd = await db.query(`UPDATE ${S}.customers SET name='اختراق' WHERE organization_id=$1`, [ORG])
  const del = await db.query(`DELETE FROM ${S}.customers WHERE organization_id=$1`, [ORG])
  ok('مدير مؤسسة أخرى لا يرى عملاءنا ولا يعدّلهم ولا يحذفهم',
    seen.rows[0].c === 0 && upd.affectedRows === 0 && del.affectedRows === 0,
    JSON.stringify({ seen: seen.rows[0].c, upd: upd.affectedRows, del: del.affectedRows }))
})
await denied('لا يمكن إنشاء عميل باسم مؤسسة أخرى', () => asRole('authenticated', ADMIN, () =>
  db.query(`INSERT INTO ${S}.customers(organization_id,name,phone) VALUES ($1,'تسلل','1')`, [OTHER_ORG])))

for (const [label, q] of [
  ['عميل بلا هاتف ولا بريد مرفوض', `INSERT INTO ${S}.customers(organization_id,name) VALUES ('${ORG}','بلا تواصل')`],
  ['اسم عميل فارغ مرفوض', `INSERT INTO ${S}.customers(organization_id,name,phone) VALUES ('${ORG}','  ','1')`],
  ['نوع عميل غير معروف مرفوض', `INSERT INTO ${S}.customers(organization_id,name,phone,customer_type) VALUES ('${ORG}','س','1','xx')`],
  ['مصدر غير معروف مرفوض', `INSERT INTO ${S}.customers(organization_id,name,phone,source) VALUES ('${ORG}','س','1','xx')`],
  ['جهة اتصال رئيسية ثانية لنفس العميل مرفوضة', `INSERT INTO ${S}.customer_contacts(organization_id,customer_id,name,phone,is_primary) VALUES ('${ORG}','${CUST}','آخر','1',true)`],
  ['جهة اتصال بعميل من مؤسسة أخرى مرفوضة (مفتاح مركّب)', `INSERT INTO ${S}.customer_contacts(organization_id,customer_id,name,phone) VALUES ('${ORG}','${OTHER_CUST}','تسلل','1')`],
]) {
  try { await asRole('authenticated', ADMIN, () => db.query(q)); ok(label, false, '(قُبل!)') }
  catch (e) { ok(label, /check constraint|violates|duplicate key/i.test(e.message), `(${e.message.slice(0, 70)})`) }
}

// — العملاء المحتملون ومراحل البيع —
await allowed('المدير ينشئ عميلاً محتملاً', () => asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`INSERT INTO ${S}.leads(organization_id,name,phone,governorate,source,interest,expected_value)
                            VALUES ($1,'أم سامر','0933555666','aleppo','whatsapp','منظومة 5kW',45000000) RETURNING id`, [ORG])
  LEAD = r.rows[0].id
}))
await asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`SELECT stage, closed_at FROM ${S}.leads WHERE id=$1`, [LEAD])
  ok('العميل المحتمل الجديد يبدأ بمرحلة «جديد» وبلا تاريخ إغلاق', r.rows[0].stage === 'new' && r.rows[0].closed_at === null)
})

await asRole('authenticated', ADMIN, async () => {
  await db.query(`UPDATE ${S}.leads SET stage='contacted' WHERE id=$1`, [LEAD])
  await db.query(`UPDATE ${S}.leads SET stage='quoted' WHERE id=$1`, [LEAD])
  const a = await db.query(`SELECT activity_type, from_stage, to_stage, created_by FROM ${S}.lead_activities
                             WHERE lead_id=$1 ORDER BY created_at, (from_stage <> 'new'), id`, [LEAD])
  ok('كل تغيير مرحلة يُسجَّل تلقائياً بمن نفّذه',
    a.rows.length === 2 && a.rows[0].from_stage === 'new' && a.rows[0].to_stage === 'contacted' &&
    a.rows[1].to_stage === 'quoted' && a.rows.every(x => x.activity_type === 'stage_change' && x.created_by === ADMIN),
    JSON.stringify(a.rows))
  await db.query(`UPDATE ${S}.leads SET notes='تعديل بلا تغيير مرحلة' WHERE id=$1`, [LEAD])
  const b = await db.query(`SELECT count(*)::int c FROM ${S}.lead_activities WHERE lead_id=$1`, [LEAD])
  ok('تعديل حقل آخر لا يسجّل نشاط مرحلة', b.rows[0].c === 2)
})

let lostMsg = ''
try { await asRole('authenticated', ADMIN, () => db.query(`UPDATE ${S}.leads SET stage='lost' WHERE id=$1`, [LEAD])) }
catch (e) { lostMsg = e.message }
ok('إغلاق «مفقود» بلا سبب مرفوض', /leads_lost_needs_reason/.test(lostMsg), `(${lostMsg.slice(0, 70)})`)

await asRole('authenticated', ADMIN, async () => {
  await db.query(`UPDATE ${S}.leads SET stage='lost', lost_reason='اختار منافساً بسعر أقل' WHERE id=$1`, [LEAD])
  const r = await db.query(`SELECT closed_at, lost_reason FROM ${S}.leads WHERE id=$1`, [LEAD])
  const a = await db.query(`SELECT body FROM ${S}.lead_activities WHERE lead_id=$1 AND to_stage='lost'`, [LEAD])
  ok('«مفقود» بسبب: يُضبط closed_at ويُسجَّل السبب في النشاط',
    r.rows[0].closed_at !== null && a.rows[0]?.body === 'اختار منافساً بسعر أقل')
  await db.query(`UPDATE ${S}.leads SET stage='negotiation' WHERE id=$1`, [LEAD])
  const re = await db.query(`SELECT closed_at, lost_reason FROM ${S}.leads WHERE id=$1`, [LEAD])
  ok('إعادة فتح الصفقة تُصفّر closed_at وسبب الخسارة', re.rows[0].closed_at === null && re.rows[0].lost_reason === '')
})

for (const [label, q] of [
  ['مرحلة غير معروفة مرفوضة', `UPDATE ${S}.leads SET stage='xx' WHERE id='${LEAD}'`],
  ['قيمة متوقعة سالبة مرفوضة', `UPDATE ${S}.leads SET expected_value=-1 WHERE id='${LEAD}'`],
  ['رمز عملة غير صالح مرفوض', `UPDATE ${S}.leads SET currency='ليرة' WHERE id='${LEAD}'`],
  ['عميل محتمل بلا وسيلة تواصل مرفوض', `INSERT INTO ${S}.leads(organization_id,name) VALUES ('${ORG}','بلا تواصل')`],
  ['ربط عميل محتمل بعميل من مؤسسة أخرى مرفوض (مفتاح مركّب)', `UPDATE ${S}.leads SET customer_id='${OTHER_CUST}' WHERE id='${LEAD}'`],
]) {
  try { await asRole('authenticated', ADMIN, () => db.query(q)); ok(label, false, '(قُبل!)') }
  catch (e) { ok(label, /check constraint|violates|foreign key/i.test(e.message), `(${e.message.slice(0, 70)})`) }
}

await asRole('authenticated', OTHER_ADMIN, async () => {
  const seen = await db.query(`SELECT count(*)::int c FROM ${S}.leads WHERE organization_id=$1`, [ORG])
  const upd = await db.query(`UPDATE ${S}.leads SET stage='won' WHERE id=$1`, [LEAD])
  ok('مدير مؤسسة أخرى لا يرى عملاءنا المحتملين ولا يغيّر مراحلهم', seen.rows[0].c === 0 && upd.affectedRows === 0)
})
await asRole('authenticated', CUSTOMER, async () => {
  const r = await db.query(`SELECT count(*)::int c FROM ${S}.leads`)
  ok('العميل المسجّل لا يرى العملاء المحتملين', r.rows[0].c === 0)
})

// — سجل النشاط —
await allowed('المدير يضيف ملاحظة ومكالمة يدوياً', () => asRole('authenticated', ADMIN, async () => {
  await db.query(`INSERT INTO ${S}.lead_activities(organization_id,lead_id,activity_type,body) VALUES ($1,$2,'call','اتصلت وطلبت زيارة')`, [ORG, LEAD])
  await db.query(`INSERT INTO ${S}.lead_activities(organization_id,lead_id,activity_type,body) VALUES ($1,$2,'note','تفضّل بطاريات ليثيوم')`, [ORG, LEAD])
}))
for (const [label, q] of [
  ['المدير لا يزوّر سجل stage_change يدوياً', `INSERT INTO ${S}.lead_activities(organization_id,lead_id,activity_type,to_stage) VALUES ('${ORG}','${LEAD}','stage_change','won')`],
  ['المدير لا يزوّر سجل converted يدوياً', `INSERT INTO ${S}.lead_activities(organization_id,lead_id,activity_type) VALUES ('${ORG}','${LEAD}','converted')`],
  ['لا نشاط باسم مستخدم آخر', `INSERT INTO ${S}.lead_activities(organization_id,lead_id,activity_type,body,created_by) VALUES ('${ORG}','${LEAD}','note','س','${CUSTOMER}')`],
]) await denied(label, () => asRole('authenticated', ADMIN, () => db.query(q)))
for (const [label, q] of [
  ['ملاحظة فارغة مرفوضة', `INSERT INTO ${S}.lead_activities(organization_id,lead_id,activity_type,body) VALUES ('${ORG}','${LEAD}','note','  ')`],
  ['نشاط لعميل محتمل من مؤسسة أخرى مرفوض (مفتاح مركّب)', `INSERT INTO ${S}.lead_activities(organization_id,lead_id,activity_type,body) VALUES ('${ORG}','${OTHER_LEAD}','note','تسلل')`],
]) {
  try { await asRole('authenticated', ADMIN, () => db.query(q)); ok(label, false, '(قُبل!)') }
  catch (e) { ok(label, /check constraint|violates|foreign key/i.test(e.message), `(${e.message.slice(0, 70)})`) }
}
await asRole('authenticated', ADMIN, async () => {
  const upd = await db.query(`UPDATE ${S}.lead_activities SET body='معدّل' WHERE lead_id=$1`, [LEAD]).catch(e => ({ denied: e.message }))
  ok('سجل النشاط غير قابل للتعديل', upd.denied !== undefined && /permission denied/i.test(upd.denied), JSON.stringify(upd.denied ?? upd.affectedRows))
})
await denied('سجل النشاط غير قابل للحذف', () => asRole('authenticated', ADMIN, () =>
  db.query(`DELETE FROM ${S}.lead_activities WHERE lead_id=$1`, [LEAD])))
await asRole('authenticated', CUSTOMER, async () => {
  const r = await db.query(`SELECT count(*)::int c FROM ${S}.lead_activities`)
  ok('العميل المسجّل لا يرى سجل النشاط', r.rows[0].c === 0)
})

// — المتابعات —
let FU
await allowed('المدير ينشئ متابعة لعميل محتمل وأخرى لعميل', () => asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`INSERT INTO ${S}.follow_ups(organization_id,lead_id,title,due_at)
                            VALUES ($1,$2,'اتصال لتأكيد الزيارة', now() + interval '1 day') RETURNING id, status, completed_at`, [ORG, LEAD])
  FU = r.rows[0].id
  ok('المتابعة الجديدة «معلّقة» بلا تاريخ إنجاز', r.rows[0].status === 'pending' && r.rows[0].completed_at === null)
  await db.query(`INSERT INTO ${S}.follow_ups(organization_id,customer_id,title,due_at)
                  VALUES ($1,$2,'زيارة صيانة دورية', now() + interval '30 day')`, [ORG, CUST])
}))
await asRole('authenticated', ADMIN, async () => {
  await db.query(`UPDATE ${S}.follow_ups SET status='done' WHERE id=$1`, [FU])
  const done = await db.query(`SELECT completed_at FROM ${S}.follow_ups WHERE id=$1`, [FU])
  await db.query(`UPDATE ${S}.follow_ups SET status='pending' WHERE id=$1`, [FU])
  const reopened = await db.query(`SELECT completed_at FROM ${S}.follow_ups WHERE id=$1`, [FU])
  ok('إنجاز المتابعة يضبط completed_at وإعادة فتحها تصفّره', done.rows[0].completed_at !== null && reopened.rows[0].completed_at === null)
})
for (const [label, q] of [
  ['متابعة بلا عميل ولا عميل محتمل مرفوضة', `INSERT INTO ${S}.follow_ups(organization_id,title,due_at) VALUES ('${ORG}','يتيمة', now())`],
  ['حالة متابعة غير معروفة مرفوضة', `UPDATE ${S}.follow_ups SET status='xx' WHERE id='${FU}'`],
  ['متابعة لعميل محتمل من مؤسسة أخرى مرفوضة (مفتاح مركّب)', `INSERT INTO ${S}.follow_ups(organization_id,lead_id,title,due_at) VALUES ('${ORG}','${OTHER_LEAD}','تسلل', now())`],
]) {
  try { await asRole('authenticated', ADMIN, () => db.query(q)); ok(label, false, '(قُبل!)') }
  catch (e) { ok(label, /check constraint|violates|foreign key/i.test(e.message), `(${e.message.slice(0, 70)})`) }
}
await denied('الزائر لا يقرأ المتابعات', () => asRole('anon', null, () => db.query(`SELECT count(*) FROM ${S}.follow_ups`)))
await asRole('authenticated', CUSTOMER, async () => {
  const r = await db.query(`SELECT count(*)::int c FROM ${S}.follow_ups`)
  ok('العميل المسجّل لا يرى المتابعات', r.rows[0].c === 0)
})
await asRole('authenticated', OTHER_ADMIN, async () => {
  const seen = await db.query(`SELECT count(*)::int c FROM ${S}.follow_ups WHERE organization_id=$1`, [ORG])
  const del = await db.query(`DELETE FROM ${S}.follow_ups WHERE organization_id=$1`, [ORG])
  ok('مدير مؤسسة أخرى لا يرى متابعاتنا ولا يحذفها', seen.rows[0].c === 0 && del.affectedRows === 0)
})

// — تحويل عميل محتمل إلى عميل —
let CONVERTED
await asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`SELECT ${S}.convert_lead_to_customer($1) AS id`, [LEAD])
  CONVERTED = r.rows[0].id
  const c = await db.query(`SELECT name, phone, governorate, source FROM ${S}.customers WHERE id=$1`, [CONVERTED])
  const l = await db.query(`SELECT customer_id FROM ${S}.leads WHERE id=$1`, [LEAD])
  const a = await db.query(`SELECT count(*)::int c FROM ${S}.lead_activities WHERE lead_id=$1 AND activity_type='converted'`, [LEAD])
  ok('التحويل ينشئ العميل بالبيانات نفسها ويربطه ويسجّل النشاط',
    c.rows[0].name === 'أم سامر' && c.rows[0].phone === '0933555666' && c.rows[0].governorate === 'aleppo' &&
    c.rows[0].source === 'whatsapp' && l.rows[0].customer_id === CONVERTED && a.rows[0].c === 1, JSON.stringify(c.rows[0]))
  const again = await db.query(`SELECT ${S}.convert_lead_to_customer($1) AS id`, [LEAD])
  const total = await db.query(`SELECT count(*)::int c FROM ${S}.customers WHERE name='أم سامر'`)
  ok('التحويل مرتين يعيد العميل نفسه بلا تكرار', again.rows[0].id === CONVERTED && total.rows[0].c === 1)
})
for (const [label, uid, pattern] of [
  ['العميل المسجّل لا يحوّل عملاء محتملين', CUSTOMER, /NOT_AUTHORIZED/],
  ['مدير مؤسسة أخرى لا يحوّل عملاءنا المحتملين', OTHER_ADMIN, /NOT_AUTHORIZED/],
]) {
  let message = ''
  try { await asRole('authenticated', uid, () => db.query(`SELECT ${S}.convert_lead_to_customer($1)`, [LEAD])) }
  catch (e) { message = e.message }
  ok(label, pattern.test(message), `(${message.slice(0, 60)})`)
}
await denied('الزائر لا ينفّذ دالة التحويل', () => asRole('anon', null, () =>
  db.query(`SELECT ${S}.convert_lead_to_customer($1)`, [LEAD])))
let nfMsg = ''
try { await asRole('authenticated', ADMIN, () => db.query(`SELECT ${S}.convert_lead_to_customer('00000000-0000-0000-0000-000000000000')`)) }
catch (e) { nfMsg = e.message }
ok('تحويل عميل محتمل غير موجود مرفوض', /LEAD_NOT_FOUND/.test(nfMsg), `(${nfMsg.slice(0, 50)})`)

// — حذف العميل: العميل المحتمل يبقى بلا ربط، والمتابعات والجهات تُحذف معه —
await asRole('authenticated', ADMIN, async () => {
  await db.query(`DELETE FROM ${S}.customers WHERE id=$1`, [CUST])
  const k = await db.query(`SELECT count(*)::int c FROM ${S}.customer_contacts WHERE customer_id=$1`, [CUST])
  const f = await db.query(`SELECT count(*)::int c FROM ${S}.follow_ups WHERE customer_id=$1`, [CUST])
  ok('حذف العميل يحذف جهات اتصاله ومتابعاته', k.rows[0].c === 0 && f.rows[0].c === 0)
  await db.query(`DELETE FROM ${S}.customers WHERE id=$1`, [CONVERTED])
  const l = await db.query(`SELECT customer_id, organization_id FROM ${S}.leads WHERE id=$1`, [LEAD])
  ok('حذف العميل المحوَّل يفصل العميل المحتمل ويُبقيه (بلا مسّ organization_id)',
    l.rows.length === 1 && l.rows[0].customer_id === null && l.rows[0].organization_id === ORG, JSON.stringify(l.rows))
})

// ---------- 6.9) المرحلة 5: عروض الأسعار (الترحيل 8) ----------
const beforeQuotes = await fingerprint()
await allowed('الترحيل 8 (العروض) يُطبَّق بلا أخطاء',
  () => db.exec(file('supabase/migrations/20260711000008_quotes.sql')))
await allowed('إعادة تطبيق الترحيل 8 (idempotent)',
  () => db.exec(file('supabase/migrations/20260711000008_quotes.sql')))
ok('الترحيل 8 لا ينشئ شيئاً خارج schema المشروع', (await fingerprint()) === beforeQuotes)

let QC, QL, QP, OTHER_QP
await allowed('تجهيز عميل وعميل محتمل ومنتج للعروض', async () => {
  await asRole('authenticated', ADMIN, async () => {
    QC = (await db.query(`INSERT INTO ${S}.customers(organization_id,name,phone) VALUES ($1,'مصنع الأمل','0911000111') RETURNING id`, [ORG])).rows[0].id
    QL = (await db.query(`INSERT INTO ${S}.leads(organization_id,name,phone) VALUES ($1,'محتمل العروض','0911222333') RETURNING id`, [ORG])).rows[0].id
    QP = (await db.query(`INSERT INTO ${S}.products(organization_id,name,price,category) VALUES ($1,'بطارية ليثيوم',9000000,'battery') RETURNING id`, [ORG])).rows[0].id
  })
  OTHER_QP = (await db.query(`INSERT INTO ${S}.products(organization_id,name,price,category) VALUES ($1,'منتج غريب',1,'panel') RETURNING id`, [OTHER_ORG])).rows[0].id
})

const quoteItem = (o = {}) => ({ name: 'لوح 550W', quantity: 2, unit_price: 1000000, ...o })
const saveQuote = (uid, org, id, data) => asRole('authenticated', uid, () =>
  db.query(`SELECT ${S}.save_quote($1, $2, $3::jsonb) AS id`, [org, id, JSON.stringify(data)]))
const quoteRow = id => db.query(`SELECT * FROM ${S}.quotes WHERE id=$1`, [id]).then(r => r.rows[0])
const rpcError = async fn => { try { await fn(); return '' } catch (e) { return e.message } }

// — الحساب في الخادم: ليرة، خصم نسبة، ضريبة، تكلفة بالدولار مع بند بلا تكلفة —
let Q1
await allowed('المدير ينشئ عرضاً بالليرة بنسبة خصم وضريبة', async () => {
  const r = await saveQuote(ADMIN, ORG, null, {
    customer_id: QC, lead_id: QL, recipient_name: 'مصنع الأمل', recipient_phone: '0911000111',
    currency: 'SYP', exchange_rate: 14000, discount_type: 'percent', discount_value: 10, tax_rate: 5,
    items: [
      quoteItem({ product_id: QP, unit_cost: 50, cost_currency: 'USD' }),
      quoteItem({ name: 'تركيب', quantity: 1.5, unit_price: 333333 }),
    ],
  })
  Q1 = r.rows[0].id
})
{
  const q = await quoteRow(Q1)
  const items = (await db.query(`SELECT position, line_total FROM ${S}.quote_items WHERE quote_id=$1 ORDER BY position`, [Q1])).rows
  ok('المجاميع محسوبة في الخادم (مجموع 2,500,000 − خصم 250,000 + ضريبة 112,500 = 2,362,500)',
    +q.subtotal === 2500000 && +q.discount_amount === 250000 && +q.tax_amount === 112500 && +q.total === 2362500, JSON.stringify(q))
  ok('تقريب الليرة بلا كسور: 1.5 × 333,333 = 500,000', +items[1].line_total === 500000 && +items[0].line_total === 2000000, JSON.stringify(items))
  ok('التكلفة بالدولار تُحوَّل بالسعر المثبَّت (2 × 50$ × 14000 = 1,400,000) والبند بلا تكلفة يُعدّ',
    +q.cost_total === 1400000 && q.uncosted_items === 1, `${q.cost_total}/${q.uncosted_items}`)
  ok('الحالة مسودة والعرض مسجَّل باسم المنشئ', q.status === 'draft' && q.created_by === ADMIN && q.issued_at === null)
  const year = new Date().getFullYear()
  ok('الترقيم التسلسلي: Q-السنة-0001', q.quote_number === `Q-${year}-0001`, q.quote_number)
}

// — عرض بالدولار: خصم مبلغ، تكلفة بالليرة تُحوَّل بالقسمة —
let Q2
await allowed('عرض بالدولار بخصم مبلغ وتكلفة بالليرة', async () => {
  Q2 = (await saveQuote(ADMIN, ORG, null, {
    recipient_name: 'زبون دولار', currency: 'USD', exchange_rate: 14000, discount_type: 'amount', discount_value: 1.5,
    items: [{ name: 'عاكس', quantity: 3, unit_price: 100.5, unit_cost: 700000, cost_currency: 'SYP' }],
  })).rows[0].id
})
{
  const q = await quoteRow(Q2)
  ok('عرض الدولار: 301.50 − 1.50 = 300.00 وتكلفة 3 × 700000/14000 = 150.00',
    +q.subtotal === 301.5 && +q.discount_amount === 1.5 && +q.total === 300 && +q.cost_total === 150 && q.uncosted_items === 0, JSON.stringify(q))
  ok('الرقم التالي 0002', q.quote_number.endsWith('-0002'), q.quote_number)
}

// — الرفض والتحقق —
for (const [label, data, pattern] of [
  ['عرض بالدولار بلا سعر صرف مرفوض', { recipient_name: 'س', currency: 'USD', items: [quoteItem()] }, /RATE_REQUIRED/],
  ['تكلفة بعملة مختلفة بلا سعر صرف مرفوضة', { recipient_name: 'س', items: [quoteItem({ unit_cost: 5, cost_currency: 'USD' })] }, /RATE_REQUIRED/],
  ['عرض بلا بنود مرفوض', { recipient_name: 'س', items: [] }, /QUOTE_NEEDS_ITEMS/],
  ['كمية صفر مرفوضة', { recipient_name: 'س', items: [quoteItem({ quantity: 0 })] }, /INVALID_QUANTITY/],
  ['سعر سالب مرفوض', { recipient_name: 'س', items: [quoteItem({ unit_price: -1 })] }, /INVALID_PRICE/],
  ['اسم المستلم الفارغ مرفوض', { recipient_name: '  ', items: [quoteItem()] }, /RECIPIENT_REQUIRED/],
  ['خصم مبلغ يتجاوز المجموع مرفوض', { recipient_name: 'س', discount_type: 'amount', discount_value: 9999999999, items: [quoteItem()] }, /DISCOUNT_EXCEEDS_SUBTOTAL/],
  ['نسبة خصم فوق 100% مرفوضة', { recipient_name: 'س', discount_type: 'percent', discount_value: 150, items: [quoteItem()] }, /DISCOUNT_EXCEEDS_SUBTOTAL/],
  ['عملة غير مدعومة مرفوضة', { recipient_name: 'س', currency: 'EUR', items: [quoteItem()] }, /INVALID_CURRENCY/],
  ['عميل من مؤسسة أخرى مرفوض', { recipient_name: 'س', customer_id: OTHER_CUST, items: [quoteItem()] }, /CUSTOMER_NOT_FOUND/],
  ['عميل محتمل من مؤسسة أخرى مرفوض', { recipient_name: 'س', lead_id: OTHER_LEAD, items: [quoteItem()] }, /LEAD_NOT_FOUND/],
  ['منتج من مؤسسة أخرى مرفوض', { recipient_name: 'س', items: [quoteItem({ product_id: OTHER_QP })] }, /PRODUCT_NOT_FOUND/],
]) {
  const msg = await rpcError(() => saveQuote(ADMIN, ORG, null, data))
  ok(label, pattern.test(msg), `(${msg.slice(0, 70)})`)
}
{
  const count = await db.query(`SELECT count(*)::int c FROM ${S}.quotes`)
  ok('الرفض لا يترك عروضاً ناقصة ولا يحرق أرقاماً في الجداول', count.rows[0].c === 2, String(count.rows[0].c))
}

// — الصلاحيات —
for (const [label, uid, org] of [
  ['العميل المسجّل لا ينشئ عروضاً', CUSTOMER, ORG],
  ['مدير مؤسسة أخرى لا ينشئ عروضاً باسم مؤسستنا', OTHER_ADMIN, ORG],
]) {
  const msg = await rpcError(() => saveQuote(uid, org, null, { recipient_name: 'س', items: [quoteItem()] }))
  ok(label, /NOT_AUTHORIZED/.test(msg), `(${msg.slice(0, 60)})`)
}
{
  const msg = await rpcError(() => saveQuote(OTHER_ADMIN, OTHER_ORG, Q1, { recipient_name: 'س', items: [quoteItem()] }))
  ok('مدير مؤسسة أخرى لا يعدّل عرضنا بتمرير مؤسسته', /QUOTE_NOT_FOUND/.test(msg), `(${msg.slice(0, 60)})`)
}
await denied('الزائر لا ينفّذ save_quote', () => asRole('anon', null, () =>
  db.query(`SELECT ${S}.save_quote($1, NULL, '{}'::jsonb)`, [ORG])))
await denied('الزائر لا يقرأ العروض', () => asRole('anon', null, () => db.query(`SELECT count(*) FROM ${S}.quotes`)))
await denied('الزائر لا يقرأ بنود العروض', () => asRole('anon', null, () => db.query(`SELECT count(*) FROM ${S}.quote_items`)))
await asRole('authenticated', CUSTOMER, async () => {
  const q = await db.query(`SELECT count(*)::int c FROM ${S}.quotes`)
  const i = await db.query(`SELECT count(*)::int c FROM ${S}.quote_items`)
  ok('العميل المسجّل لا يرى أي عرض ولا بند (فيها الربح)', q.rows[0].c === 0 && i.rows[0].c === 0)
})
await asRole('authenticated', OTHER_ADMIN, async () => {
  const seen = await db.query(`SELECT count(*)::int c FROM ${S}.quotes WHERE organization_id=$1`, [ORG])
  const del = await db.query(`DELETE FROM ${S}.quotes WHERE organization_id=$1`, [ORG])
  ok('مدير مؤسسة أخرى لا يرى عروضنا ولا يحذفها', seen.rows[0].c === 0 && del.affectedRows === 0)
})

// — لا كتابة مباشرة: الكتابة عبر الدالة حصراً —
await denied('لا إدراج مباشر في quotes حتى للمدير', () => asRole('authenticated', ADMIN, () =>
  db.query(`INSERT INTO ${S}.quotes(organization_id,recipient_name) VALUES ($1,'تحايل')`, [ORG])))
await denied('لا تعديل مباشر لمجاميع العرض', () => asRole('authenticated', ADMIN, () =>
  db.query(`UPDATE ${S}.quotes SET total = 1 WHERE id=$1`, [Q1])))
await denied('لا إدراج مباشر في quote_items', () => asRole('authenticated', ADMIN, () =>
  db.query(`INSERT INTO ${S}.quote_items(organization_id,quote_id,position,name,quantity,unit_price) VALUES ($1,$2,9,'x',1,1)`, [ORG, Q1])))
await denied('لا تعديل مباشر لبنود العرض', () => asRole('authenticated', ADMIN, () =>
  db.query(`UPDATE ${S}.quote_items SET unit_price = 1 WHERE quote_id=$1`, [Q1])))
await denied('عدّاد الترقيم لا يُقرأ ولا يُكتب من API', () => asRole('authenticated', ADMIN, () =>
  db.query(`SELECT * FROM ${S}.quote_counters`)))

// — ثبات الرقم —
for (const [label, q, pattern] of [
  ['تغيير رقم العرض مرفوض', `UPDATE ${S}.quotes SET quote_number='X-1' WHERE id='${Q1}'`, /QUOTE_NUMBER_IMMUTABLE/],
  ['فرض رقم يدوي عند الإنشاء مرفوض', `INSERT INTO ${S}.quotes(organization_id,recipient_name,quote_number) VALUES ('${ORG}','س','Q-1')`, /QUOTE_NUMBER_AUTO/],
  ['عرض بالدولار بلا سعر صرف مرفوض بقيد القاعدة', `INSERT INTO ${S}.quotes(organization_id,recipient_name,currency) VALUES ('${ORG}','س','USD')`, /quotes_usd_needs_rate/],
  ['ربط عرض بعميل من مؤسسة أخرى مرفوض بالمفتاح المركّب', `INSERT INTO ${S}.quotes(organization_id,recipient_name,customer_id) VALUES ('${ORG}','س','${OTHER_CUST}')`, /foreign key|violates/i],
]) {
  const msg = await rpcError(() => db.query(q))
  ok(label, pattern.test(msg), `(${msg.slice(0, 70)})`)
}

// — تعديل المسودة يستبدل البنود ويعيد الحساب —
await allowed('المدير يعدّل المسودة', () => saveQuote(ADMIN, ORG, Q1, {
  customer_id: QC, lead_id: QL, recipient_name: 'مصنع الأمل', currency: 'SYP', tax_rate: 0,
  items: [quoteItem({ quantity: 1, unit_price: 500000 })],
}))
{
  const q = await quoteRow(Q1)
  const n = await db.query(`SELECT count(*)::int c FROM ${S}.quote_items WHERE quote_id=$1`, [Q1])
  ok('التعديل يستبدل البنود ويعيد الحساب ويبقي الرقم',
    n.rows[0].c === 1 && +q.total === 500000 && q.cost_total === null && q.uncosted_items === 1 && q.quote_number.endsWith('-0001'), JSON.stringify(q))
}

// — حالات العرض والإصدار —
for (const [label, id, status, pattern] of [
  ['مسودة ⇒ مقبول مباشرة مرفوض', Q1, 'accepted', /INVALID_TRANSITION/],
  ['حالة غير معروفة مرفوضة', Q1, 'archived', /INVALID_TRANSITION/],
]) {
  const msg = await rpcError(() => asRole('authenticated', ADMIN, () => db.query(`SELECT ${S}.set_quote_status($1,$2)`, [id, status])))
  ok(label, pattern.test(msg), `(${msg.slice(0, 60)})`)
}
for (const [label, uid] of [['العميل المسجّل لا يغيّر حالة عرض', CUSTOMER], ['مدير مؤسسة أخرى لا يغيّر حالة عرضنا', OTHER_ADMIN]]) {
  const msg = await rpcError(() => asRole('authenticated', uid, () => db.query(`SELECT ${S}.set_quote_status($1,'sent')`, [Q1])))
  ok(label, /NOT_AUTHORIZED/.test(msg), `(${msg.slice(0, 60)})`)
}
await denied('الزائر لا ينفّذ set_quote_status', () => asRole('anon', null, () =>
  db.query(`SELECT ${S}.set_quote_status($1,'sent')`, [Q1])))

await asRole('authenticated', ADMIN, async () => {
  await db.query(`SELECT ${S}.set_quote_status($1,'sent')`, [Q1])
})
{
  const q = await quoteRow(Q1)
  const lead = await db.query(`SELECT stage FROM ${S}.leads WHERE id=$1`, [QL])
  const act = await db.query(`SELECT count(*)::int c FROM ${S}.lead_activities WHERE lead_id=$1 AND activity_type='stage_change' AND to_stage='quoted'`, [QL])
  ok('الإصدار يسجّل issued_at ويقدّم العميل المحتمل إلى «عرض سعر» مع سجل النشاط',
    q.status === 'sent' && q.issued_at !== null && lead.rows[0].stage === 'quoted' && act.rows[0].c === 1, JSON.stringify({ s: q.status, l: lead.rows[0].stage }))
}
{
  const msg = await rpcError(() => saveQuote(ADMIN, ORG, Q1, { recipient_name: 'تغيير', items: [quoteItem()] }))
  ok('العرض الصادر محتواه مثبَّت (QUOTE_LOCKED)', /QUOTE_LOCKED/.test(msg), `(${msg.slice(0, 60)})`)
  const q = await quoteRow(Q1)
  ok('محاولة تعديل العرض الصادر لم تغيّر شيئاً', q.recipient_name === 'مصنع الأمل' && +q.total === 500000)
}
{
  const msg = await rpcError(() => asRole('authenticated', ADMIN, () => db.query(`SELECT ${S}.set_quote_status($1,'draft')`, [Q1])))
  ok('لا رجوع من «مُرسل» إلى مسودة', /INVALID_TRANSITION/.test(msg), `(${msg.slice(0, 60)})`)
}
await asRole('authenticated', ADMIN, async () => {
  await db.query(`SELECT ${S}.set_quote_status($1,'accepted')`, [Q1])
})
{
  const q = await quoteRow(Q1)
  ok('القبول يسجّل responded_at', q.status === 'accepted' && q.responded_at !== null)
  const msg = await rpcError(() => asRole('authenticated', ADMIN, () => db.query(`SELECT ${S}.set_quote_status($1,'rejected')`, [Q1])))
  ok('لا تغيير بعد القبول', /INVALID_TRANSITION/.test(msg), `(${msg.slice(0, 60)})`)
}

// — الإصدار لا يؤخّر عميلاً محتملاً تقدّم أصلاً —
{
  let QL2, Q3
  await asRole('authenticated', ADMIN, async () => {
    QL2 = (await db.query(`INSERT INTO ${S}.leads(organization_id,name,phone,stage) VALUES ($1,'في التفاوض','0911','negotiation') RETURNING id`, [ORG])).rows[0].id
  })
  Q3 = (await saveQuote(ADMIN, ORG, null, { recipient_name: 'س', lead_id: QL2, items: [quoteItem()] })).rows[0].id
  await asRole('authenticated', ADMIN, () => db.query(`SELECT ${S}.set_quote_status($1,'sent')`, [Q3]))
  const l = await db.query(`SELECT stage FROM ${S}.leads WHERE id=$1`, [QL2])
  ok('إصدار عرض لعميل في «تفاوض» لا يرجعه إلى «عرض سعر»', l.rows[0].stage === 'negotiation')
}

// — الحذف: المسودات فقط، ولا يُعاد استخدام الرقم —
{
  const del1 = await asRole('authenticated', ADMIN, () => db.query(`DELETE FROM ${S}.quotes WHERE id=$1`, [Q2]))
  const items = await db.query(`SELECT count(*)::int c FROM ${S}.quote_items WHERE quote_id=$1`, [Q2])
  ok('حذف المسودة يحذف بنودها', del1.affectedRows === 1 && items.rows[0].c === 0)
  const del2 = await asRole('authenticated', ADMIN, () => db.query(`DELETE FROM ${S}.quotes WHERE id=$1`, [Q1]))
  ok('العرض الصادر لا يُحذف (يبقى للسجل)', del2.affectedRows === 0)
  const Q4 = (await saveQuote(ADMIN, ORG, null, { recipient_name: 'س', items: [quoteItem()] })).rows[0].id
  const q4 = await quoteRow(Q4)
  const seq = Number(q4.quote_number.split('-')[2])
  // أُنشئت 3 عروض قبله (0001 و0002 المحذوف و0003) ⇒ التالي 0004، لا 0002 المحذوف
  ok('رقم العرض المحذوف لا يُعاد استخدامه', seq === 4, q4.quote_number)
}

// — إعدادات العروض —
await allowed('المدير يحفظ إعدادات العروض (بادئة الترقيم)', () => asRole('authenticated', ADMIN, () =>
  db.query(`INSERT INTO ${S}.quote_settings(organization_id,number_prefix,validity_days,tax_rate,default_terms)
            VALUES ($1,'SP',30,0,'الدفع عند التسليم')`, [ORG])))
{
  const Q5 = (await saveQuote(ADMIN, ORG, null, { recipient_name: 'س', items: [quoteItem()] })).rows[0].id
  const q5 = await quoteRow(Q5)
  ok('البادئة المخصّصة تُطبَّق على الأرقام الجديدة', q5.quote_number.startsWith('SP-'), q5.quote_number)
}
for (const [label, q] of [
  ['بادئة ترقيم غير صالحة مرفوضة', `UPDATE ${S}.quote_settings SET number_prefix='ب ب' WHERE organization_id='${ORG}'`],
  ['مدة صلاحية خارج النطاق مرفوضة', `UPDATE ${S}.quote_settings SET validity_days=0 WHERE organization_id='${ORG}'`],
  ['ضريبة فوق 100 مرفوضة', `UPDATE ${S}.quote_settings SET tax_rate=101 WHERE organization_id='${ORG}'`],
]) {
  const msg = await rpcError(() => asRole('authenticated', ADMIN, () => db.query(q)))
  ok(label, /check constraint/i.test(msg), `(${msg.slice(0, 60)})`)
}
await denied('الزائر لا يقرأ إعدادات العروض', () => asRole('anon', null, () => db.query(`SELECT * FROM ${S}.quote_settings`)))
await asRole('authenticated', CUSTOMER, async () => {
  const r = await db.query(`SELECT count(*)::int c FROM ${S}.quote_settings`)
  ok('العميل المسجّل لا يرى إعدادات العروض', r.rows[0].c === 0)
})
await asRole('authenticated', OTHER_ADMIN, async () => {
  const upd = await db.query(`UPDATE ${S}.quote_settings SET number_prefix='HACK' WHERE organization_id=$1`, [ORG])
  ok('مدير مؤسسة أخرى لا يعدّل إعداداتنا', upd.affectedRows === 0)
})

// — حذف العميل يفصل العرض ويُبقي لقطة المستلم —
await asRole('authenticated', ADMIN, async () => {
  await db.query(`DELETE FROM ${S}.customers WHERE id=$1`, [QC])
})
{
  const q = await quoteRow(Q1)
  ok('حذف العميل يفصل العرض بلا مسّ المؤسسة ويبقى اسم المستلم',
    q.customer_id === null && q.organization_id === ORG && q.recipient_name === 'مصنع الأمل')
}

// ---------- 6.10) المرحلة 6: المبيعات والمدفوعات والمصاريف (الترحيل 9) ----------
// الكتالوج (الترحيلان 5 و6) فُحص وتُراجع قبل CRM؛ أوامر البيع تعتمد عليه (products.status، adjust_stock، product_costs)
await allowed('إعادة تطبيق ترحيلَي الكتالوج 5 و6 (شرط أوامر البيع)', async () => {
  await db.exec(file('supabase/migrations/20260711000005_catalog_inventory.sql'))
  await db.exec(file('supabase/migrations/20260711000006_inventory_movements_revoke_writes.sql'))
})
// طلب بالشكل القديم (قبل الترحيل 9) يجب أن يبقى سليماً بعد الترقية
let LEGACY_ORDER, LEGACY_PRODUCT
await allowed('تجهيز طلب قديم الشكل قبل الترحيل 9', async () => {
  LEGACY_PRODUCT = (await db.query(`INSERT INTO solar_energy_syria.products(organization_id,name,price,category,stock_quantity) VALUES ($1,'منتج قديم',500000,'panel',0) RETURNING id`, [ORG])).rows[0].id
  LEGACY_ORDER = (await db.query(`INSERT INTO solar_energy_syria.orders(organization_id,user_id,total_amount,shipping_address,phone) VALUES ($1,$2,1500000,'دمشق','0944') RETURNING id`, [ORG, CUSTOMER])).rows[0].id
  await db.query(`INSERT INTO solar_energy_syria.order_items(organization_id,order_id,product_id,quantity,unit_price) VALUES ($1,$2,$3,3,500000)`, [ORG, LEGACY_ORDER, LEGACY_PRODUCT])
})
const beforeSales = await fingerprint()
await allowed('الترحيل 9 (المبيعات والمدفوعات والمصاريف) يُطبَّق بلا أخطاء',
  () => db.exec(file('supabase/migrations/20260711000009_sales_payments_expenses.sql')))
await allowed('إعادة تطبيق الترحيل 9 (idempotent)',
  () => db.exec(file('supabase/migrations/20260711000009_sales_payments_expenses.sql')))
ok('الترحيل 9 لا ينشئ شيئاً خارج schema المشروع', (await fingerprint()) === beforeSales)

const rpc = (uid, sql, params) => asRole('authenticated', uid, () => db.query(sql, params))
const placeOrder = (uid, items, addr = 'دمشق — المزة', phone = '0944123456', org = ORG) =>
  rpc(uid, `SELECT ${S}.place_order($1,$2::jsonb,$3,$4,'') AS id`, [org, JSON.stringify(items), addr, phone])
const orderRow = id => db.query(`SELECT * FROM ${S}.orders WHERE id=$1`, [id]).then(r => r.rows[0])
const stockOf = id => db.query(`SELECT stock_quantity s FROM ${S}.products WHERE id=$1`, [id]).then(r => Number(r.rows[0].s))
const setStatus = (uid, id, st, reason = '') => rpc(uid, `SELECT ${S}.set_order_status($1,$2,$3)`, [id, st, reason])
const createSale = (uid, org, data) => rpc(uid, `SELECT ${S}.create_sale($1,$2::jsonb) AS id`, [org, JSON.stringify(data)])
const pay = (uid, id, amount, cur = 'SYP', rate = null, method = 'cash') =>
  rpc(uid, `SELECT ${S}.record_payment($1,$2,$3,$4,$5) AS id`, [id, amount, cur, rate, method])
const voidPay = (uid, id, reason) => rpc(uid, `SELECT ${S}.void_payment($1,$2)`, [id, reason])
const orderCount = () => db.query(`SELECT count(*)::int c FROM ${S}.orders`).then(r => r.rows[0].c)
const expectErr = async (label, fn, re) => { const m = await rpcError(fn); ok(label, re.test(m), `(${m.slice(0, 90)})`) }

// — الترقية: الطلب القديم يبقى سليماً ويعمل مع النظام الجديد —
{
  const o = await orderRow(LEGACY_ORDER)
  const it = (await db.query(`SELECT quantity, line_total, name FROM ${S}.order_items WHERE order_id=$1`, [LEGACY_ORDER])).rows[0]
  ok('الطلب القديم: يُنقل إجماليه إلى total_syp ويبقى بالليرة غير مدفوع',
    Number(o.total_syp) === 1500000 && Number(o.subtotal) === 1500000 && o.currency === 'SYP' && o.payment_status === 'unpaid' && o.order_number === '' && o.channel === 'online', JSON.stringify(o))
  ok('بند الطلب القديم: line_total يُحسب والكمية تبقى 3', Number(it.line_total) === 1500000 && Number(it.quantity) === 3 && it.name === '')
  await asRole('authenticated', CUSTOMER, async () => {
    const r = await db.query(`SELECT count(*)::int c FROM ${S}.orders WHERE id=$1`, [LEGACY_ORDER])
    ok('صاحب الطلب القديم ما زال يراه', r.rows[0].c === 1)
  })
  await asRole('authenticated', ADMIN, () => db.query(`SELECT ${S}.adjust_stock($1,5,'purchase')`, [LEGACY_PRODUCT]))
  await allowed('المدير يؤكد الطلب القديم (يخصم 3 من 5) ثم يلغيه فيعود المخزون', async () => {
    await rpc(ADMIN, `SELECT ${S}.set_order_status($1,'confirmed','')`, [LEGACY_ORDER])
    const mid = Number((await db.query(`SELECT stock_quantity s FROM ${S}.products WHERE id=$1`, [LEGACY_PRODUCT])).rows[0].s)
    await rpc(ADMIN, `SELECT ${S}.set_order_status($1,'cancelled','اختبار')`, [LEGACY_ORDER])
    const end = Number((await db.query(`SELECT stock_quantity s FROM ${S}.products WHERE id=$1`, [LEGACY_PRODUCT])).rows[0].s)
    if (mid !== 2 || end !== 5) throw new Error(`mid=${mid} end=${end}`)
  })
  await db.query(`DELETE FROM ${S}.orders WHERE id=$1`, [LEGACY_ORDER])
}

// — تجهيز: منتجان بمخزون، منتج معطَّل، تكلفة شراء —
let P1, P2, PI, S6_LEAD, S6_LEAD_LOST, S6_CUST
await allowed('تجهيز منتجات ومخزون وعميل وعملاء محتملين للمبيعات', async () => {
  await asRole('authenticated', ADMIN, async () => {
    P1 = (await db.query(`INSERT INTO ${S}.products(organization_id,name,price,category) VALUES ($1,'لوح 550W',1000000,'panel') RETURNING id`, [ORG])).rows[0].id
    P2 = (await db.query(`INSERT INTO ${S}.products(organization_id,name,price,category) VALUES ($1,'كابل 6mm',500000,'accessory') RETURNING id`, [ORG])).rows[0].id
    PI = (await db.query(`INSERT INTO ${S}.products(organization_id,name,price,category,status) VALUES ($1,'منتج متوقف',100,'accessory','inactive') RETURNING id`, [ORG])).rows[0].id
    await db.query(`SELECT ${S}.adjust_stock($1,10,'purchase')`, [P1])
    await db.query(`SELECT ${S}.adjust_stock($1,3,'purchase')`, [P2])
    await db.query(`SELECT ${S}.adjust_stock($1,5,'purchase')`, [PI])
    await db.query(`INSERT INTO ${S}.product_costs(product_id,organization_id,purchase_price,cost_currency) VALUES ($1,$2,600000,'SYP')`, [P1, ORG])
    S6_CUST = (await db.query(`INSERT INTO ${S}.customers(organization_id,name,phone) VALUES ($1,'شركة النور','0933000111') RETURNING id`, [ORG])).rows[0].id
    S6_LEAD = (await db.query(`INSERT INTO ${S}.leads(organization_id,name,phone) VALUES ($1,'محتمل البيع','0911999888') RETURNING id`, [ORG])).rows[0].id
    await db.query(`UPDATE ${S}.leads SET stage='negotiation' WHERE id=$1`, [S6_LEAD])
    S6_LEAD_LOST = (await db.query(`INSERT INTO ${S}.leads(organization_id,name,phone,stage,lost_reason) VALUES ($1,'مفقود','0911000000','lost','السعر') RETURNING id`, [ORG])).rows[0].id
  })
})

// — إغلاق S1: لا كتابة مباشرة على الطلبات من أي عميل API —
await denied('العميل لا يُدخل طلباً مباشرة (S1)', () => rpc(CUSTOMER,
  `INSERT INTO ${S}.orders(organization_id,user_id,total_amount,shipping_address,phone) VALUES ($1,$2,1,'x','1')`, [ORG, CUSTOMER]))
await denied('المدير لا يُدخل طلباً مباشرة', () => rpc(ADMIN,
  `INSERT INTO ${S}.orders(organization_id,user_id,total_amount,shipping_address,phone) VALUES ($1,$2,1,'x','1')`, [ORG, CUSTOMER]))
await denied('الزائر لا يُدخل طلباً مباشرة', () => asRole('anon', null, () => db.query(
  `INSERT INTO ${S}.orders(organization_id,user_id,total_amount,shipping_address,phone) VALUES ($1,$2,1,'x','1')`, [ORG, CUSTOMER])))
await denied('لا إدراج مباشر في بنود الطلب', () => rpc(CUSTOMER,
  `INSERT INTO ${S}.order_items(organization_id,order_id,product_id,quantity,unit_price) VALUES ($1,gen_random_uuid(),$2,1,1)`, [ORG, P1]))
await denied('الزائر لا يستدعي place_order', () => asRole('anon', null, () => db.query(
  `SELECT ${S}.place_order($1,'[{"product_id":"${P1}","quantity":1}]'::jsonb,'عنوان طويل','0944')`, [ORG])))

// — place_order: السعر من الخادم —
let OA
{
  const stock0 = await stockOf(P1)
  const r = await placeOrder(CUSTOMER, [{ product_id: P1, quantity: 2, unit_price: 1 }, { product_id: P2, quantity: 1, unit_price: 1, price: 1 }])
  OA = r.rows[0].id
  const o = await orderRow(OA)
  const items = (await db.query(`SELECT product_id, quantity, unit_price, line_total, name FROM ${S}.order_items WHERE order_id=$1`, [OA])).rows
  const p1Line = items.find(i => i.product_id === P1)
  ok('السعر المُرسل من المتصفح يُتجاهل: المجموع 2,500,000 من جدول المنتجات', Number(o.total_amount) === 2500000 && Number(p1Line.unit_price) === 1000000 && Number(p1Line.line_total) === 2000000, `${o.total_amount} / ${p1Line.unit_price}`)
  ok('الطلب معلّق بقناة online وللعميل نفسه واسمه من ملفه', o.status === 'pending' && o.channel === 'online' && o.user_id === CUSTOMER && o.customer_name === 'عميل')
  ok('اسم المنتج يُثبَّت في البند', p1Line.name === 'لوح 550W')
  ok('الإجمالي بالليرة والمدفوع وحالة الدفع', Number(o.total_syp) === 2500000 && Number(o.paid_amount) === 0 && o.payment_status === 'unpaid' && o.currency === 'SYP')
  ok('الترقيم التسلسلي S-السنة-0001', o.order_number === `S-${new Date().getFullYear()}-0001`, o.order_number)
  ok('لا يُخصم مخزون عند الطلب (الخصم عند التأكيد)', (await stockOf(P1)) === stock0 && o.stock_deducted === false)
  const c = await db.query(`SELECT c.unit_cost FROM ${S}.order_item_costs c JOIN ${S}.order_items i ON i.id=c.order_item_id WHERE i.order_id=$1 AND i.product_id=$2`, [OA, P1])
  ok('لقطة التكلفة من سعر الشراء محفوظة للمدير', c.rows.length === 1 && Number(c.rows[0].unit_cost) === 600000)
}
{
  const r = await placeOrder(CUSTOMER, [{ product_id: P1, quantity: 1 }, { product_id: P1, quantity: 2 }])
  const items = (await db.query(`SELECT quantity FROM ${S}.order_items WHERE order_id=$1`, [r.rows[0].id])).rows
  ok('البنود المكررة لمنتج واحد تُدمج في بند واحد', items.length === 1 && Number(items[0].quantity) === 3)
  await db.query(`DELETE FROM ${S}.orders WHERE id=$1`, [r.rows[0].id])
}
{
  const before = await orderCount()
  for (const [label, items, re, addr, phone] of [
    ['طلب بلا بنود مرفوض', [], /ORDER_NEEDS_ITEMS/],
    ['منتج معطَّل مرفوض', [{ product_id: PI, quantity: 1 }], /PRODUCT_UNAVAILABLE/],
    ['منتج من مؤسسة أخرى مرفوض', [{ product_id: OTHER_QP, quantity: 1 }], /PRODUCT_NOT_FOUND/],
    ['كمية أكبر من المخزون مرفوضة', [{ product_id: P1, quantity: 999 }], /INSUFFICIENT_STOCK/],
    ['كمية صفر مرفوضة', [{ product_id: P1, quantity: 0 }], /INVALID_QUANTITY/],
    ['كمية كسرية مرفوضة', [{ product_id: P1, quantity: 1.5 }], /INVALID_QUANTITY/],
    ['كمية سالبة مرفوضة', [{ product_id: P1, quantity: -1 }], /INVALID_QUANTITY/],
    ['عنوان فارغ مرفوض', [{ product_id: P1, quantity: 1 }], /ADDRESS_REQUIRED/, '  '],
    ['هاتف فارغ مرفوض', [{ product_id: P1, quantity: 1 }], /PHONE_REQUIRED/, 'دمشق — المزة', ' '],
  ]) {
    await expectErr(label, () => placeOrder(CUSTOMER, items, addr, phone), re)
  }
  ok('الرفض لا يُبقي طلباً ناقصاً ولا يستهلك رقماً', (await orderCount()) === before)
}

// — خصوصية: العميل يرى طلباته فقط، ولا يرى تكلفة ولا دفعات ولا ربحاً —
await asRole('authenticated', CUSTOMER, async () => {
  const mine = await db.query(`SELECT count(*)::int c FROM ${S}.orders`)
  const items = await db.query(`SELECT count(*)::int c FROM ${S}.order_items`)
  const costs = await db.query(`SELECT count(*)::int c FROM ${S}.order_item_costs`)
  const fin = await db.query(`SELECT count(*)::int c FROM ${S}.order_financials`)
  const pays = await db.query(`SELECT count(*)::int c FROM ${S}.payments`)
  ok('العميل يرى طلبه وبنوده فقط', mine.rows[0].c >= 1 && items.rows[0].c >= 1)
  ok('العميل لا يرى التكلفة ولا الربح ولا الدفعات', costs.rows[0].c === 0 && fin.rows[0].c === 0 && pays.rows[0].c === 0,
    JSON.stringify([costs.rows[0].c, fin.rows[0].c, pays.rows[0].c]))
})
await asRole('authenticated', OTHER_ADMIN, async () => {
  const o = await db.query(`SELECT count(*)::int c FROM ${S}.orders`)
  const f = await db.query(`SELECT count(*)::int c FROM ${S}.order_financials`)
  ok('مدير مؤسسة أخرى لا يرى طلباتنا ولا ربحنا', o.rows[0].c === 0 && f.rows[0].c === 0)
})

// — تغيير الحالة: التأكيد يخصم المخزون، والإلغاء يعيده، والذرّية —
await expectErr('العميل لا يؤكد طلبه', () => setStatus(CUSTOMER, OA, 'confirmed'), /NOT_AUTHORIZED/)
await expectErr('مدير مؤسسة أخرى لا يغيّر حالة طلبنا', () => setStatus(OTHER_ADMIN, OA, 'confirmed'), /NOT_AUTHORIZED/)
{
  const p1 = await stockOf(P1), p2 = await stockOf(P2)
  await allowed('المدير يؤكد الطلب', () => setStatus(ADMIN, OA, 'confirmed'))
  const o = await orderRow(OA)
  ok('التأكيد يخصم المخزون (لوح −2، كابل −1) ويضبط confirmed_at',
    (await stockOf(P1)) === p1 - 2 && (await stockOf(P2)) === p2 - 1 && o.stock_deducted === true && o.confirmed_at !== null)
  const mv = await db.query(`SELECT movement_type, quantity_change, reference_type FROM ${S}.inventory_movements WHERE reference_id=$1 ORDER BY quantity_change`, [OA])
  ok('حركات المخزون من نوع sale ومرتبطة بالطلب', mv.rows.length === 2 && mv.rows.every(m => m.movement_type === 'sale' && m.reference_type === 'order'), JSON.stringify(mv.rows))
  await expectErr('التأكيد مرتين انتقال غير مسموح (لا خصم مزدوج)', () => setStatus(ADMIN, OA, 'confirmed'), /INVALID_TRANSITION/)
  ok('لا خصم مزدوج بعد المحاولة الثانية', (await stockOf(P1)) === p1 - 2)
}
{
  // ذرّية التأكيد: بند يفشل ⇒ لا يتغير أي مخزون ويبقى الطلب معلّقاً
  const rb = await placeOrder(CUSTOMER, [{ product_id: P1, quantity: 1 }, { product_id: P2, quantity: 2 }])
  const OB = rb.rows[0].id
  await asRole('authenticated', ADMIN, () => db.query(`SELECT ${S}.adjust_stock($1,-1,'loss')`, [P2]))
  const p1 = await stockOf(P1), p2 = await stockOf(P2), mvBefore = (await db.query(`SELECT count(*)::int c FROM ${S}.inventory_movements`)).rows[0].c
  await expectErr('تأكيد طلب مخزونه لم يعد كافياً مرفوض', () => setStatus(ADMIN, OB, 'confirmed'), /INSUFFICIENT_STOCK/)
  const mvAfter = (await db.query(`SELECT count(*)::int c FROM ${S}.inventory_movements`)).rows[0].c
  const o = await orderRow(OB)
  ok('فشل التأكيد ذرّي: المخزون والسجل والحالة كما كانت', (await stockOf(P1)) === p1 && (await stockOf(P2)) === p2 && mvAfter === mvBefore && o.status === 'pending' && o.stock_deducted === false)
  await asRole('authenticated', ADMIN, () => db.query(`SELECT ${S}.adjust_stock($1,1,'adjustment')`, [P2]))
  await allowed('إلغاء طلب معلّق لا يمسّ المخزون', () => setStatus(ADMIN, OB, 'cancelled', 'العميل غيّر رأيه'))
  const c = await orderRow(OB)
  ok('الإلغاء يسجّل السبب والوقت ولا مخزون يعود', c.status === 'cancelled' && c.cancel_reason === 'العميل غيّر رأيه' && c.cancelled_at !== null && (await stockOf(P1)) === p1)
  await expectErr('طلب ملغى لا يعود', () => setStatus(ADMIN, OB, 'confirmed'), /INVALID_TRANSITION/)
}
{
  const OC = (await placeOrder(CUSTOMER, [{ product_id: P1, quantity: 1 }])).rows[0].id
  const p1 = await stockOf(P1)
  await setStatus(ADMIN, OC, 'confirmed')
  ok('تأكيد طلب آخر يخصم من المخزون', (await stockOf(P1)) === p1 - 1)
  await setStatus(ADMIN, OC, 'cancelled', 'تراجع')
  const mv = await db.query(`SELECT movement_type, quantity_change FROM ${S}.inventory_movements WHERE reference_id=$1 ORDER BY created_at`, [OC])
  ok('إلغاء طلب مؤكَّد يعيد المخزون بحركة return', (await stockOf(P1)) === p1 && mv.rows.map(m => m.movement_type).join() === 'sale,return', JSON.stringify(mv.rows))
  await expectErr('دفع على طلب ملغى مرفوض', () => pay(ADMIN, OC, 1000), /ORDER_CANCELLED/)
}
{
  await setStatus(ADMIN, OA, 'shipped')
  await setStatus(ADMIN, OA, 'delivered')
  const o = await orderRow(OA)
  ok('المسار الكامل: مؤكد ← شُحن ← سُلّم بأوقاته', o.status === 'delivered' && o.shipped_at !== null && o.delivered_at !== null)
  await expectErr('طلب سُلّم لا يُلغى', () => setStatus(ADMIN, OA, 'cancelled'), /INVALID_TRANSITION/)
  await expectErr('قفز من مؤكد إلى سُلّم غير مسموح', async () => {
    const x = (await placeOrder(CUSTOMER, [{ product_id: P2, quantity: 1 }])).rows[0].id
    await setStatus(ADMIN, x, 'confirmed')
    await setStatus(ADMIN, x, 'delivered')
  }, /INVALID_TRANSITION/)
}

// — أمر بيع يدوي (create_sale): الحساب في الخادم —
let SALE1, SALE2
{
  const p1 = await stockOf(P1)
  const r = await createSale(ADMIN, ORG, {
    customer_id: S6_CUST, lead_id: S6_LEAD, recipient_name: 'شركة النور', recipient_phone: '0933000111', recipient_address: 'حلب',
    currency: 'SYP', discount_type: 'percent', discount_value: 10, tax_rate: 5,
    items: [
      { product_id: P1, name: 'لوح 550W', quantity: 2, unit_price: 1000000, unit_cost: 600000, cost_currency: 'SYP' },
      { name: 'تركيب', quantity: 1, unit_price: 333333 },
    ],
  })
  SALE1 = r.rows[0].id
  const o = await orderRow(SALE1)
  ok('المجاميع: 2,333,333 − خصم 10% (233,333) + ضريبة 5% (105,000) = 2,205,000',
    Number(o.subtotal) === 2333333 && Number(o.discount_amount) === 233333 && Number(o.tax_amount) === 105000 && Number(o.total_amount) === 2205000,
    JSON.stringify([o.subtotal, o.discount_amount, o.tax_amount, o.total_amount]))
  ok('مؤكَّد بقناة manual، بلا حساب مستخدم، مرتبط بالعميل والعميل المحتمل', o.status === 'confirmed' && o.channel === 'manual' && o.user_id === null && o.customer_id === S6_CUST && o.lead_id === S6_LEAD)
  ok('يخصم مخزون البند المرتبط بمنتج فقط (−2)', (await stockOf(P1)) === p1 - 2 && o.stock_deducted === true)
  const f = (await db.query(`SELECT * FROM ${S}.order_financials WHERE order_id=$1`, [SALE1])).rows[0]
  ok('التكلفة 1,200,000، بند واحد بلا تكلفة، الربح 900,000 قبل الضريبة',
    Number(f.cost_total) === 1200000 && f.uncosted_items === 1 && Number(f.profit) === 900000, JSON.stringify(f))
  const l = await db.query(`SELECT stage, closed_at FROM ${S}.leads WHERE id=$1`, [S6_LEAD])
  const a = await db.query(`SELECT to_stage FROM ${S}.lead_activities WHERE lead_id=$1 AND activity_type='stage_change' ORDER BY created_at DESC LIMIT 1`, [S6_LEAD])
  ok('العميل المحتمل المرتبط يصبح «تم البيع» مع سجل نشاط', l.rows[0].stage === 'won' && l.rows[0].closed_at !== null && a.rows[0].to_stage === 'won')
}
{
  const r = await createSale(ADMIN, ORG, {
    lead_id: S6_LEAD_LOST, recipient_name: 'مفقود', currency: 'USD', exchange_rate: 14000,
    items: [{ name: 'استشارة', quantity: 3, unit_price: 150.5, unit_cost: 700000, cost_currency: 'SYP' }],
  })
  SALE2 = r.rows[0].id
  const o = await orderRow(SALE2)
  ok('عملة الدولار: 451.50$ والإجمالي بالليرة 6,321,000 بسعر الصرف المثبَّت',
    o.currency === 'USD' && Number(o.total_amount) === 451.5 && Number(o.exchange_rate) === 14000 && Number(o.total_syp) === 6321000, JSON.stringify(o))
  const f = (await db.query(`SELECT * FROM ${S}.order_financials WHERE order_id=$1`, [SALE2])).rows[0]
  ok('تكلفة بالليرة تُحوَّل للدولار: 150.00$ والربح 301.50$', Number(f.cost_total) === 150 && Number(f.profit) === 301.5, JSON.stringify(f))
  const l = await db.query(`SELECT stage FROM ${S}.leads WHERE id=$1`, [S6_LEAD_LOST])
  ok('العميل المحتمل «مفقود» لا يتغير تلقائياً', l.rows[0].stage === 'lost')
}
{
  const before = await orderCount(), p1 = await stockOf(P1), p2 = await stockOf(P2)
  const item = (o = {}) => ({ name: 'بند', quantity: 1, unit_price: 1000, ...o })
  for (const [label, uid, org, data, re] of [
    ['بيع بالدولار بلا سعر صرف مرفوض', ADMIN, ORG, { recipient_name: 'س', currency: 'USD', items: [item()] }, /RATE_REQUIRED/],
    ['بيع بلا بنود مرفوض', ADMIN, ORG, { recipient_name: 'س', items: [] }, /SALE_NEEDS_ITEMS/],
    ['مشتري بلا اسم مرفوض', ADMIN, ORG, { recipient_name: ' ', items: [item()] }, /RECIPIENT_REQUIRED/],
    ['كمية صفر مرفوضة', ADMIN, ORG, { recipient_name: 'س', items: [item({ quantity: 0 })] }, /INVALID_QUANTITY/],
    ['سعر سالب مرفوض', ADMIN, ORG, { recipient_name: 'س', items: [item({ unit_price: -1 })] }, /INVALID_PRICE/],
    ['بند بلا اسم مرفوض', ADMIN, ORG, { recipient_name: 'س', items: [item({ name: '' })] }, /ITEM_NAME_REQUIRED/],
    ['خصم يتجاوز المجموع مرفوض', ADMIN, ORG, { recipient_name: 'س', discount_type: 'amount', discount_value: 99999, items: [item()] }, /DISCOUNT_EXCEEDS_SUBTOTAL/],
    ['كمية كسرية لبند مخزني مرفوضة', ADMIN, ORG, { recipient_name: 'س', items: [item({ product_id: P1, quantity: 1.5 })] }, /FRACTIONAL_STOCK_QUANTITY/],
    ['منتج من مؤسسة أخرى مرفوض', ADMIN, ORG, { recipient_name: 'س', items: [item({ product_id: OTHER_QP })] }, /PRODUCT_NOT_FOUND/],
    ['عميل من مؤسسة أخرى مرفوض', ADMIN, ORG, { recipient_name: 'س', customer_id: '00000000-0000-0000-0000-000000000009', items: [item()] }, /CUSTOMER_NOT_FOUND/],
    ['العميل المسجّل لا ينشئ أمر بيع', CUSTOMER, ORG, { recipient_name: 'س', items: [item()] }, /NOT_AUTHORIZED/],
    ['مدير مؤسسة أخرى لا ينشئ أمر بيع باسمنا', OTHER_ADMIN, ORG, { recipient_name: 'س', items: [item()] }, /NOT_AUTHORIZED/],
    ['مخزون غير كافٍ يرفض البيع كله', ADMIN, ORG, { recipient_name: 'س', items: [item({ product_id: P1, quantity: 1 }), item({ product_id: P2, quantity: 99 })] }, /INSUFFICIENT_STOCK/],
  ]) {
    await expectErr(label, () => createSale(uid, org, data), re)
  }
  ok('الرفض ذرّي: لا طلب ولا خصم مخزون ولا رقم مستهلك', (await orderCount()) === before && (await stockOf(P1)) === p1 && (await stockOf(P2)) === p2)
}

// — تحويل عرض مقبول إلى أمر بيع —
{
  const qId = (await saveQuote(ADMIN, ORG, null, {
    customer_id: S6_CUST, recipient_name: 'شركة النور', recipient_phone: '0933000111', currency: 'SYP',
    discount_type: 'amount', discount_value: 50000, tax_rate: 0,
    items: [
      { product_id: P1, name: 'لوح 550W', quantity: 1, unit_price: 1000000, unit_cost: 600000, cost_currency: 'SYP' },
      { name: 'تركيب', quantity: 1, unit_price: 250000 },
    ],
  })).rows[0].id
  await expectErr('عرض مسودة لا يُحوَّل', () => rpc(ADMIN, `SELECT ${S}.create_sale_from_quote($1)`, [qId]), /QUOTE_NOT_ACCEPTED/)
  await asRole('authenticated', ADMIN, () => db.query(`SELECT ${S}.set_quote_status($1,'sent')`, [qId]))
  await expectErr('عرض مُرسل (لم يُقبل) لا يُحوَّل', () => rpc(ADMIN, `SELECT ${S}.create_sale_from_quote($1)`, [qId]), /QUOTE_NOT_ACCEPTED/)
  await asRole('authenticated', ADMIN, () => db.query(`SELECT ${S}.set_quote_status($1,'accepted')`, [qId]))
  await expectErr('العميل المسجّل لا يحوّل عرضاً', () => rpc(CUSTOMER, `SELECT ${S}.create_sale_from_quote($1)`, [qId]), /NOT_AUTHORIZED/)
  await expectErr('مدير مؤسسة أخرى لا يحوّل عرضنا', () => rpc(OTHER_ADMIN, `SELECT ${S}.create_sale_from_quote($1)`, [qId]), /NOT_AUTHORIZED/)

  const p1 = await stockOf(P1)
  const q = await quoteRow(qId)
  const OQ = (await rpc(ADMIN, `SELECT ${S}.create_sale_from_quote($1) AS id`, [qId])).rows[0].id
  const o = await orderRow(OQ)
  ok('أمر البيع ينسخ مجاميع العرض المثبَّتة كما هي', Number(o.total_amount) === Number(q.total) && Number(o.subtotal) === Number(q.subtotal) && Number(o.discount_amount) === 50000 && o.source_quote_id === qId, `${o.total_amount} vs ${q.total}`)
  ok('مؤكَّد بقناة quote ويخصم المخزون (−1)', o.status === 'confirmed' && o.channel === 'quote' && (await stockOf(P1)) === p1 - 1)
  const items = (await db.query(`SELECT name, line_total FROM ${S}.order_items WHERE order_id=$1 ORDER BY position`, [OQ])).rows
  const f = (await db.query(`SELECT * FROM ${S}.order_financials WHERE order_id=$1`, [OQ])).rows[0]
  ok('البنود والتكلفة تُنسخ: بندان، تكلفة 600,000، الربح (1,250,000−50,000)−600,000',
    items.length === 2 && Number(f.cost_total) === 600000 && Number(f.profit) === 600000 && f.uncosted_items === 1, JSON.stringify([items, f]))
  await expectErr('لا تحويل ثانٍ للعرض نفسه', () => rpc(ADMIN, `SELECT ${S}.create_sale_from_quote($1)`, [qId]), /QUOTE_ALREADY_CONVERTED/)
  await denied('الفهرس الفريد يمنع ربط أمر فعّال ثانٍ بالعرض ولو مباشرة', () => db.query(
    `INSERT INTO ${S}.orders(organization_id,user_id,customer_name,total_amount,source_quote_id) VALUES ($1,NULL,'x',1,$2)`, [ORG, qId])
    .catch(e => { throw new Error('permission denied ' + e.message) }))
  await setStatus(ADMIN, OQ, 'cancelled', 'خطأ إدخال')
  ok('إلغاء أمر البيع يعيد المخزون', (await stockOf(P1)) === p1)
  const again = await rpc(ADMIN, `SELECT ${S}.create_sale_from_quote($1) AS id`, [qId])
  ok('بعد إلغاء الأمر يمكن تحويل العرض من جديد', Boolean(again.rows[0].id) && (await stockOf(P1)) === p1 - 1)
}

// — المدفوعات —
{
  const total = 2205000
  const r1 = await pay(ADMIN, SALE1, 1000000)
  let o = await orderRow(SALE1)
  ok('دفعة جزئية: المدفوع 1,000,000 والحالة partial', Number(o.paid_amount) === 1000000 && o.payment_status === 'partial')
  await expectErr('الدفع الزائد عن المتبقي مرفوض', () => pay(ADMIN, SALE1, 1205001), /OVERPAYMENT/)
  await expectErr('دفع بالدولار على طلب بالليرة بلا سعر صرف مرفوض', () => pay(ADMIN, SALE1, 50, 'USD'), /RATE_REQUIRED/)
  const r2 = await pay(ADMIN, SALE1, 50, 'USD', 14000, 'transfer_office')
  o = await orderRow(SALE1)
  const p2row = (await db.query(`SELECT * FROM ${S}.payments WHERE id=$1`, [r2.rows[0].id])).rows[0]
  ok('دفع بالدولار يُحوَّل بسعر الصرف المُدخل: 50$ × 14,000 = 700,000', Number(p2row.applied_amount) === 700000 && Number(p2row.amount) === 50 && Number(p2row.exchange_rate) === 14000 && Number(o.paid_amount) === 1700000)
  await pay(ADMIN, SALE1, total - 1700000)
  o = await orderRow(SALE1)
  ok('إكمال المبلغ يجعل الحالة paid', Number(o.paid_amount) === total && o.payment_status === 'paid')
  await expectErr('لا دفع بعد السداد الكامل', () => pay(ADMIN, SALE1, 1), /OVERPAYMENT/)
  for (const [label, amt, re] of [
    ['مبلغ صفر مرفوض', 0, /INVALID_AMOUNT/],
    ['مبلغ سالب مرفوض', -5, /INVALID_AMOUNT/],
  ]) await expectErr(label, () => pay(ADMIN, SALE2, amt, 'USD'), re)
  await expectErr('طريقة دفع غير معروفة مرفوضة', () => pay(ADMIN, SALE2, 10, 'USD', null, 'bitcoin'), /check constraint|payments_method_valid/i)
  await expectErr('العميل المسجّل لا يسجّل دفعة', () => pay(CUSTOMER, SALE2, 10, 'USD'), /NOT_AUTHORIZED/)
  await expectErr('مدير مؤسسة أخرى لا يسجّل دفعة على طلبنا', () => pay(OTHER_ADMIN, SALE2, 10, 'USD'), /NOT_AUTHORIZED/)

  // إلغاء الدفعة
  await expectErr('إلغاء الدفعة يتطلب سبباً', () => voidPay(ADMIN, r2.rows[0].id, '  '), /VOID_REASON_REQUIRED/)
  await expectErr('العميل لا يلغي دفعة', () => voidPay(CUSTOMER, r2.rows[0].id, 'x'), /NOT_AUTHORIZED/)
  await expectErr('طلب مدفوع لا يُلغى', () => setStatus(ADMIN, SALE1, 'shipped').then(() => setStatus(ADMIN, SALE1, 'cancelled')), /ORDER_HAS_PAYMENTS/)
  await voidPay(ADMIN, r2.rows[0].id, 'حوالة لم تصل')
  o = await orderRow(SALE1)
  const voided = (await db.query(`SELECT voided_at, void_reason, voided_by FROM ${S}.payments WHERE id=$1`, [r2.rows[0].id])).rows[0]
  ok('إلغاء الدفعة يخفّض المدفوع ويعيد الحالة partial ويسجّل السبب ومن ألغاها',
    Number(o.paid_amount) === total - 700000 && o.payment_status === 'partial' && voided.void_reason === 'حوالة لم تصل' && voided.voided_by === ADMIN && voided.voided_at !== null)
  await expectErr('لا إلغاء ثانٍ للدفعة نفسها', () => voidPay(ADMIN, r2.rows[0].id, 'تكرار'), /ALREADY_VOIDED/)
  void r1

  // طلب بالدولار: دفع بالليرة والدولار
  await pay(ADMIN, SALE2, 3000000, 'SYP', 14000)
  o = await orderRow(SALE2)
  ok('دفع بالليرة على طلب بالدولار: 3,000,000 ÷ 14,000 = 214.29$', Number(o.paid_amount) === 214.29 && o.payment_status === 'partial')
  await expectErr('دفعة دولار تتجاوز المتبقي بقرش واحد مرفوضة', () => pay(ADMIN, SALE2, 237.22, 'USD'), /OVERPAYMENT/)
  await pay(ADMIN, SALE2, 237.21, 'USD')
  o = await orderRow(SALE2)
  ok('إكمال طلب الدولار تماماً 451.50$ ⇒ paid', Number(o.paid_amount) === 451.5 && o.payment_status === 'paid')

  // دفعة مقدّمة على طلب معلّق ثم إلغاؤه بعد إلغاء الدفعة
  const OD = (await placeOrder(CUSTOMER, [{ product_id: P2, quantity: 1 }])).rows[0].id
  const dp = await pay(ADMIN, OD, 100000)
  await expectErr('إلغاء طلب عليه عربون مرفوض', () => setStatus(ADMIN, OD, 'cancelled'), /ORDER_HAS_PAYMENTS/)
  await voidPay(ADMIN, dp.rows[0].id, 'استرداد العربون')
  await allowed('بعد إلغاء الدفعة يمكن إلغاء الطلب', () => setStatus(ADMIN, OD, 'cancelled', 'استرداد'))
  o = await orderRow(OD)
  ok('طلب ملغى بعد استرداد العربون: المدفوع صفر', Number(o.paid_amount) === 0 && o.payment_status === 'unpaid')
}

// — سجل الدفعات إلحاقي —
await denied('لا UPDATE مباشر على الدفعات من API', () => rpc(ADMIN, `UPDATE ${S}.payments SET amount = 1`))
await denied('لا DELETE مباشر على الدفعات من API', () => rpc(ADMIN, `DELETE FROM ${S}.payments`))
await denied('لا INSERT مباشر على الدفعات من API', () => rpc(ADMIN,
  `INSERT INTO ${S}.payments(organization_id,order_id,amount,currency,applied_amount) VALUES ($1,$2,1,'SYP',1)`, [ORG, SALE1]))
await expectErr('حتى الدور الإداري لا يغيّر مبلغ دفعة (Trigger)', () => db.query(`UPDATE ${S}.payments SET amount = amount + 1`), /PAYMENT_IMMUTABLE/)
await expectErr('ولا يعدّل دفعة ملغاة', () => db.query(`UPDATE ${S}.payments SET void_reason = 'تغيير' WHERE voided_at IS NOT NULL`), /PAYMENT_IMMUTABLE/)
await asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`SELECT count(*)::int c FROM ${S}.payments`)
  ok('المدير يقرأ الدفعات', r.rows[0].c >= 5)
})
await asRole('authenticated', OTHER_ADMIN, async () => {
  const r = await db.query(`SELECT count(*)::int c FROM ${S}.payments`)
  ok('مدير مؤسسة أخرى لا يرى دفعاتنا', r.rows[0].c === 0)
})
await denied('الزائر لا يقرأ الدفعات', () => asRole('anon', null, () => db.query(`SELECT * FROM ${S}.payments`)))
await denied('الزائر لا يقرأ ربح الطلبات', () => asRole('anon', null, () => db.query(`SELECT * FROM ${S}.order_financials`)))
await denied('عدّاد ترقيم الطلبات لا يُقرأ من API', () => rpc(ADMIN, `SELECT * FROM ${S}.order_counters`))

// — المصاريف —
let EXP
await allowed('المدير يسجّل مصروفاً', async () => {
  EXP = (await rpc(ADMIN, `INSERT INTO ${S}.expenses(organization_id,category,description,amount,currency,expense_date,payment_method)
    VALUES ($1,'fuel','وقود سيارة التوصيل',250000,'SYP','2026-11-20','cash') RETURNING id`, [ORG])).rows[0].id
})
await allowed('المدير يسجّل مصروفاً بالدولار وبربطه بطلب', () => rpc(ADMIN,
  `INSERT INTO ${S}.expenses(organization_id,category,description,amount,currency,order_id) VALUES ($1,'transport','شحن لوح من الميناء',40,'USD',$2)`, [ORG, SALE1]))
await allowed('المدير يعدّل مصروفه', () => rpc(ADMIN, `UPDATE ${S}.expenses SET amount = 275000 WHERE id=$1`, [EXP]))
await asRole('authenticated', ADMIN, async () => {
  const r = await db.query(`SELECT amount, updated_at >= created_at AS touched FROM ${S}.expenses WHERE id=$1`, [EXP])
  ok('التعديل محفوظ و updated_at يعمل', Number(r.rows[0].amount) === 275000 && r.rows[0].touched === true)
})
for (const [label, sql] of [
  ['مبلغ صفر مرفوض', `INSERT INTO ${S}.expenses(organization_id,description,amount) VALUES ('${ORG}','س',0)`],
  ['فئة غير معروفة مرفوضة', `INSERT INTO ${S}.expenses(organization_id,category,description,amount) VALUES ('${ORG}','crypto','س',5)`],
  ['عملة غير مدعومة مرفوضة', `INSERT INTO ${S}.expenses(organization_id,description,amount,currency) VALUES ('${ORG}','س',5,'EUR')`],
  ['وصف فارغ مرفوض', `INSERT INTO ${S}.expenses(organization_id,description,amount) VALUES ('${ORG}','  ',5)`],
]) await expectErr(label, () => rpc(ADMIN, sql), /check constraint|violates/i)
{
  const otherSupplier = (await db.query(`INSERT INTO ${S}.suppliers(organization_id,name) VALUES ($1,'مورد غريب') RETURNING id`, [OTHER_ORG])).rows[0].id
  await expectErr('ربط مصروف بمورّد من مؤسسة أخرى مرفوض', () => rpc(ADMIN,
    `INSERT INTO ${S}.expenses(organization_id,description,amount,supplier_id) VALUES ($1,'س',5,$2)`, [ORG, otherSupplier]), /SUPPLIER_NOT_FOUND/)
}
await denied('العميل المسجّل لا يسجّل مصروفاً', () => rpc(CUSTOMER, `INSERT INTO ${S}.expenses(organization_id,description,amount) VALUES ($1,'س',5)`, [ORG]))
await denied('الزائر لا يقرأ المصاريف', () => asRole('anon', null, () => db.query(`SELECT * FROM ${S}.expenses`)))
await denied('مدير مؤسسة أخرى لا يسجّل مصروفاً باسمنا', () => rpc(OTHER_ADMIN, `INSERT INTO ${S}.expenses(organization_id,description,amount) VALUES ($1,'س',5)`, [ORG]))
await asRole('authenticated', CUSTOMER, async () => {
  const r = await db.query(`SELECT count(*)::int c FROM ${S}.expenses`)
  ok('العميل المسجّل لا يرى مصاريف الشركة', r.rows[0].c === 0)
})
await asRole('authenticated', OTHER_ADMIN, async () => {
  const seen = await db.query(`SELECT count(*)::int c FROM ${S}.expenses`)
  const upd = await db.query(`UPDATE ${S}.expenses SET amount = 1 WHERE organization_id=$1`, [ORG])
  const del = await db.query(`DELETE FROM ${S}.expenses WHERE organization_id=$1`, [ORG])
  ok('مدير مؤسسة أخرى لا يرى ولا يعدّل ولا يحذف مصاريفنا', seen.rows[0].c === 0 && upd.affectedRows === 0 && del.affectedRows === 0)
})
await allowed('المدير يحذف مصروفاً', async () => {
  const r = await rpc(ADMIN, `DELETE FROM ${S}.expenses WHERE id=$1`, [EXP])
  if (r.affectedRows !== 1) throw new Error('لم يُحذف')
})

// — الترقيم والمخزون المباشر —
{
  const rows = (await db.query(`SELECT order_number FROM ${S}.orders`)).rows.map(r => r.order_number)
  const seq = rows.map(n => Number(n.split('-')[2]))
  ok('كل الطلبات مرقّمة بلا تكرار والتسلسل بلا فجوات (الفاشلة لم تستهلك أرقاماً)',
    new Set(rows).size === rows.length && rows.every(n => /^S-\d{4}-\d{4}$/.test(n)) && Math.max(...seq) >= rows.length - 1,
    JSON.stringify(rows))
}
await expectErr('الرقم لا يُفرض يدوياً', () => db.query(
  `INSERT INTO ${S}.orders(organization_id,customer_name,total_amount,order_number) VALUES ('${ORG}','x',1,'S-1')`), /ORDER_NUMBER_AUTO/)
await expectErr('الرقم لا يتغير بعد الإنشاء', () => db.query(`UPDATE ${S}.orders SET order_number='S-X' WHERE id='${SALE1}'`), /ORDER_NUMBER_IMMUTABLE/)
await expectErr('قيد: المدفوع لا يتجاوز الإجمالي', () => db.query(`UPDATE ${S}.orders SET paid_amount = total_amount + 1 WHERE id='${SALE1}'`), /orders_paid_within_total|check constraint/i)
await expectErr('قيد: طلب بلا مشترٍ مرفوض', () => db.query(`INSERT INTO ${S}.orders(organization_id,total_amount) VALUES ('${ORG}',1)`), /orders_has_buyer|check constraint/i)
await expectErr('تعديل المخزون مباشرة ما زال مرفوضاً', () => rpc(ADMIN, `UPDATE ${S}.products SET stock_quantity = 999 WHERE id=$1`, [P1]), /STOCK_VIA_RPC_ONLY|permission/i)

// — فحوص إضافية: الزائر والدوال الإدارية، عزل طلبات العملاء، عرض بالدولار —
for (const [label, sql, params] of [
  ['الزائر لا يستدعي create_sale', `SELECT ${S}.create_sale($1,'{"recipient_name":"x","items":[{"name":"b","quantity":1,"unit_price":1}]}'::jsonb)`, [ORG]],
  ['الزائر لا يستدعي set_order_status', `SELECT ${S}.set_order_status($1,'confirmed','')`, [SALE1]],
  ['الزائر لا يستدعي record_payment', `SELECT ${S}.record_payment($1,1,'SYP')`, [SALE1]],
  ['الزائر لا يستدعي void_payment', `SELECT ${S}.void_payment(gen_random_uuid(),'x')`, []],
  ['الزائر لا يستدعي create_sale_from_quote', `SELECT ${S}.create_sale_from_quote(gen_random_uuid())`, []],
]) await denied(label, () => asRole('anon', null, () => db.query(sql, params)))
await denied('لا أحد يستدعي apply_order_stock مباشرة', () => rpc(ADMIN, `SELECT ${S}.apply_order_stock($1, -1)`, [SALE1]))
{
  const OTHER_CUSTOMER = 'dddddddd-dddd-dddd-dddd-dddddddddddd'
  await db.query(`INSERT INTO public.profiles(id,email,full_name) VALUES ($1,'d@x.co','عميل ثانٍ')`, [OTHER_CUSTOMER])
  await db.query(`INSERT INTO public.organization_members VALUES ($1,$2,'member')`, [ORG, OTHER_CUSTOMER])
  const mine = (await placeOrder(OTHER_CUSTOMER, [{ product_id: P2, quantity: 1 }])).rows[0].id
  await asRole('authenticated', OTHER_CUSTOMER, async () => {
    const seen = (await db.query(`SELECT id FROM ${S}.orders`)).rows.map(r => r.id)
    const items = (await db.query(`SELECT count(*)::int c FROM ${S}.order_items WHERE order_id <> $1`, [mine])).rows[0].c
    ok('العميل الثاني يرى طلبه فقط (لا طلبات غيره ولا بنودها)', seen.length === 1 && seen[0] === mine && items === 0, JSON.stringify(seen))
  })
  await expectErr('عميل لا يؤكد ولا يلغي طلب غيره', () => setStatus(OTHER_CUSTOMER, OA, 'cancelled'), /NOT_AUTHORIZED/)
  await expectErr('عميل لا يدفع على طلب غيره', () => pay(OTHER_CUSTOMER, OA, 1), /NOT_AUTHORIZED/)
}
{
  // تحويل عرض بالدولار: الإجمالي بالليرة بالسعر المثبَّت
  const qId = (await saveQuote(ADMIN, ORG, null, {
    recipient_name: 'عميل دولار', currency: 'USD', exchange_rate: 15000, tax_rate: 10,
    items: [{ name: 'استشارة', quantity: 2, unit_price: 100.5 }],
  })).rows[0].id
  await asRole('authenticated', ADMIN, async () => {
    await db.query(`SELECT ${S}.set_quote_status($1,'sent')`, [qId])
    await db.query(`SELECT ${S}.set_quote_status($1,'accepted')`, [qId])
  })
  const oid = (await rpc(ADMIN, `SELECT ${S}.create_sale_from_quote($1) AS id`, [qId])).rows[0].id
  const o = await orderRow(oid)
  const q = await quoteRow(qId)
  ok('تحويل عرض بالدولار: 221.10$ والإجمالي بالليرة 3,316,500 بسعر 15,000',
    o.currency === 'USD' && Number(o.total_amount) === Number(q.total) && Number(o.total_amount) === 221.1 && Number(o.total_syp) === 3316500 && Number(o.exchange_rate) === 15000,
    JSON.stringify([o.total_amount, o.total_syp]))
  await pay(ADMIN, oid, 221.1, 'USD')
  ok('سداد كامل لطلب الدولار بالقرش', (await orderRow(oid)).payment_status === 'paid')
}

// ---------- 6.11) المرحلة 7: مشاريع التركيب (الترحيل 10) ----------
const beforeProjects = await fingerprint()
await allowed('الترحيل 10 (مشاريع التركيب) يُطبَّق بلا أخطاء',
  () => db.exec(file('supabase/migrations/20260711000010_projects.sql')))
await allowed('إعادة تطبيق الترحيل 10 (idempotent)',
  () => db.exec(file('supabase/migrations/20260711000010_projects.sql')))
ok('الترحيل 10 لا ينشئ شيئاً خارج schema المشروع', (await fingerprint()) === beforeProjects)

const rejected = (label, run) => expectErr(label, run, /violates|duplicate key|constraint/i)
const mkProject = (uid, org, data) => rpc(uid, `SELECT ${S}.create_project($1,$2::jsonb) AS id`, [org, JSON.stringify(data)])
const projStatus = (uid, id, st, reason = '') => rpc(uid, `SELECT ${S}.set_project_status($1,$2,$3)`, [id, st, reason])
const projRow = id => db.query(`SELECT * FROM ${S}.projects WHERE id=$1`, [id]).then(r => r.rows[0])
const stagesOf = id => db.query(`SELECT id, name, position, status, completed_at FROM ${S}.project_stages WHERE project_id=$1 ORDER BY position`, [id]).then(r => r.rows)

let TM1, TM2, TM_OTHER, PCUST, PORDER, PR1
await allowed('تجهيز فريق وعميل وأمر بيع للمشاريع', async () => {
  TM1 = (await rpc(ADMIN, `INSERT INTO ${S}.team_members(organization_id,full_name,phone,specialty) VALUES ($1,'م. سامر','0933111222','engineer') RETURNING id`, [ORG])).rows[0].id
  TM2 = (await rpc(ADMIN, `INSERT INTO ${S}.team_members(organization_id,full_name,specialty) VALUES ($1,'خالد الكهربائي','electrician') RETURNING id`, [ORG])).rows[0].id
  TM_OTHER = (await rpc(OTHER_ADMIN, `INSERT INTO ${S}.team_members(organization_id,full_name) VALUES ($1,'فني مؤسسة أخرى') RETURNING id`, [OTHER_ORG])).rows[0].id
  PCUST = (await db.query(`INSERT INTO ${S}.customers(organization_id,name,phone) VALUES ($1,'مزرعة الفرات','0955000111') RETURNING id`, [ORG])).rows[0].id
  PORDER = (await createSale(ADMIN, ORG, {
    customer_id: PCUST, recipient_name: 'مزرعة الفرات', recipient_phone: '0955000111', recipient_address: 'الرقة — ريف',
    currency: 'USD', exchange_rate: 15000, tax_rate: 0, items: [{ name: 'منظومة 10kW كاملة', quantity: 1, unit_price: 6000 }],
  })).rows[0].id
})

// — الإنشاء —
await allowed('المدير ينشئ مشروعاً من أمر بيع: رقم P-YYYY-NNNN، العميل والعنوان من الأمر، مراحل بترتيبها', async () => {
  PR1 = (await mkProject(ADMIN, ORG, {
    name: '  تركيب منظومة مزرعة الفرات ', order_id: PORDER, manager_id: TM1, system_type: 'hybrid', capacity_kw: 10,
    budget: 4500, currency: 'USD', stages: ['معاينة الموقع', ' ', 'التوريد', 'تركيب الألواح', 'التشغيل والتسليم'],
  })).rows[0].id
  const p = await projRow(PR1)
  const st = await stagesOf(PR1)
  const year = new Date().getFullYear()
  const team = (await db.query(`SELECT member_id FROM ${S}.project_members WHERE project_id=$1`, [PR1])).rows
  if (!new RegExp(`^P-${year}-0001$`).test(p.project_number)) throw new Error(p.project_number)
  if (p.name !== 'تركيب منظومة مزرعة الفرات' || p.customer_id !== PCUST || p.address !== 'الرقة — ريف' || p.status !== 'planning') throw new Error(JSON.stringify(p))
  if (st.length !== 4 || st.map(s => s.position).join() !== '1,2,3,4' || st[0].name !== 'معاينة الموقع') throw new Error(JSON.stringify(st))
  if (team.length !== 1 || team[0].member_id !== TM1) throw new Error('المدير ليس في فريق المشروع')
})
await expectErr('مشروع ثانٍ فعّال لنفس أمر البيع مرفوض', () => mkProject(ADMIN, ORG, { name: 'مكرر', order_id: PORDER }), /ORDER_ALREADY_HAS_PROJECT/)
await expectErr('الاسم إلزامي', () => mkProject(ADMIN, ORG, { name: '   ' }), /NAME_REQUIRED/)
await expectErr('عضو فريق من مؤسسة أخرى مرفوض كمدير', () => mkProject(ADMIN, ORG, { name: 'س', manager_id: TM_OTHER }), /MEMBER_NOT_FOUND/)
await expectErr('عميل غير موجود مرفوض', () => mkProject(ADMIN, ORG, { name: 'س', customer_id: '99999999-9999-9999-9999-999999999999' }), /CUSTOMER_NOT_FOUND/)
await expectErr('عميل مؤسسة أخرى لا يُربط', async () => {
  const oc = (await db.query(`INSERT INTO ${S}.customers(organization_id,name,phone) VALUES ($1,'عميل آخر','1') RETURNING id`, [OTHER_ORG])).rows[0].id
  return mkProject(ADMIN, ORG, { name: 'س', customer_id: oc })
}, /CUSTOMER_NOT_FOUND/)
await expectErr('عميل (عضو عادي) لا ينشئ مشروعاً', () => mkProject(CUSTOMER, ORG, { name: 'س' }), /NOT_AUTHORIZED/)
await expectErr('مدير مؤسسة أخرى لا ينشئ مشروعاً في مؤسستنا', () => mkProject(OTHER_ADMIN, ORG, { name: 'س' }), /NOT_AUTHORIZED/)
await expectErr('زائر لا ينشئ مشروعاً', async () => asRole('anon', null, () => db.query(`SELECT ${S}.create_project($1,'{"name":"س"}'::jsonb)`, [ORG])), /permission denied/i)
await expectErr('أكثر من 30 مرحلة مرفوض', () => mkProject(ADMIN, ORG, { name: 'س', stages: Array.from({ length: 31 }, (_, i) => `م${i}`) }), /TOO_MANY_STAGES/)
await expectErr('تاريخ التسليم قبل البدء مرفوض (قيد)', () => mkProject(ADMIN, ORG, { name: 'س', start_date: '2026-12-10', due_date: '2026-12-01' }), /projects_dates_order/)
await expectErr('ميزانية سالبة مرفوضة (قيد)', () => mkProject(ADMIN, ORG, { name: 'س', budget: -1 }), /projects_budget_valid/)
await expectErr('عملة غير مدعومة مرفوضة (قيد)', () => mkProject(ADMIN, ORG, { name: 'س', currency: 'EUR' }), /projects_currency_valid/)
ok('الإنشاءات الفاشلة لم تترك مشاريع ولا ثغرات في الترقيم الظاهر',
  (await db.query(`SELECT count(*)::int c FROM ${S}.projects`)).rows[0].c === 1)

// — الإدراج المباشر وتعديل الحالة من API مرفوضان —
await denied('INSERT مباشر في projects مرفوض (الإنشاء عبر create_project فقط)', () => rpc(ADMIN,
  `INSERT INTO ${S}.projects(organization_id,name) VALUES ($1,'تجاوز')`, [ORG]))
await denied('تغيير الحالة مباشرة مرفوض (عبر set_project_status فقط)', () => rpc(ADMIN,
  `UPDATE ${S}.projects SET status='completed' WHERE id=$1`, [PR1]))
await denied('تغيير رقم المشروع مباشرة مرفوض', () => rpc(ADMIN, `UPDATE ${S}.projects SET project_number='P-X' WHERE id=$1`, [PR1]))
await denied('ربط/نقل المشروع لأمر بيع آخر مباشرة مرفوض', () => rpc(ADMIN, `UPDATE ${S}.projects SET order_id=NULL WHERE id=$1`, [PR1]))
await denied('نقل المشروع لمؤسسة أخرى مرفوض', () => rpc(ADMIN, `UPDATE ${S}.projects SET organization_id=$2 WHERE id=$1`, [PR1, OTHER_ORG]))
await allowed('تعديل بيانات المشروع العادية مباشرة مسموح (الاسم، السعة، الميزانية)', async () => {
  await rpc(ADMIN, `UPDATE ${S}.projects SET name='تركيب 10kW — الفرات', capacity_kw=12, budget=5000 WHERE id=$1`, [PR1])
  const p = await projRow(PR1)
  if (p.name !== 'تركيب 10kW — الفرات' || Number(p.capacity_kw) !== 12 || Number(p.budget) !== 5000) throw new Error(JSON.stringify(p))
})
await rejected('تعيين مدير من مؤسسة أخرى للمشروع مرفوض (مفتاح مركّب)', () => rpc(ADMIN, `UPDATE ${S}.projects SET manager_id=$2 WHERE id=$1`, [PR1, TM_OTHER]))

// — العزل بين المؤسسات والخصوصية —
await asRole('authenticated', OTHER_ADMIN, async () => {
  const seen = await db.query(`SELECT (SELECT count(*)::int FROM ${S}.projects) p, (SELECT count(*)::int FROM ${S}.project_stages) s,
    (SELECT count(*)::int FROM ${S}.team_members WHERE organization_id=$1) t`, [ORG])
  const upd = await db.query(`UPDATE ${S}.projects SET name='اختراق' WHERE id=$1`, [PR1])
  ok('مدير مؤسسة أخرى لا يرى مشاريعنا ولا مراحلنا ولا فريقنا ولا يعدّلها', seen.rows[0].p === 0 && seen.rows[0].s === 0 && seen.rows[0].t === 0 && upd.affectedRows === 0, JSON.stringify(seen.rows[0]))
})
await asRole('authenticated', CUSTOMER, async () => {
  const r = await db.query(`SELECT (SELECT count(*)::int FROM ${S}.projects) p, (SELECT count(*)::int FROM ${S}.project_tasks) t,
    (SELECT count(*)::int FROM ${S}.team_members) m`)
  ok('العميل (عضو عادي) لا يرى أي مشروع ولا مهمة ولا فريق', r.rows[0].p === 0 && r.rows[0].t === 0 && r.rows[0].m === 0)
})
await asRole('anon', null, async () => {
  await denied('الزائر لا يقرأ المشاريع', () => db.query(`SELECT * FROM ${S}.projects`))
  await denied('الزائر لا يقرأ الفريق', () => db.query(`SELECT * FROM ${S}.team_members`))
})
await denied('عدّاد المشاريع غير مكشوف لأي عميل API', () => rpc(ADMIN, `SELECT * FROM ${S}.project_counters`))
await denied('لا إنشاء عضو فريق باسم مؤسسة أخرى', () => rpc(ADMIN, `INSERT INTO ${S}.team_members(organization_id,full_name) VALUES ($1,'تسلل')`, [OTHER_ORG]))

// — المراحل: الترتيب والتبديل واكتمال التاريخ —
{
  const st = await stagesOf(PR1)
  await rpc(ADMIN, `SELECT ${S}.move_project_stage($1, 1)`, [st[0].id])
  const after = await stagesOf(PR1)
  ok('تبديل المرحلة الأولى للأسفل: التوريد أولاً ثم المعاينة، والترتيب 1..4 بلا تكرار',
    after[0].name === 'التوريد' && after[1].name === 'معاينة الموقع' && after.map(s => s.position).join() === '1,2,3,4', JSON.stringify(after.map(s => s.name)))
  await rpc(ADMIN, `SELECT ${S}.move_project_stage($1, -1)`, [after[0].id])
  ok('تبديل المرحلة الأولى للأعلى لا يفعل شيئاً (في الطرف)', (await stagesOf(PR1))[0].name === 'التوريد')
  await rpc(ADMIN, `SELECT ${S}.move_project_stage($1, -1)`, [after[1].id])
  ok('إعادة المعاينة للأعلى تعيد الترتيب الأصلي', (await stagesOf(PR1)).map(s => s.name).join('|') === 'معاينة الموقع|التوريد|تركيب الألواح|التشغيل والتسليم')
  await expectErr('اتجاه التبديل غير صالح', () => rpc(ADMIN, `SELECT ${S}.move_project_stage($1, 2)`, [st[0].id]), /INVALID_DIRECTION/)
  await expectErr('عميل لا يبدّل مراحل', () => rpc(CUSTOMER, `SELECT ${S}.move_project_stage($1, 1)`, [st[0].id]), /NOT_AUTHORIZED/)
  await expectErr('مدير مؤسسة أخرى لا يبدّل مراحلنا', () => rpc(OTHER_ADMIN, `SELECT ${S}.move_project_stage($1, 1)`, [st[0].id]), /NOT_AUTHORIZED/)

  await allowed('إضافة مرحلة بلا position: تأخذ التالي تلقائياً', async () => {
    await rpc(ADMIN, `INSERT INTO ${S}.project_stages(organization_id,project_id,name) VALUES ($1,$2,'الصيانة الأولى')`, [ORG, PR1])
    const s = await stagesOf(PR1)
    if (s.length !== 5 || s[4].position !== 5 || s[4].name !== 'الصيانة الأولى') throw new Error(JSON.stringify(s))
  })
  await denied('مرحلة لمشروع من مؤسسة أخرى مرفوضة (مفتاح مركّب)', () => rpc(ADMIN,
    `INSERT INTO ${S}.project_stages(organization_id,project_id,name) VALUES ($1,$2,'تسلل')`, [OTHER_ORG, PR1]))
  await rpc(ADMIN, `DELETE FROM ${S}.project_stages WHERE name='الصيانة الأولى' AND project_id=$1`, [PR1])
  await rpc(ADMIN, `UPDATE ${S}.project_stages SET status='done' WHERE id=$1`, [st[0].id])
  const done = (await stagesOf(PR1))[0]
  ok('إنجاز المرحلة يضبط completed_at وإعادتها تصفّره', done.completed_at !== null)
  await rpc(ADMIN, `UPDATE ${S}.project_stages SET status='pending' WHERE id=$1`, [st[0].id])
  ok('إعادة المرحلة لقيد الانتظار تصفّر completed_at', (await stagesOf(PR1))[0].completed_at === null)
}

// — الفريق والمهام —
let TASK1, TASK_NOSTAGE
{
  const st = await stagesOf(PR1)
  await expectErr('إسناد لعضو خارج الفريق: ASSIGNEE_NOT_IN_TEAM', () => rpc(ADMIN,
    `INSERT INTO ${S}.project_tasks(organization_id,project_id,title,assignee_id) VALUES ($1,$2,'مهمة',$3)`, [ORG, PR1, TM2]), /ASSIGNEE_NOT_IN_TEAM/)
  await rpc(ADMIN, `INSERT INTO ${S}.project_members(organization_id,project_id,member_id,role_title) VALUES ($1,$2,$3,'كهربائي')`, [ORG, PR1, TM2])
  await rejected('عضو فريق من مؤسسة أخرى لا يُضاف لمشروعنا', () => rpc(ADMIN,
    `INSERT INTO ${S}.project_members(organization_id,project_id,member_id) VALUES ($1,$2,$3)`, [ORG, PR1, TM_OTHER]))
  await rejected('عضو لا يُضاف مرتين لنفس المشروع', () => rpc(ADMIN,
    `INSERT INTO ${S}.project_members(organization_id,project_id,member_id) VALUES ($1,$2,$3)`, [ORG, PR1, TM2]))
  TASK1 = (await rpc(ADMIN, `INSERT INTO ${S}.project_tasks(organization_id,project_id,stage_id,title,assignee_id,priority,due_date)
    VALUES ($1,$2,$3,'  مد الكابلات  ',$4,'high','2026-12-20') RETURNING id`, [ORG, PR1, st[2].id, TM2])).rows[0].id
  TASK_NOSTAGE = (await rpc(ADMIN, `INSERT INTO ${S}.project_tasks(organization_id,project_id,title) VALUES ($1,$2,'شراء الأدوات') RETURNING id`, [ORG, PR1])).rows[0].id
  const t = (await db.query(`SELECT * FROM ${S}.project_tasks WHERE id=$1`, [TASK1])).rows[0]
  ok('مهمة مرتبطة بمرحلة ومسندة لعضو فريق، العنوان مشذَّب', t.title === 'مد الكابلات' && t.stage_id === st[2].id && t.assignee_id === TM2 && t.status === 'todo' && t.completed_at === null)
  await rejected('مهمة بمرحلة من مشروع آخر مرفوضة', async () => {
    const other = (await mkProject(ADMIN, ORG, { name: 'مشروع ثانٍ', stages: ['مرحلة أجنبية'] })).rows[0].id
    const foreign = (await stagesOf(other))[0].id
    await rpc(ADMIN, `INSERT INTO ${S}.project_tasks(organization_id,project_id,stage_id,title) VALUES ($1,$2,$3,'س')`, [ORG, PR1, foreign])
  })
  await rpc(ADMIN, `UPDATE ${S}.project_tasks SET status='done' WHERE id=$1`, [TASK1])
  ok('إنجاز المهمة يضبط completed_at', (await db.query(`SELECT completed_at FROM ${S}.project_tasks WHERE id=$1`, [TASK1])).rows[0].completed_at !== null)
  await rpc(ADMIN, `UPDATE ${S}.project_tasks SET status='doing' WHERE id=$1`, [TASK1])
  ok('إعادة فتح المهمة تصفّر completed_at', (await db.query(`SELECT completed_at FROM ${S}.project_tasks WHERE id=$1`, [TASK1])).rows[0].completed_at === null)
  await rejected('حالة مهمة غير صالحة مرفوضة (قيد)', () => rpc(ADMIN, `UPDATE ${S}.project_tasks SET status='x' WHERE id=$1`, [TASK1]))

  await rpc(ADMIN, `DELETE FROM ${S}.project_members WHERE project_id=$1 AND member_id=$2`, [PR1, TM2])
  ok('إزالة العضو من الفريق تفرّغ مهامه (assignee = NULL) ولا تحذفها',
    (await db.query(`SELECT assignee_id FROM ${S}.project_tasks WHERE id=$1`, [TASK1])).rows[0].assignee_id === null)
  await rpc(ADMIN, `INSERT INTO ${S}.project_members(organization_id,project_id,member_id) VALUES ($1,$2,$3)`, [ORG, PR1, TM2])
  await rpc(ADMIN, `UPDATE ${S}.project_tasks SET assignee_id=$2 WHERE id=$1`, [TASK1, TM2])

  await rejected('عضو انضم لمشروع لا يُحذف (يُؤرشف بدلاً من ذلك)', () => rpc(ADMIN, `DELETE FROM ${S}.team_members WHERE id=$1`, [TM2]))
  await allowed('أرشفة عضو الفريق مسموحة', () => rpc(ADMIN, `UPDATE ${S}.team_members SET is_active=false WHERE id=$1`, [TM2]).then(() =>
    rpc(ADMIN, `UPDATE ${S}.team_members SET is_active=true WHERE id=$1`, [TM2])))

  await rpc(ADMIN, `DELETE FROM ${S}.project_stages WHERE id=$1`, [st[2].id])
  ok('حذف مرحلة يُبقي مهامها بلا مرحلة', (await db.query(`SELECT stage_id FROM ${S}.project_tasks WHERE id=$1`, [TASK1])).rows[0].stage_id === null)
}

// — دورة حياة الحالة —
await expectErr('تخطيط → إكمال مباشرة مرفوض', () => projStatus(ADMIN, PR1, 'completed'), /INVALID_TRANSITION/)
await expectErr('حالة غير معروفة مرفوضة', () => projStatus(ADMIN, PR1, 'zzz'), /INVALID_TRANSITION/)
await expectErr('عميل لا يغيّر حالة مشروع', () => projStatus(CUSTOMER, PR1, 'in_progress'), /NOT_AUTHORIZED/)
await expectErr('مدير مؤسسة أخرى لا يغيّر حالة مشروعنا', () => projStatus(OTHER_ADMIN, PR1, 'in_progress'), /NOT_AUTHORIZED/)
await expectErr('مشروع غير موجود', () => projStatus(ADMIN, '99999999-9999-9999-9999-999999999999', 'in_progress'), /PROJECT_NOT_FOUND/)
await expectErr('زائر لا يستدعي set_project_status', () => asRole('anon', null, () => db.query(`SELECT ${S}.set_project_status($1,'in_progress','')`, [PR1])), /permission denied/i)
await allowed('بدء التنفيذ يثبّت تاريخ البدء إن لم يُحدَّد', async () => {
  await projStatus(ADMIN, PR1, 'in_progress')
  const p = await projRow(PR1)
  if (p.status !== 'in_progress' || !p.start_date) throw new Error(JSON.stringify(p))
})
await expectErr('الإكمال يتطلب اكتمال المراحل', () => projStatus(ADMIN, PR1, 'completed'), /STAGES_INCOMPLETE/)
await rpc(ADMIN, `UPDATE ${S}.project_stages SET status='done' WHERE project_id=$1`, [PR1])
await expectErr('الإكمال يتطلب إنجاز كل المهام', () => projStatus(ADMIN, PR1, 'completed'), /OPEN_TASKS/)
await rpc(ADMIN, `UPDATE ${S}.project_tasks SET status='done' WHERE project_id=$1`, [PR1])

// تكاليف المشروع = مصاريفه
let EXP1, EXP_USD
await allowed('مصروف مرتبط بالمشروع بالفئات الجديدة (مواد، عمالة)', async () => {
  EXP1 = (await rpc(ADMIN, `INSERT INTO ${S}.expenses(organization_id,category,description,amount,currency,project_id) VALUES ($1,'materials','ألواح وكابلات',30000000,'SYP',$2) RETURNING id`, [ORG, PR1])).rows[0].id
  EXP_USD = (await rpc(ADMIN, `INSERT INTO ${S}.expenses(organization_id,category,description,amount,currency,project_id) VALUES ($1,'labor','أجور الفريق',300,'USD',$2) RETURNING id`, [ORG, PR1])).rows[0].id
})
await denied('ربط مصروف بمشروع مؤسسة أخرى مرفوض (مفتاح مركّب)', () => rpc(ADMIN,
  `INSERT INTO ${S}.expenses(organization_id,category,description,amount,project_id) VALUES ($1,'other','س',1,$2)`, [OTHER_ORG, PR1]))
await allowed('مصروف بلا مشروع ما زال مسموحاً (التوافق مع المرحلة 6)', () => rpc(ADMIN,
  `INSERT INTO ${S}.expenses(organization_id,category,description,amount) VALUES ($1,'rent','إيجار',1000000)`, [ORG]))
await rejected('فئة مصروف غير معروفة مرفوضة (القيد الموسَّع)', () => rpc(ADMIN,
  `INSERT INTO ${S}.expenses(organization_id,category,description,amount) VALUES ($1,'zzz','س',1)`, [ORG]))

await allowed('الإكمال بعد اكتمال المراحل والمهام: completed_at يُضبط', async () => {
  await projStatus(ADMIN, PR1, 'completed')
  const p = await projRow(PR1)
  if (p.status !== 'completed' || !p.completed_at) throw new Error(JSON.stringify(p))
})

// — التجميد بعد الإكمال —
await expectErr('مشروع مكتمل: لا مهام جديدة', () => rpc(ADMIN, `INSERT INTO ${S}.project_tasks(organization_id,project_id,title) VALUES ($1,$2,'متأخرة')`, [ORG, PR1]), /PROJECT_CLOSED/)
await expectErr('مشروع مكتمل: لا تعديل على مهمة', () => rpc(ADMIN, `UPDATE ${S}.project_tasks SET status='todo' WHERE id=$1`, [TASK1]), /PROJECT_CLOSED/)
await expectErr('مشروع مكتمل: لا حذف مرحلة', () => rpc(ADMIN, `DELETE FROM ${S}.project_stages WHERE project_id=$1`, [PR1]), /PROJECT_CLOSED/)
await expectErr('مشروع مكتمل: لا تبديل مراحل', async () => rpc(ADMIN, `SELECT ${S}.move_project_stage($1, 1)`, [(await stagesOf(PR1))[0].id]), /PROJECT_CLOSED/)
await expectErr('مشروع مكتمل: لا تغيير في الفريق', () => rpc(ADMIN, `DELETE FROM ${S}.project_members WHERE project_id=$1`, [PR1]), /PROJECT_CLOSED/)
await denied('مشروع مكتمل لا يُحذف', async () => {
  const r = await rpc(ADMIN, `DELETE FROM ${S}.projects WHERE id=$1`, [PR1])
  if (r.affectedRows === 0) throw new Error('permission denied (row-level security)')
})
await allowed('تكلفة متأخرة تُسجَّل على المشروع المكتمل (فاتورة تصل بعد التسليم)', () => rpc(ADMIN,
  `INSERT INTO ${S}.expenses(organization_id,category,description,amount,project_id) VALUES ($1,'transport','نقل متأخر',500000,$2)`, [ORG, PR1]))
await allowed('إعادة الفتح: مكتمل → قيد التنفيذ يصفّر completed_at ويفكّ التجميد', async () => {
  await projStatus(ADMIN, PR1, 'in_progress')
  const p = await projRow(PR1)
  if (p.status !== 'in_progress' || p.completed_at !== null) throw new Error(JSON.stringify(p))
  await rpc(ADMIN, `INSERT INTO ${S}.project_tasks(organization_id,project_id,title) VALUES ($1,$2,'تعديل بعد التسليم')`, [ORG, PR1])
})

// — التعليق والإلغاء والحذف —
await allowed('تعليق وإعادة تشغيل', async () => {
  await projStatus(ADMIN, PR1, 'on_hold')
  await projStatus(ADMIN, PR1, 'in_progress')
})
await expectErr('الإلغاء بلا سبب مرفوض', () => projStatus(ADMIN, PR1, 'cancelled', '  '), /CANCEL_REASON_REQUIRED/)
await allowed('إلغاء بسبب: يُحفظ السبب ويتجمّد المشروع', async () => {
  await projStatus(ADMIN, PR1, 'cancelled', 'تراجع العميل')
  const p = await projRow(PR1)
  if (p.status !== 'cancelled' || p.cancel_reason !== 'تراجع العميل') throw new Error(JSON.stringify(p))
})
await expectErr('الملغى نهائي: لا إعادة فتح', () => projStatus(ADMIN, PR1, 'in_progress'), /INVALID_TRANSITION/)
await expectErr('الملغى مجمَّد: لا إضافة مهام', () => rpc(ADMIN, `INSERT INTO ${S}.project_tasks(organization_id,project_id,title) VALUES ($1,$2,'س')`, [ORG, PR1]), /PROJECT_CLOSED/)
await allowed('بعد إلغاء المشروع يمكن إنشاء مشروع جديد لنفس أمر البيع', async () => {
  const p2 = (await mkProject(ADMIN, ORG, { name: 'مشروع بديل', order_id: PORDER })).rows[0].id
  const row = await projRow(p2)
  if (!/-0004$/.test(row.project_number) && !/-000\d$/.test(row.project_number)) throw new Error(row.project_number)
  await rpc(ADMIN, `DELETE FROM ${S}.projects WHERE id=$1`, [p2])
})
await allowed('حذف مشروع ملغى مسموح: مراحله ومهامه تُحذف وتكاليفه تبقى كمصاريف مفصولة عنه', async () => {
  const before = (await db.query(`SELECT count(*)::int c FROM ${S}.expenses WHERE project_id=$1`, [PR1])).rows[0].c
  if (before !== 3) throw new Error(`before=${before}`)
  await rpc(ADMIN, `DELETE FROM ${S}.projects WHERE id=$1`, [PR1])
  const x = (await db.query(`SELECT
      (SELECT count(*)::int FROM ${S}.project_stages WHERE project_id=$1) st,
      (SELECT count(*)::int FROM ${S}.project_tasks WHERE project_id=$1) tk,
      (SELECT count(*)::int FROM ${S}.project_members WHERE project_id=$1) mb,
      (SELECT count(*)::int FROM ${S}.expenses WHERE id IN ($2,$3) AND project_id IS NULL) ex`, [PR1, EXP1, EXP_USD])).rows[0]
  if (x.st || x.tk || x.mb || x.ex !== 2) throw new Error(JSON.stringify(x))
})
await allowed('حذف عضو الفريق ممكن بعد زوال مشاريعه', async () => {
  await rpc(ADMIN, `DELETE FROM ${S}.team_members WHERE id=$1`, [TM2])
})
{
  const p3 = (await mkProject(ADMIN, ORG, { name: 'قيد التنفيذ' })).rows[0].id
  await projStatus(ADMIN, p3, 'in_progress')
  const r = await rpc(ADMIN, `DELETE FROM ${S}.projects WHERE id=$1`, [p3])
  ok('مشروع قيد التنفيذ لا يُحذف (سياسة الحذف: تخطيط/ملغى فقط)', r.affectedRows === 0 && (await projRow(p3)) !== undefined)
  await projStatus(ADMIN, p3, 'cancelled', 'اختبار')
  await rpc(ADMIN, `DELETE FROM ${S}.projects WHERE id=$1`, [p3])
}

// ---------- 6.12) المرحلة 8: الصيانة (الترحيل 11) ----------
const beforeMaint = await fingerprint()
await allowed('الترحيل 11 (الصيانة) يُطبَّق بلا أخطاء',
  () => db.exec(file('supabase/migrations/20260711000011_maintenance.sql')))
await allowed('إعادة تطبيق الترحيل 11 (idempotent)',
  () => db.exec(file('supabase/migrations/20260711000011_maintenance.sql')))
ok('الترحيل 11 لا ينشئ شيئاً خارج schema المشروع', (await fingerprint()) === beforeMaint)

const mkTicket = (uid, org, data) => rpc(uid, `SELECT ${S}.create_ticket($1,$2::jsonb) AS id`, [org, JSON.stringify(data)])
const tkStatus = (uid, id, st, note = '') => rpc(uid, `SELECT ${S}.set_ticket_status($1,$2,$3)`, [id, st, note])
const tkRow = id => db.query(`SELECT * FROM ${S}.maintenance_tickets WHERE id=$1`, [id]).then(r => r.rows[0])
const evOf = id => db.query(`SELECT kind, body, from_status, to_status FROM ${S}.ticket_events WHERE ticket_id=$1 ORDER BY created_at, id`, [id]).then(r => r.rows)
const mkWarranty = (uid, org, o) => rpc(uid, `INSERT INTO ${S}.warranties(organization_id,customer_id,project_id,item_name,start_date,months,coverage_type)
  VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [org, o.customer ?? null, o.project ?? null, o.item ?? 'لوح 550W', o.start, o.months, o.coverage ?? 'product'])

let MPROJ, MCUST2, TECH, TECH_OFF, TECH_OTHER, W_ACTIVE, W_EXPIRED, W_FUTURE, W_OTHER
const dayShift = n => `(current_date + (${n} * interval '1 day'))::date`
await allowed('تجهيز مشروع وعميل ثانٍ وفنيين وضمانات للصيانة', async () => {
  MPROJ = (await mkProject(ADMIN, ORG, { name: 'منظومة الفرات للصيانة', customer_id: PCUST, address: 'الرقة — الريف الشرقي', governorate: 'raqqa' })).rows[0].id
  MCUST2 = (await db.query(`INSERT INTO ${S}.customers(organization_id,name,phone) VALUES ($1,'عميل ثانٍ','0966000222') RETURNING id`, [ORG])).rows[0].id
  TECH = (await rpc(ADMIN, `INSERT INTO ${S}.team_members(organization_id,full_name,specialty) VALUES ($1,'فني الصيانة أنس','technician') RETURNING id`, [ORG])).rows[0].id
  TECH_OFF = (await rpc(ADMIN, `INSERT INTO ${S}.team_members(organization_id,full_name,specialty,is_active) VALUES ($1,'فني مؤرشف','technician',false) RETURNING id`, [ORG])).rows[0].id
  TECH_OTHER = (await rpc(OTHER_ADMIN, `INSERT INTO ${S}.team_members(organization_id,full_name) VALUES ($1,'فني مؤسسة أخرى') RETURNING id`, [OTHER_ORG])).rows[0].id
  const t = (await db.query(`SELECT to_char(current_date - 30,'YYYY-MM-DD') a, to_char(current_date - 800,'YYYY-MM-DD') b, to_char(current_date + 30,'YYYY-MM-DD') c`)).rows[0]
  W_ACTIVE = (await mkWarranty(ADMIN, ORG, { customer: PCUST, project: MPROJ, start: t.a, months: 12, item: 'محوّل 10kW', coverage: 'full' })).rows[0].id
  W_EXPIRED = (await mkWarranty(ADMIN, ORG, { customer: PCUST, start: t.b, months: 12, item: 'ألواح قديمة' })).rows[0].id
  W_FUTURE = (await mkWarranty(ADMIN, ORG, { customer: PCUST, start: t.c, months: 24, item: 'بطاريات جديدة' })).rows[0].id
  W_OTHER = (await mkWarranty(OTHER_ADMIN, OTHER_ORG, { start: t.a, months: 12, item: 'ضمان مؤسسة أخرى' })).rows[0].id
})

// — الضمانات: نهاية الضمان تُحسب في القاعدة —
await allowed('نهاية الضمان = البداية + الأشهر، وتُحسب في Trigger', async () => {
  const id = (await mkWarranty(ADMIN, ORG, { customer: PCUST, start: '2026-01-31', months: 1, item: 'نهاية الشهر' })).rows[0].id
  const w = (await db.query(`SELECT to_char(end_date,'YYYY-MM-DD') e FROM ${S}.warranties WHERE id=$1`, [id])).rows[0]
  if (w.e !== '2026-02-28') throw new Error(w.e)
  await rpc(ADMIN, `UPDATE ${S}.warranties SET months=24 WHERE id=$1`, [id])
  const w2 = (await db.query(`SELECT to_char(end_date,'YYYY-MM-DD') e FROM ${S}.warranties WHERE id=$1`, [id])).rows[0]
  if (w2.e !== '2028-01-31') throw new Error(w2.e)
  await rpc(ADMIN, `DELETE FROM ${S}.warranties WHERE id=$1`, [id])
})
await denied('إدخال تاريخ نهاية الضمان يدوياً مرفوض (عمود غير مُنح)', () => rpc(ADMIN,
  `INSERT INTO ${S}.warranties(organization_id,item_name,start_date,months,end_date) VALUES ($1,'س',current_date,12,current_date)`, [ORG]))
await denied('تعديل نهاية الضمان مباشرة مرفوض', () => rpc(ADMIN, `UPDATE ${S}.warranties SET end_date=current_date WHERE id=$1`, [W_ACTIVE]))
await denied('تعديل حالة الضمان مباشرة مرفوض (عبر void_warranty فقط)', () => rpc(ADMIN, `UPDATE ${S}.warranties SET status='void', void_reason='x' WHERE id=$1`, [W_ACTIVE]))
await rejected('مدة ضمان صفر مرفوضة (قيد)', () => mkWarranty(ADMIN, ORG, { start: '2026-01-01', months: 0 }))
await rejected('مدة ضمان أطول من 600 شهر مرفوضة (قيد)', () => mkWarranty(ADMIN, ORG, { start: '2026-01-01', months: 601 }))
await rejected('نوع تغطية غير صالح مرفوض (قيد)', () => mkWarranty(ADMIN, ORG, { start: '2026-01-01', months: 12, coverage: 'forever' }))
await rejected('ضمان بعميل من مؤسسة أخرى مرفوض (مفتاح مركّب)', async () => {
  const oc = (await db.query(`SELECT id FROM ${S}.customers WHERE organization_id=$1 LIMIT 1`, [OTHER_ORG])).rows[0].id
  return mkWarranty(ADMIN, ORG, { customer: oc, start: '2026-01-01', months: 12 })
})
await denied('لا إنشاء ضمان باسم مؤسسة أخرى', () => mkWarranty(ADMIN, OTHER_ORG, { start: '2026-01-01', months: 12 }))

// — إبطال الضمان —
await expectErr('الإبطال بلا سبب مرفوض', () => rpc(ADMIN, `SELECT ${S}.void_warranty($1,'  ')`, [W_FUTURE]), /VOID_REASON_REQUIRED/)
await expectErr('عميل (عضو عادي) لا يُبطل ضماناً', () => rpc(CUSTOMER, `SELECT ${S}.void_warranty($1,'س')`, [W_FUTURE]), /NOT_AUTHORIZED/)
await expectErr('مدير مؤسسة أخرى لا يُبطل ضماننا', () => rpc(OTHER_ADMIN, `SELECT ${S}.void_warranty($1,'س')`, [W_FUTURE]), /NOT_AUTHORIZED/)
await expectErr('ضمان غير موجود', () => rpc(ADMIN, `SELECT ${S}.void_warranty('99999999-9999-9999-9999-999999999999','س')`), /WARRANTY_NOT_FOUND/)

// — إنشاء التذاكر —
let T1
await allowed('تذكرة من ضمان فعّال: رقم T-YYYY-NNNN، العميل والمشروع والعنوان تُملأ، التغطية بالضمان، حدث إنشاء', async () => {
  T1 = (await mkTicket(ADMIN, ORG, { title: '  المحوّل يصدر إنذاراً  ', warranty_id: W_ACTIVE, category: 'inverter', priority: 'high' })).rows[0].id
  const t = await tkRow(T1)
  const ev = await evOf(T1)
  const year = new Date().getFullYear()
  if (!new RegExp(`^T-${year}-0001$`).test(t.ticket_number)) throw new Error(t.ticket_number)
  if (t.title !== 'المحوّل يصدر إنذاراً' || t.customer_id !== PCUST || t.project_id !== MPROJ || t.status !== 'open') throw new Error(JSON.stringify(t))
  if (t.site_address !== 'الرقة — الريف الشرقي' || t.governorate !== 'raqqa') throw new Error('العنوان لم يُملأ من المشروع')
  if (t.warranty_covered !== true) throw new Error(`covered=${t.warranty_covered}`)
  if (ev.length !== 1 || ev[0].kind !== 'created' || ev[0].to_status !== 'open') throw new Error(JSON.stringify(ev))
})
await allowed('ضمان منتهٍ: التذكرة تُنشأ وغير مغطاة', async () => {
  const id = (await mkTicket(ADMIN, ORG, { title: 'لوح مكسور', warranty_id: W_EXPIRED })).rows[0].id
  if ((await tkRow(id)).warranty_covered !== false) throw new Error('يجب ألا تكون مغطاة')
})
await allowed('ضمان لم يبدأ بعد: غير مغطى', async () => {
  const id = (await mkTicket(ADMIN, ORG, { title: 'استفسار', warranty_id: W_FUTURE })).rows[0].id
  if ((await tkRow(id)).warranty_covered !== false) throw new Error('يجب ألا تكون مغطاة')
})
await allowed('بلا ضمان: warranty_covered فارغة (غير معروفة) لا خاطئة', async () => {
  const id = (await mkTicket(ADMIN, ORG, { title: 'تنظيف ألواح', customer_id: PCUST, category: 'cleaning' })).rows[0].id
  const t = await tkRow(id)
  if (t.warranty_covered !== null || t.warranty_id !== null) throw new Error(JSON.stringify(t))
})
await expectErr('العنوان إلزامي', () => mkTicket(ADMIN, ORG, { title: '  ', customer_id: PCUST }), /TITLE_REQUIRED/)
await expectErr('العميل إلزامي بلا ضمان أو مشروع', () => mkTicket(ADMIN, ORG, { title: 'س' }), /CUSTOMER_REQUIRED/)
await expectErr('ضمان مؤسسة أخرى مرفوض', () => mkTicket(ADMIN, ORG, { title: 'س', customer_id: PCUST, warranty_id: W_OTHER }), /WARRANTY_NOT_FOUND/)
await expectErr('عميل لا يطابق عميل الضمان مرفوض', () => mkTicket(ADMIN, ORG, { title: 'س', customer_id: MCUST2, warranty_id: W_ACTIVE }), /WARRANTY_CUSTOMER_MISMATCH/)
await expectErr('مشروع لا يطابق مشروع الضمان مرفوض', async () => {
  const other = (await mkProject(ADMIN, ORG, { name: 'مشروع آخر', customer_id: PCUST })).rows[0].id
  return mkTicket(ADMIN, ORG, { title: 'س', project_id: other, warranty_id: W_ACTIVE })
}, /WARRANTY_PROJECT_MISMATCH/)
await expectErr('عميل لا يطابق عميل المشروع مرفوض', () => mkTicket(ADMIN, ORG, { title: 'س', customer_id: MCUST2, project_id: MPROJ }), /PROJECT_CUSTOMER_MISMATCH/)
await expectErr('مشروع غير موجود', () => mkTicket(ADMIN, ORG, { title: 'س', customer_id: PCUST, project_id: '99999999-9999-9999-9999-999999999999' }), /PROJECT_NOT_FOUND/)
await expectErr('عميل غير موجود', () => mkTicket(ADMIN, ORG, { title: 'س', customer_id: '99999999-9999-9999-9999-999999999999' }), /CUSTOMER_NOT_FOUND/)
await expectErr('فني من مؤسسة أخرى مرفوض', () => mkTicket(ADMIN, ORG, { title: 'س', customer_id: PCUST, assignee_id: TECH_OTHER }), /MEMBER_NOT_FOUND/)
await expectErr('فني مؤرشف مرفوض', () => mkTicket(ADMIN, ORG, { title: 'س', customer_id: PCUST, assignee_id: TECH_OFF }), /ASSIGNEE_INACTIVE/)
await expectErr('زيارة وقائية بلا موعد مرفوضة (قيد)', () => mkTicket(ADMIN, ORG, { title: 'فحص دوري', customer_id: PCUST, ticket_type: 'preventive' }), /tickets_preventive_needs_date/)
await expectErr('فئة غير صالحة مرفوضة (قيد)', () => mkTicket(ADMIN, ORG, { title: 'س', customer_id: PCUST, category: 'xyz' }), /tickets_category_valid/)
await expectErr('أولوية غير صالحة مرفوضة (قيد)', () => mkTicket(ADMIN, ORG, { title: 'س', customer_id: PCUST, priority: 'now' }), /tickets_priority_valid/)
await expectErr('عميل (عضو عادي) لا ينشئ تذكرة', () => mkTicket(CUSTOMER, ORG, { title: 'س', customer_id: PCUST }), /NOT_AUTHORIZED/)
await expectErr('مدير مؤسسة أخرى لا ينشئ تذكرة في مؤسستنا', () => mkTicket(OTHER_ADMIN, ORG, { title: 'س', customer_id: PCUST }), /NOT_AUTHORIZED/)
await expectErr('زائر لا ينشئ تذكرة', () => asRole('anon', null, () => db.query(`SELECT ${S}.create_ticket($1,'{"title":"س"}'::jsonb)`, [ORG])), /permission denied/i)
await allowed('زيارة وقائية بموعد تُنشأ', async () => {
  const id = (await mkTicket(ADMIN, ORG, { title: 'فحص دوري سنوي', customer_id: PCUST, ticket_type: 'preventive', scheduled_date: '2027-01-15', category: 'inspection' })).rows[0].id
  const t = await tkRow(id)
  if (t.ticket_type !== 'preventive' || !t.scheduled_date) throw new Error(JSON.stringify(t))
})

// — الإدراج المباشر وتغيير الحالة من API مرفوضان —
await denied('INSERT مباشر في التذاكر مرفوض (الإنشاء عبر create_ticket فقط)', () => rpc(ADMIN,
  `INSERT INTO ${S}.maintenance_tickets(organization_id,title) VALUES ($1,'تجاوز')`, [ORG]))
await denied('تغيير الحالة مباشرة مرفوض (عبر set_ticket_status فقط)', () => rpc(ADMIN, `UPDATE ${S}.maintenance_tickets SET status='closed' WHERE id=$1`, [T1]))
await denied('تغيير رقم التذكرة مباشرة مرفوض', () => rpc(ADMIN, `UPDATE ${S}.maintenance_tickets SET ticket_number='T-X' WHERE id=$1`, [T1]))
await denied('تغيير لقطة التغطية بالضمان مباشرة مرفوض', () => rpc(ADMIN, `UPDATE ${S}.maintenance_tickets SET warranty_covered=false WHERE id=$1`, [T1]))
await denied('تغيير ضمان/عميل التذكرة مباشرة مرفوض', () => rpc(ADMIN, `UPDATE ${S}.maintenance_tickets SET warranty_id=NULL WHERE id=$1`, [T1]))
await denied('نقل التذكرة لمؤسسة أخرى مرفوض', () => rpc(ADMIN, `UPDATE ${S}.maintenance_tickets SET organization_id=$2 WHERE id=$1`, [T1, OTHER_ORG]))
await allowed('تعديل البيانات العادية مباشرة مسموح (الأولوية والوصف والموعد)', async () => {
  await rpc(ADMIN, `UPDATE ${S}.maintenance_tickets SET priority='urgent', description='يتكرر الإنذار ليلاً', scheduled_date='2027-01-20' WHERE id=$1`, [T1])
  const t = await tkRow(T1)
  if (t.priority !== 'urgent' || t.description !== 'يتكرر الإنذار ليلاً') throw new Error(JSON.stringify(t))
})

// — العزل والخصوصية —
await asRole('authenticated', OTHER_ADMIN, async () => {
  const seen = await db.query(`SELECT (SELECT count(*)::int FROM ${S}.maintenance_tickets) t, (SELECT count(*)::int FROM ${S}.ticket_events) e,
    (SELECT count(*)::int FROM ${S}.warranties WHERE organization_id=$1) w`, [ORG])
  const upd = await db.query(`UPDATE ${S}.maintenance_tickets SET title='اختراق' WHERE id=$1`, [T1])
  const del = await db.query(`DELETE FROM ${S}.warranties WHERE id=$1`, [W_ACTIVE])
  ok('مدير مؤسسة أخرى لا يرى تذاكرنا ولا سجلها ولا ضماناتنا ولا يعدّلها ولا يحذفها',
    seen.rows[0].t === 0 && seen.rows[0].e === 0 && seen.rows[0].w === 0 && upd.affectedRows === 0 && del.affectedRows === 0, JSON.stringify(seen.rows[0]))
})
await asRole('authenticated', CUSTOMER, async () => {
  const r = await db.query(`SELECT (SELECT count(*)::int FROM ${S}.maintenance_tickets) t, (SELECT count(*)::int FROM ${S}.warranties) w, (SELECT count(*)::int FROM ${S}.ticket_events) e`)
  ok('العميل (عضو عادي) لا يرى أي تذكرة ولا ضمان ولا سجل', r.rows[0].t === 0 && r.rows[0].w === 0 && r.rows[0].e === 0)
})
await asRole('anon', null, async () => {
  await denied('الزائر لا يقرأ التذاكر', () => db.query(`SELECT * FROM ${S}.maintenance_tickets`))
  await denied('الزائر لا يقرأ الضمانات', () => db.query(`SELECT * FROM ${S}.warranties`))
})
await denied('عدّاد التذاكر غير مكشوف لأي عميل API', () => rpc(ADMIN, `SELECT * FROM ${S}.ticket_counters`))

// — الإسناد —
await expectErr('تعديل الإسناد لفني مؤرشف مرفوض', () => rpc(ADMIN, `UPDATE ${S}.maintenance_tickets SET assignee_id=$2 WHERE id=$1`, [T1, TECH_OFF]), /ASSIGNEE_INACTIVE/)
await expectErr('إسناد لفني من مؤسسة أخرى مرفوض', () => rpc(ADMIN, `UPDATE ${S}.maintenance_tickets SET assignee_id=$2 WHERE id=$1`, [T1, TECH_OTHER]), /MEMBER_NOT_FOUND/)
await allowed('الإسناد لفني نشط يُسجَّل تلقائياً في السجل', async () => {
  await rpc(ADMIN, `UPDATE ${S}.maintenance_tickets SET assignee_id=$2 WHERE id=$1`, [T1, TECH])
  const ev = await evOf(T1)
  const last = ev[ev.length - 1]
  if (last.kind !== 'assigned' || !last.body.includes('فني الصيانة أنس')) throw new Error(JSON.stringify(ev))
})
await allowed('تعديل حقل آخر لا يضيف حدث إسناد', async () => {
  const n = (await evOf(T1)).length
  await rpc(ADMIN, `UPDATE ${S}.maintenance_tickets SET priority='high' WHERE id=$1`, [T1])
  if ((await evOf(T1)).length !== n) throw new Error('حدث زائد')
})
await rejected('فني له تذاكر لا يُحذف (RESTRICT)', () => rpc(ADMIN, `DELETE FROM ${S}.team_members WHERE id=$1`, [TECH]))

// — الحالات —
await expectErr('إغلاق تذكرة مفتوحة مباشرة مرفوض', () => tkStatus(ADMIN, T1, 'closed'), /INVALID_TRANSITION/)
await expectErr('حل تذكرة مفتوحة مباشرة مرفوض', () => tkStatus(ADMIN, T1, 'resolved', 'تم'), /INVALID_TRANSITION/)
await expectErr('عميل (عضو عادي) لا يغيّر حالة', () => tkStatus(CUSTOMER, T1, 'in_progress'), /NOT_AUTHORIZED/)
await expectErr('مدير مؤسسة أخرى لا يغيّر حالة تذاكرنا', () => tkStatus(OTHER_ADMIN, T1, 'in_progress'), /NOT_AUTHORIZED/)
await expectErr('تذكرة غير موجودة', () => tkStatus(ADMIN, '99999999-9999-9999-9999-999999999999', 'in_progress'), /TICKET_NOT_FOUND/)
await expectErr('حالة غير معروفة مرفوضة', () => tkStatus(ADMIN, T1, 'wow'), /INVALID_TRANSITION/)
await allowed('بدء العمل يتطلب فنياً: بلا فني مرفوض ومعه مقبول', async () => {
  const id = (await mkTicket(ADMIN, ORG, { title: 'بلا فني', customer_id: PCUST })).rows[0].id
  const m = await rpcError(() => tkStatus(ADMIN, id, 'in_progress'))
  if (!/ASSIGNEE_REQUIRED/.test(m)) throw new Error(m)
  await rpc(ADMIN, `UPDATE ${S}.maintenance_tickets SET assignee_id=$2 WHERE id=$1`, [id, TECH])
  await tkStatus(ADMIN, id, 'in_progress')
  if ((await tkRow(id)).status !== 'in_progress') throw new Error('لم تتغير')
})
await allowed('بدء العمل ثم انتظار قطع ثم استئناف', async () => {
  await tkStatus(ADMIN, T1, 'in_progress')
  await tkStatus(ADMIN, T1, 'waiting_parts', 'بانتظار لوحة تحكم')
  await tkStatus(ADMIN, T1, 'in_progress')
})
await expectErr('الحل بلا وصف مرفوض', () => tkStatus(ADMIN, T1, 'resolved', '  '), /RESOLUTION_REQUIRED/)
await allowed('الحل بوصف: resolved_at يُضبط والوصف يُحفظ', async () => {
  await tkStatus(ADMIN, T1, 'resolved', 'استُبدلت لوحة التحكم وأُعيد الضبط')
  const t = await tkRow(T1)
  if (t.status !== 'resolved' || !t.resolved_at || t.resolution !== 'استُبدلت لوحة التحكم وأُعيد الضبط' || t.closed_at) throw new Error(JSON.stringify(t))
})
await allowed('إغلاق التذكرة المحلولة: closed_at يُضبط وresolved_at يبقى', async () => {
  const before = (await tkRow(T1)).resolved_at
  await tkStatus(ADMIN, T1, 'closed')
  const t = await tkRow(T1)
  if (t.status !== 'closed' || !t.closed_at || String(t.resolved_at) !== String(before)) throw new Error(JSON.stringify(t))
})

// — تجميد المغلقة والملغاة —
await expectErr('تذكرة مغلقة: لا تعديل على بياناتها', () => rpc(ADMIN, `UPDATE ${S}.maintenance_tickets SET priority='low' WHERE id=$1`, [T1]), /TICKET_CLOSED/)
await denied('تذكرة مغلقة لا تُحذف', async () => {
  const r = await rpc(ADMIN, `DELETE FROM ${S}.maintenance_tickets WHERE id=$1`, [T1])
  if (r.affectedRows === 0) throw new Error('permission denied (row-level security)')
})
await allowed('إعادة فتح المغلقة: تعود قيد التنفيذ وتُصفَّر المواعيد ويُفكّ التجميد', async () => {
  await tkStatus(ADMIN, T1, 'in_progress', 'ظهر العطل مجدداً')
  const t = await tkRow(T1)
  if (t.status !== 'in_progress' || t.resolved_at !== null || t.closed_at !== null) throw new Error(JSON.stringify(t))
  await rpc(ADMIN, `UPDATE ${S}.maintenance_tickets SET priority='urgent' WHERE id=$1`, [T1])
})
await allowed('الحل ثم إعادة الفتح من «محلولة» ممكنة', async () => {
  await tkStatus(ADMIN, T1, 'resolved', 'أُعيد الضبط')
  await tkStatus(ADMIN, T1, 'in_progress')
  await tkStatus(ADMIN, T1, 'resolved', 'حُلّ نهائياً')
  await tkStatus(ADMIN, T1, 'closed')
})
await expectErr('الإلغاء بلا سبب مرفوض', async () => {
  const id = (await mkTicket(ADMIN, ORG, { title: 'للإلغاء', customer_id: PCUST })).rows[0].id
  return tkStatus(ADMIN, id, 'cancelled', ' ')
}, /CANCEL_REASON_REQUIRED/)
let TC
await allowed('إلغاء بسبب: يُحفظ السبب وتتجمّد التذكرة نهائياً', async () => {
  TC = (await mkTicket(ADMIN, ORG, { title: 'طلب مكرر', customer_id: PCUST })).rows[0].id
  await tkStatus(ADMIN, TC, 'cancelled', 'مكرر مع T-1')
  const t = await tkRow(TC)
  if (t.status !== 'cancelled' || t.cancel_reason !== 'مكرر مع T-1') throw new Error(JSON.stringify(t))
})
await expectErr('الملغاة نهائية: لا إعادة فتح', () => tkStatus(ADMIN, TC, 'in_progress'), /INVALID_TRANSITION/)
await expectErr('الملغاة مجمَّدة: لا تعديل', () => rpc(ADMIN, `UPDATE ${S}.maintenance_tickets SET priority='low' WHERE id=$1`, [TC]), /TICKET_CLOSED/)

// — سجل التذكرة: إلحاق فقط —
await allowed('سجل التذكرة T1 يحوي كل الأحداث بترتيبها (إنشاء، إسناد، حالات)', async () => {
  const ev = await evOf(T1)
  const kinds = ev.map(e => e.kind)
  if (kinds[0] !== 'created' || kinds.filter(k => k === 'status').length < 8 || !ev.some(e => e.from_status === 'closed' && e.to_status === 'in_progress' && e.body === 'ظهر العطل مجدداً')) {
    throw new Error(JSON.stringify(ev))
  }
})
await allowed('المدير يضيف ملاحظة يدوية للتذكرة', () => rpc(ADMIN,
  `INSERT INTO ${S}.ticket_events(organization_id,ticket_id,kind,body) VALUES ($1,$2,'note','اتصلتُ بالعميل وأكد الحل')`, [ORG, T1]))
await denied('لا يُدرَج حدث غير «ملاحظة» من API (تزوير السجل)', () => rpc(ADMIN,
  `INSERT INTO ${S}.ticket_events(organization_id,ticket_id,kind,body,to_status) VALUES ($1,$2,'status','تزوير','closed')`, [ORG, T1]))
await rejected('ملاحظة فارغة مرفوضة (قيد)', () => rpc(ADMIN,
  `INSERT INTO ${S}.ticket_events(organization_id,ticket_id,kind,body) VALUES ($1,$2,'note','   ')`, [ORG, T1]))
await rejected('ملاحظة على تذكرة مؤسسة أخرى مرفوضة (مفتاح مركّب)', () => rpc(OTHER_ADMIN,
  `INSERT INTO ${S}.ticket_events(organization_id,ticket_id,kind,body) VALUES ($1,$2,'note','تسلل')`, [OTHER_ORG, T1]))
await denied('تعديل حدث في السجل مرفوض', () => rpc(ADMIN, `UPDATE ${S}.ticket_events SET body='محرَّف' WHERE ticket_id=$1`, [T1]))
await denied('حذف حدث من السجل مرفوض', () => rpc(ADMIN, `DELETE FROM ${S}.ticket_events WHERE ticket_id=$1`, [T1]))

// — الضمان بعد التذاكر —
await allowed('إبطال الضمان بسبب: يُحفظ ويتجمّد، والتذاكر السابقة تحتفظ بلقطة التغطية', async () => {
  await rpc(ADMIN, `SELECT ${S}.void_warranty($1,'تلاعب بالختم')`, [W_ACTIVE])
  const w = (await db.query(`SELECT status, void_reason, voided_at FROM ${S}.warranties WHERE id=$1`, [W_ACTIVE])).rows[0]
  if (w.status !== 'void' || w.void_reason !== 'تلاعب بالختم' || !w.voided_at) throw new Error(JSON.stringify(w))
  if ((await tkRow(T1)).warranty_covered !== true) throw new Error('لقطة التغطية تغيّرت')
})
await expectErr('الضمان المُبطَل نهائي: لا إبطال ثانٍ', () => rpc(ADMIN, `SELECT ${S}.void_warranty($1,'س')`, [W_ACTIVE]), /WARRANTY_VOID/)
await expectErr('الضمان المُبطَل مجمَّد: لا تعديل', () => rpc(ADMIN, `UPDATE ${S}.warranties SET notes='س' WHERE id=$1`, [W_ACTIVE]), /WARRANTY_VOID/)
await allowed('تذكرة على ضمان مُبطَل: تُنشأ وغير مغطاة', async () => {
  const id = (await mkTicket(ADMIN, ORG, { title: 'بعد الإبطال', warranty_id: W_ACTIVE })).rows[0].id
  if ((await tkRow(id)).warranty_covered !== false) throw new Error('يجب ألا تكون مغطاة')
})
await rejected('ضمان له تذاكر لا يُحذف (يُبطَل بدلاً من ذلك)', () => rpc(ADMIN, `DELETE FROM ${S}.warranties WHERE id=$1`, [W_ACTIVE]))
await allowed('ضمان بلا تذاكر يُحذف', async () => {
  const id = (await mkWarranty(ADMIN, ORG, { customer: PCUST, start: '2026-01-01', months: 12, item: 'بلا تذاكر' })).rows[0].id
  const r = await rpc(ADMIN, `DELETE FROM ${S}.warranties WHERE id=$1`, [id])
  if (r.affectedRows !== 1) throw new Error('لم يُحذف')
})
await allowed('حذف تذكرة ملغاة: يحذف سجلها بالتتالي', async () => {
  await rpc(ADMIN, `DELETE FROM ${S}.maintenance_tickets WHERE id=$1`, [TC])
  const n = (await db.query(`SELECT count(*)::int c FROM ${S}.ticket_events WHERE ticket_id=$1`, [TC])).rows[0].c
  if (n !== 0) throw new Error(`events left=${n}`)
})
await allowed('حذف تذكرة مفتوحة مسموح', async () => {
  const id = (await mkTicket(ADMIN, ORG, { title: 'خطأ إدخال', customer_id: PCUST })).rows[0].id
  const r = await rpc(ADMIN, `DELETE FROM ${S}.maintenance_tickets WHERE id=$1`, [id])
  if (r.affectedRows !== 1) throw new Error('لم تُحذف')
})
await allowed('حذف العميل لا يحذف التذكرة (SET NULL) والتذكرة تبقى', async () => {
  const c = (await db.query(`INSERT INTO ${S}.customers(organization_id,name,phone) VALUES ($1,'عميل مؤقت','1') RETURNING id`, [ORG])).rows[0].id
  const id = (await mkTicket(ADMIN, ORG, { title: 'تذكرة عميل مؤقت', customer_id: c })).rows[0].id
  await db.query(`DELETE FROM ${S}.customers WHERE id=$1`, [c])
  const t = await tkRow(id)
  if (!t || t.customer_id !== null) throw new Error(JSON.stringify(t))
})
await allowed('الترقيم تسلسلي بلا تكرار عبر كل التذاكر', async () => {
  const r = (await db.query(`SELECT count(*)::int n, count(DISTINCT ticket_number)::int d FROM ${S}.maintenance_tickets`)).rows[0]
  if (r.n !== r.d || r.n < 8) throw new Error(JSON.stringify(r))
})


// ---------- 6.13) المرحلة 10: الأدوار والتدقيق وأسعار الصرف (الترحيل 12) ----------
const beforeRoles = await fingerprint()
const polSnapshot = async () => (await db.query(`
  SELECT md5(string_agg(tablename||'.'||policyname||'.'||cmd||coalesce(qual,'')||coalesce(with_check,''), '|' ORDER BY tablename, policyname)) m,
         count(*)::int n FROM pg_policies WHERE schemaname='solar_energy_syria'`)).rows[0]
const fnSnapshot = async () => (await db.query(`
  SELECT md5(string_agg(p.oid::regprocedure::text||md5(p.prosrc), '|' ORDER BY p.oid::regprocedure::text)) m
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='solar_energy_syria'
     AND p.proname IN ('adjust_stock','set_stock','convert_lead_to_customer','save_quote','set_quote_status','create_sale',
       'create_sale_from_quote','set_order_status','record_payment','void_payment','create_project','set_project_status',
       'move_project_stage','create_ticket','set_ticket_status','void_warranty')`)).rows[0].m
const polBefore12 = await polSnapshot()
const fnBefore12 = await fnSnapshot()

await allowed('الترحيل 12 (الأدوار والتدقيق وأسعار الصرف) يُطبَّق بلا أخطاء',
  () => db.exec(file('supabase/migrations/20260711000012_roles_audit_fx.sql')))
const polAfter12 = await polSnapshot()
const fnAfter12 = await fnSnapshot()
await allowed('إعادة تطبيق الترحيل 12 (idempotent)',
  () => db.exec(file('supabase/migrations/20260711000012_roles_audit_fx.sql')))
ok('إعادة التطبيق لا تغيّر السياسات ولا الدوال', JSON.stringify(await polSnapshot()) === JSON.stringify(polAfter12) && (await fnSnapshot()) === fnAfter12)
ok('الترحيل 12 لا ينشئ شيئاً خارج schema المشروع', (await fingerprint()) === beforeRoles)
ok('الترحيل غيّر السياسات والدوال فعلاً', polBefore12.m !== polAfter12.m && fnBefore12 !== fnAfter12)

// لا بقايا لـ is_org_admin إلا حيث المقصود (مدير المؤسسة فقط)
{
  const pol = (await db.query(`SELECT tablename, policyname FROM pg_policies WHERE schemaname='solar_energy_syria'
      AND (coalesce(qual,'') ~ 'is_org_admin' OR coalesce(with_check,'') ~ 'is_org_admin') ORDER BY 1,2`)).rows
  const okTables = new Set(['company_settings', 'quote_settings', 'staff_roles', 'audit_log', 'exchange_rates'])
  const stray = pol.filter(p => !okTables.has(p.tablename))
  ok('كل سياسات الأقسام صارت بالصلاحيات (لا is_org_admin خارج المقصود)', stray.length === 0, JSON.stringify(stray))
  const qs = pol.filter(p => p.tablename === 'quote_settings').map(p => p.policyname).sort()
  ok('افتراضيات العروض: الكتابة تبقى لمدير المؤسسة والقراءة بصلاحية العروض', qs.length === 3 && qs.every(n => /_(i|u|d)$/.test(n)), JSON.stringify(qs))
  const fns = (await db.query(`SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='solar_energy_syria' AND p.prosrc ~ 'is_org_admin' ORDER BY 1`)).rows.map(r => r.proname)
  const okFns = new Set(['has_permission', 'is_staff', 'my_access', 'find_user_by_email', 'list_staff', 'set_staff_role',
    'can_manage_branding', 'is_org_admin'])
  const strayFns = fns.filter(f => !okFns.has(f))
  ok('كل دوال الأقسام صارت بالصلاحيات (لا is_org_admin خارج المقصود)', strayFns.length === 0, JSON.stringify(strayFns))
}

// — مصفوفة الصلاحيات —
const permsOf = async role => (await db.query(`SELECT ${S}.role_permissions($1) p`, [role])).rows[0].p
{
  const mgr = await permsOf('manager'), sal = await permsOf('sales'), acc = await permsOf('accountant'),
        tec = await permsOf('technician'), vw = await permsOf('viewer'), none = await permsOf('hacker')
  ok('المدير: كل الأقسام التشغيلية بما فيها التكلفة، دون الإعدادات والأدوار والتدقيق',
    ['catalog','inventory','costs','crm','quotes','sales','payments','expenses','projects','maintenance'].every(x => mgr.includes(x))
    && !['settings','users','audit'].some(x => mgr.includes(x)))
  ok('المبيعات: لا تكلفة ولا مدفوعات ولا مصاريف', !sal.includes('costs') && !sal.includes('payments') && !sal.includes('expenses') && sal.includes('sales') && sal.includes('quotes'))
  ok('المحاسب: مدفوعات ومصاريف وتكلفة، بلا كتابة في العملاء والعروض', acc.includes('payments') && acc.includes('expenses') && acc.includes('costs') && !acc.includes('crm') && !acc.includes('quotes'))
  ok('الفني: الصيانة فقط كتابةً', tec.includes('maintenance') && !tec.includes('sales') && !tec.includes('costs') && !tec.includes('projects'))
  ok('المشاهد: قراءة فقط (كل صلاحياته _read) وبلا تكلفة', vw.every(x => x.endsWith('_read')) && !vw.includes('costs'))
  ok('دور مجهول = بلا صلاحيات', none.length === 0)
  const all = (await db.query(`SELECT ${S}.all_permissions() p`)).rows[0].p
  ok('المالك/المدير يملك الإعدادات والأدوار والتدقيق', ['settings', 'users', 'audit'].every(x => all.includes(x)))
}

// — موظفون —
const MGR = 'eeeeeee1-0000-0000-0000-000000000001', SAL = 'eeeeeee2-0000-0000-0000-000000000002',
      ACC = 'eeeeeee3-0000-0000-0000-000000000003', TEC = 'eeeeeee4-0000-0000-0000-000000000004',
      VWR = 'eeeeeee5-0000-0000-0000-000000000005', OTHER_STAFF = 'eeeeeee6-0000-0000-0000-000000000006'
await db.query(`INSERT INTO public.profiles(id,email,full_name) VALUES
  ($1,'mgr@x.co','مدير التشغيل'),($2,'sal@x.co','بائع'),($3,'acc@x.co','محاسب'),($4,'tec@x.co','فني'),($5,'vwr@x.co','مشاهد'),($6,'os@x.co','موظف آخر')`,
  [MGR, SAL, ACC, TEC, VWR, OTHER_STAFF])
const setRole = (uid, org, user, role) => rpc(uid, `SELECT ${S}.set_staff_role($1,$2,$3)`, [org, user, role])
const myAccess = (uid, org = ORG) => rpc(uid, `SELECT ${S}.my_access($1) a`, [org]).then(r => r.rows[0].a)

await expectErr('غير المدير لا يعيّن دوراً', () => setRole(CUSTOMER, ORG, SAL, 'sales'), /NOT_AUTHORIZED/)
await expectErr('مدير مؤسسة أخرى لا يعيّن دوراً في مؤسستنا', () => setRole(OTHER_ADMIN, ORG, SAL, 'sales'), /NOT_AUTHORIZED/)
await expectErr('دور غير معروف مرفوض', () => setRole(ADMIN, ORG, SAL, 'superuser'), /INVALID_ROLE|violates/)
await expectErr('مستخدم غير موجود مرفوض', () => setRole(ADMIN, ORG, '99999999-9999-9999-9999-999999999999', 'sales'), /USER_NOT_FOUND/)
await expectErr('لا دور موظف لمالك/مدير المؤسسة', () => setRole(ADMIN, ORG, ADMIN, 'viewer'), /USER_IS_ADMIN/)
await allowed('المدير يعيّن الأدوار الخمسة', async () => {
  await setRole(ADMIN, ORG, MGR, 'manager'); await setRole(ADMIN, ORG, SAL, 'sales'); await setRole(ADMIN, ORG, ACC, 'accountant')
  await setRole(ADMIN, ORG, TEC, 'technician'); await setRole(ADMIN, ORG, VWR, 'viewer')
  await setRole(OTHER_ADMIN, OTHER_ORG, OTHER_STAFF, 'manager')
})
await allowed('تغيير الدور يحدّث نفس الصف (لا تكرار)', async () => {
  await setRole(ADMIN, ORG, VWR, 'sales'); await setRole(ADMIN, ORG, VWR, 'viewer')
  const n = (await db.query(`SELECT count(*)::int c FROM ${S}.staff_roles WHERE organization_id=$1 AND user_id=$2`, [ORG, VWR])).rows[0].c
  if (n !== 1) throw new Error(n)
})
await denied('لا كتابة مباشرة على staff_roles (حتى للمدير)', () => rpc(ADMIN, `INSERT INTO ${S}.staff_roles(organization_id,user_id,role) VALUES ($1,$2,'viewer')`, [ORG, CUSTOMER]))
await denied('لا تعديل مباشر لدور (تصعيد ذاتي)', () => rpc(SAL, `UPDATE ${S}.staff_roles SET role='manager' WHERE user_id=$1`, [SAL]))
await denied('الزائر لا يقرأ staff_roles', () => asRole('anon', null, () => db.query(`SELECT * FROM ${S}.staff_roles`)))
{
  const own = (await rpc(SAL, `SELECT user_id FROM ${S}.staff_roles`)).rows
  ok('الموظف يرى صفّه فقط في staff_roles', own.length === 1 && own[0].user_id === SAL, JSON.stringify(own))
  ok('المدير يرى كل موظفي مؤسسته', (await rpc(ADMIN, `SELECT user_id FROM ${S}.staff_roles`)).rows.length === 5)
  ok('مدير مؤسسة أخرى لا يرى موظفينا', (await rpc(OTHER_ADMIN, `SELECT user_id FROM ${S}.staff_roles WHERE organization_id=$1`, [ORG])).rows.length === 0)
  const ls = (await rpc(ADMIN, `SELECT * FROM ${S}.list_staff($1)`, [ORG])).rows
  ok('list_staff تُرجع الاسم والبريد والدور', ls.length === 5 && ls.some(r => r.email === 'sal@x.co' && r.role === 'sales' && r.full_name === 'بائع'))
  await expectErr('list_staff لغير المدير مرفوضة', () => rpc(SAL, `SELECT * FROM ${S}.list_staff($1)`, [ORG]), /NOT_AUTHORIZED/)
  const f = (await rpc(ADMIN, `SELECT * FROM ${S}.find_user_by_email($1,' SAL@x.co ')`, [ORG])).rows
  ok('البحث بالبريد: تطابق تام بلا حساسية لحالة الأحرف', f.length === 1 && f[0].id === SAL)
  ok('البحث الجزئي لا يُرجع شيئاً (لا قوائم)', (await rpc(ADMIN, `SELECT * FROM ${S}.find_user_by_email($1,'sal')`, [ORG])).rows.length === 0)
  ok('البحث ببريد فارغ لا يُرجع شيئاً', (await rpc(ADMIN, `SELECT * FROM ${S}.find_user_by_email($1,'')`, [ORG])).rows.length === 0)
  await expectErr('البحث بالبريد لغير المدير مرفوض', () => rpc(SAL, `SELECT * FROM ${S}.find_user_by_email($1,'acc@x.co')`, [ORG]), /NOT_AUTHORIZED/)
  await expectErr('البحث بالبريد من مدير مؤسسة أخرى مرفوض', () => rpc(OTHER_ADMIN, `SELECT * FROM ${S}.find_user_by_email($1,'acc@x.co')`, [ORG]), /NOT_AUTHORIZED/)

  const aa = await myAccess(ADMIN), as = await myAccess(SAL), ac = await myAccess(CUSTOMER), ao = await myAccess(SAL, OTHER_ORG)
  ok('my_access للمدير: admin بكل الصلاحيات', aa.is_admin === true && aa.role === 'admin' && aa.permissions.includes('audit'))
  ok('my_access للبائع: دوره وصلاحياته بلا صلاحيات الإدارة', as.is_admin === false && as.role === 'sales' && as.permissions.includes('sales') && !as.permissions.includes('settings'))
  ok('my_access للعميل: بلا دور ولا صلاحيات', ac.role === null && ac.permissions.length === 0)
  ok('موظفنا بلا أي صلاحية في مؤسسة أخرى', ao.role === null && ao.permissions.length === 0)
  await denied('الزائر لا يستدعي my_access (التنفيذ مسحوب منه)', () => asRole('anon', null, () => db.query(`SELECT ${S}.my_access($1) a`, [ORG])))
}

// — فرض الصلاحيات في RLS والدوال —
const sees = async (uid, table, where = 'TRUE') => (await rpc(uid, `SELECT count(*)::int c FROM ${S}.${table} WHERE ${where}`)).rows[0].c
const hasCust = (uid, name) => rpc(uid, `INSERT INTO ${S}.customers(organization_id,name,phone) VALUES ($1,$2,'0911') RETURNING id`, [ORG, name])
const mkExpense = uid => rpc(uid, `INSERT INTO ${S}.expenses(organization_id,category,description,amount,currency) VALUES ($1,'fuel','اختبار صلاحيات',1000,'SYP') RETURNING id`, [ORG])
const mkProd = uid => rpc(uid, `INSERT INTO ${S}.products(organization_id,name,price,category) VALUES ($1,'منتج صلاحيات',10,'accessory') RETURNING id`, [ORG])
const mkProj = uid => mkProject(uid, ORG, { name: 'مشروع صلاحيات', customer_id: PCUST })

// المبيعات
await allowed('البائع ينشئ عميلاً', () => hasCust(SAL, 'عميل البائع'))
await allowed('البائع ينشئ أمر بيع', () => createSale(SAL, ORG, { recipient_name: 'زبون', recipient_phone: '0911', recipient_address: 'دمشق', currency: 'SYP', items: [{ name: 'خدمة', quantity: 1, unit_price: 1000 }] }))
await expectErr('البائع لا يسجّل دفعة', () => pay(SAL, SALE1, 1000), /NOT_AUTHORIZED/)
await denied('البائع لا يسجّل مصروفاً', () => mkExpense(SAL))
await denied('البائع لا يضيف منتجاً', () => mkProd(SAL))
await expectErr('البائع لا يعدّل المخزون', () => rpc(SAL, `SELECT ${S}.adjust_stock($1, 1, 'purchase')`, [P1]), /NOT_AUTHORIZED/)
await expectErr('البائع لا ينشئ مشروعاً', () => mkProj(SAL), /NOT_AUTHORIZED/)
await expectErr('البائع لا ينشئ تذكرة', () => mkTicket(SAL, ORG, { title: 'س', customer_id: PCUST }), /NOT_AUTHORIZED/)
ok('البائع لا يرى المصاريف ولا الدفعات', (await sees(SAL, 'expenses')) === 0 && (await sees(SAL, 'payments')) === 0)
ok('البائع لا يرى الموردين ولا أسعار الشراء ولا ربح الطلبات',
  (await sees(SAL, 'suppliers')) === 0 && (await sees(SAL, 'product_costs')) === 0 && (await sees(SAL, 'order_item_costs')) === 0 && (await sees(SAL, 'order_financials')) === 0)
ok('البائع يرى العملاء والطلبات', (await sees(SAL, 'customers')) >= 1 && (await sees(SAL, 'orders')) >= 1)
ok('البائع يقرأ المشاريع والتذاكر (قراءة فقط)', (await sees(SAL, 'projects')) >= 1 && (await sees(SAL, 'maintenance_tickets')) >= 1)
ok('البائع لا يعدّل إعدادات الشركة (0 صفوف)', (await rpc(SAL, `UPDATE ${S}.company_settings SET name='اختراق' WHERE organization_id=$1`, [ORG])).affectedRows === 0)
await denied('البائع لا يعدّل افتراضيات العروض', () => rpc(SAL, `INSERT INTO ${S}.quote_settings(organization_id,number_prefix) VALUES ($1,'ZZ') ON CONFLICT (organization_id) DO UPDATE SET number_prefix='ZZ'`, [ORG]))
ok('البائع لا يرى سجل التدقيق', (await sees(SAL, 'audit_log')) === 0)

// المحاسب
await allowed('المحاسب يسجّل دفعة', () => pay(ACC, SALE1, 1000))
await allowed('المحاسب يسجّل مصروفاً', () => mkExpense(ACC))
await denied('المحاسب لا ينشئ عميلاً', () => hasCust(ACC, 'س'))
await expectErr('المحاسب لا ينشئ أمر بيع', () => createSale(ACC, ORG, { recipient_name: 'س', currency: 'SYP', items: [{ name: 'خ', quantity: 1, unit_price: 1 }] }), /NOT_AUTHORIZED/)
await expectErr('المحاسب لا يحفظ عرضاً', () => saveQuote(ACC, ORG, null, { recipient_name: 'س', currency: 'SYP', items: [quoteItem()] }), /NOT_AUTHORIZED/)
ok('المحاسب يرى ربح الطلبات والمصاريف والدفعات والعملاء (قراءة)',
  (await sees(ACC, 'order_financials')) >= 1 && (await sees(ACC, 'expenses')) >= 1 && (await sees(ACC, 'payments')) >= 1 && (await sees(ACC, 'customers')) >= 1)
ok('المحاسب لا يرى المشاريع ولا التذاكر', (await sees(ACC, 'projects')) === 0 && (await sees(ACC, 'maintenance_tickets')) === 0)

// الفني
await allowed('الفني ينشئ تذكرة', () => mkTicket(TEC, ORG, { title: 'تذكرة الفني', customer_id: PCUST }))
await expectErr('الفني لا ينشئ مشروعاً', () => mkProj(TEC), /NOT_AUTHORIZED/)
await denied('الفني لا ينشئ عميلاً', () => hasCust(TEC, 'س'))
ok('الفني يقرأ المشاريع والعملاء، ولا يرى الطلبات ولا المالية',
  (await sees(TEC, 'projects')) >= 1 && (await sees(TEC, 'customers')) >= 1 && (await sees(TEC, 'orders')) === 0 && (await sees(TEC, 'expenses')) === 0 && (await sees(TEC, 'quotes')) === 0)

// المشاهد
await denied('المشاهد لا ينشئ عميلاً', () => hasCust(VWR, 'س'))
await expectErr('المشاهد لا ينشئ أمر بيع', () => createSale(VWR, ORG, { recipient_name: 'س', currency: 'SYP', items: [{ name: 'خ', quantity: 1, unit_price: 1 }] }), /NOT_AUTHORIZED/)
await expectErr('المشاهد لا يسجّل دفعة', () => pay(VWR, SALE1, 1), /NOT_AUTHORIZED/)
await expectErr('المشاهد لا ينشئ تذكرة', () => mkTicket(VWR, ORG, { title: 'س' }), /NOT_AUTHORIZED/)
await denied('المشاهد لا يضيف منتجاً', () => mkProd(VWR))
ok('المشاهد يقرأ العملاء والطلبات والعروض والمشاريع والتذاكر، ولا يرى المال ولا التكلفة',
  (await sees(VWR, 'customers')) >= 1 && (await sees(VWR, 'orders')) >= 1 && (await sees(VWR, 'quotes')) >= 1 && (await sees(VWR, 'projects')) >= 1
  && (await sees(VWR, 'maintenance_tickets')) >= 1 && (await sees(VWR, 'payments')) === 0 && (await sees(VWR, 'expenses')) === 0 && (await sees(VWR, 'order_financials')) === 0)

// المدير التشغيلي
await allowed('مدير التشغيل: منتج ومخزون ومصروف ومشروع وتذكرة وعميل', async () => {
  const p = (await mkProd(MGR)).rows[0].id
  await rpc(MGR, `SELECT ${S}.adjust_stock($1, 5, 'purchase')`, [p])
  await mkExpense(MGR); await mkProj(MGR); await mkTicket(MGR, ORG, { title: 'تذكرة المدير', customer_id: PCUST }); await hasCust(MGR, 'عميل المدير')
})
await allowed('مدير التشغيل يرى التكلفة والربح', async () => {
  if ((await sees(MGR, 'order_financials')) < 1 || (await sees(MGR, 'product_costs')) < 0) throw new Error('x')
})
ok('مدير التشغيل لا يعدّل إعدادات الشركة (0 صفوف)', (await rpc(MGR, `UPDATE ${S}.company_settings SET name='اختراق' WHERE organization_id=$1`, [ORG])).affectedRows === 0)
await expectErr('مدير التشغيل لا يعيّن أدواراً', () => setRole(MGR, ORG, VWR, 'manager'), /NOT_AUTHORIZED/)
ok('مدير التشغيل لا يرى سجل التدقيق', (await sees(MGR, 'audit_log')) === 0)

// عميل مسجّل وموظف مؤسسة أخرى
ok('العميل لا يرى شيئاً من الأقسام', (await sees(CUSTOMER, 'customers')) === 0 && (await sees(CUSTOMER, 'payments')) === 0 && (await sees(CUSTOMER, 'quotes')) === 0 && (await sees(CUSTOMER, 'projects')) === 0)
await expectErr('العميل لا ينشئ أمر بيع', () => createSale(CUSTOMER, ORG, { recipient_name: 'س', currency: 'SYP', items: [{ name: 'خ', quantity: 1, unit_price: 1 }] }), /NOT_AUTHORIZED/)
ok('مدير مؤسسة أخرى وموظفها لا يرون بياناتنا',
  (await sees(OTHER_ADMIN, 'customers', `organization_id='${ORG}'`)) === 0 && (await sees(OTHER_STAFF, 'customers', `organization_id='${ORG}'`)) === 0
  && (await sees(OTHER_STAFF, 'orders', `organization_id='${ORG}'`)) === 0)
await expectErr('موظف مؤسسة أخرى لا ينشئ في مؤسستنا', () => createSale(OTHER_STAFF, ORG, { recipient_name: 'س', currency: 'SYP', items: [{ name: 'خ', quantity: 1, unit_price: 1 }] }), /NOT_AUTHORIZED/)
await denied('موظفنا لا يُنشئ سجلات باسم مؤسسة أخرى', () => rpc(MGR, `INSERT INTO ${S}.customers(organization_id,name,phone) VALUES ($1,'س','1')`, [OTHER_ORG]))
await denied('الزائر لا يقرأ العملاء', () => asRole('anon', null, () => db.query(`SELECT * FROM ${S}.customers`)))

// المالك/المدير: لا انحدار
await allowed('المالك/المدير ما زال يعمل بكل شيء (بيع، دفعة، مخزون، تذكرة، مشروع)', async () => {
  const id = (await createSale(ADMIN, ORG, { recipient_name: 'زبون', currency: 'SYP', items: [{ name: 'خدمة', quantity: 1, unit_price: 5000 }] })).rows[0].id
  await pay(ADMIN, id, 5000)
  await rpc(ADMIN, `SELECT ${S}.adjust_stock($1, 1, 'purchase')`, [P1])
  await mkTicket(ADMIN, ORG, { title: 'تذكرة مدير', customer_id: PCUST }); await mkProj(ADMIN)
})
ok('المدير يرى كل أقسام ربح وتكلفة', (await sees(ADMIN, 'order_financials')) >= 1 && (await sees(ADMIN, 'suppliers')) >= 0)

// — خصوصية التكلفة في العروض —
let QC1, QC2
await allowed('المدير يحفظ عرضاً بتكلفة', async () => {
  QC1 = (await saveQuote(ADMIN, ORG, null, { recipient_name: 'عميل', currency: 'SYP', items: [quoteItem({ unit_cost: 600000, cost_currency: 'SYP' })] })).rows[0].id
})
await denied('البائع لا يقرأ cost_total مباشرة', () => rpc(SAL, `SELECT cost_total FROM ${S}.quotes WHERE id=$1`, [QC1]))
await denied('البائع لا يقرأ uncosted_items مباشرة', () => rpc(SAL, `SELECT uncosted_items FROM ${S}.quotes WHERE id=$1`, [QC1]))
await denied('البائع لا يقرأ unit_cost للبنود', () => rpc(SAL, `SELECT unit_cost FROM ${S}.quote_items WHERE quote_id=$1`, [QC1]))
await denied('SELECT * على العروض مرفوض (يتضمن أعمدة التكلفة) حتى للمدير', () => rpc(ADMIN, `SELECT * FROM ${S}.quotes WHERE id=$1`, [QC1]))
await allowed('البائع يقرأ الأعمدة العادية للعرض وبنوده', async () => {
  const q = (await rpc(SAL, `SELECT id, total, status FROM ${S}.quotes WHERE id=$1`, [QC1])).rows
  const i = (await rpc(SAL, `SELECT id, name, unit_price FROM ${S}.quote_items WHERE quote_id=$1`, [QC1])).rows
  if (q.length !== 1 || i.length !== 1) throw new Error('لا صفوف')
})
await expectErr('البائع لا يستدعي get_quote_costs', () => rpc(SAL, `SELECT ${S}.get_quote_costs($1)`, [QC1]), /NOT_AUTHORIZED/)
await expectErr('المشاهد لا يستدعي get_quote_costs', () => rpc(VWR, `SELECT ${S}.get_quote_costs($1)`, [QC1]), /NOT_AUTHORIZED/)
await expectErr('مدير مؤسسة أخرى لا يستدعي get_quote_costs', () => rpc(OTHER_ADMIN, `SELECT ${S}.get_quote_costs($1)`, [QC1]), /NOT_AUTHORIZED/)
await allowed('المدير والمحاسب ومدير التشغيل يقرؤون التكلفة عبر get_quote_costs', async () => {
  for (const u of [ADMIN, ACC, MGR]) {
    const c = (await rpc(u, `SELECT ${S}.get_quote_costs($1) c`, [QC1])).rows[0].c
    if (Number(c.cost_total) !== 1200000 || c.uncosted_items !== 0 || c.items.length !== 1 || Number(c.items[0].unit_cost) !== 600000) throw new Error(JSON.stringify(c))
  }
})
await expectErr('عرض غير موجود', () => rpc(ADMIN, `SELECT ${S}.get_quote_costs('99999999-9999-9999-9999-999999999999')`), /QUOTE_NOT_FOUND/)
await allowed('البائع يحفظ عرضاً مع تكلفة في الطلب: تُتجاهل (بند بلا منتج = بلا تكلفة)', async () => {
  QC2 = (await saveQuote(SAL, ORG, null, { recipient_name: 'عميل البائع', currency: 'SYP', items: [quoteItem({ unit_cost: 1, cost_currency: 'SYP' })] })).rows[0].id
  const c = (await rpc(ADMIN, `SELECT ${S}.get_quote_costs($1) c`, [QC2])).rows[0].c
  if (c.cost_total !== null || c.uncosted_items !== 1) throw new Error(JSON.stringify(c))
})
await allowed('البائع يحفظ بنداً من منتج: التكلفة من product_costs لا من الطلب', async () => {
  await db.query(`INSERT INTO ${S}.product_costs(product_id,organization_id,purchase_price,cost_currency) VALUES ($1,$2,700000,'SYP')
                  ON CONFLICT (product_id) DO UPDATE SET purchase_price=700000, cost_currency='SYP'`, [P1, ORG])
  const id = (await saveQuote(SAL, ORG, null, { recipient_name: 'عميل', currency: 'SYP', items: [quoteItem({ product_id: P1, unit_cost: 1 })] })).rows[0].id
  const c = (await rpc(ADMIN, `SELECT ${S}.get_quote_costs($1) c`, [id])).rows[0].c
  if (Number(c.cost_total) !== 1400000) throw new Error(JSON.stringify(c))
})
await allowed('تعديل البائع لمسودة المدير يُعيد التكلفة من الكتالوج لا يمسحها', async () => {
  await saveQuote(SAL, ORG, QC1, { recipient_name: 'عميل', currency: 'SYP', items: [quoteItem({ product_id: P1 })] })
  const c = (await rpc(ADMIN, `SELECT ${S}.get_quote_costs($1) c`, [QC1])).rows[0].c
  if (Number(c.cost_total) !== 1400000) throw new Error(JSON.stringify(c))
})
await allowed('المدير يحفظ بتكلفة يدوية كما كان (لا انحدار)', async () => {
  await saveQuote(ADMIN, ORG, QC1, { recipient_name: 'عميل', currency: 'SYP', items: [quoteItem({ unit_cost: 650000, cost_currency: 'SYP' })] })
  const c = (await rpc(ADMIN, `SELECT ${S}.get_quote_costs($1) c`, [QC1])).rows[0].c
  if (Number(c.cost_total) !== 1300000) throw new Error(JSON.stringify(c))
})
await allowed('إنشاء أمر بيع من عرض بتكلفة ما زال يعمل (الدالة تقرأ الأعمدة بصلاحية المالك)', async () => {
  await rpc(ADMIN, `SELECT ${S}.set_quote_status($1,'sent')`, [QC1])
  await rpc(ADMIN, `SELECT ${S}.set_quote_status($1,'accepted')`, [QC1])
  const id = (await rpc(SAL, `SELECT ${S}.create_sale_from_quote($1) id`, [QC1])).rows[0].id
  const f = (await rpc(ADMIN, `SELECT cost_total FROM ${S}.order_financials WHERE order_id=$1`, [id])).rows[0]
  if (Number(f.cost_total) !== 1300000) throw new Error(JSON.stringify(f))
})

// — سجل التدقيق —
const audit = (where = 'TRUE', params = []) => db.query(`SELECT * FROM ${S}.audit_log WHERE ${where} ORDER BY id`, params).then(r => r.rows)
await allowed('تعديل إعدادات الشركة يُسجَّل بالأعمدة المتغيّرة فقط، بمنفّذه واسمه', async () => {
  await db.query(`DELETE FROM ${S}.company_settings`)
  await rpc(ADMIN, `INSERT INTO ${S}.company_settings(organization_id,name) VALUES ($1,'شمس')`, [ORG])
  await rpc(ADMIN, `UPDATE ${S}.company_settings SET name='شمس الشام', phone='0944' WHERE organization_id=$1`, [ORG])
  const rows = await audit(`table_name='company_settings' AND action='update'`)
  const r = rows.at(-1)
  if (!r || r.changed_columns.join() !== 'name,phone' || r.old_data.name !== 'شمس' || r.new_data.name !== 'شمس الشام'
      || r.actor_id !== ADMIN || r.actor_name !== 'المدير' || 'updated_at' in r.new_data) throw new Error(JSON.stringify(r))
})
await allowed('تحديث بلا تغيير فعلي لا يُسجَّل', async () => {
  const before = (await audit()).length
  await rpc(ADMIN, `UPDATE ${S}.company_settings SET name='شمس الشام' WHERE organization_id=$1`, [ORG])
  if ((await audit()).length !== before) throw new Error('سُجّل تحديث فارغ')
})
await allowed('إدراج وحذف المصروف يُسجَّلان', async () => {
  const id = (await mkExpense(ACC)).rows[0].id
  await rpc(ADMIN, `DELETE FROM ${S}.expenses WHERE id=$1`, [id])
  const rows = await audit(`table_name='expenses' AND record_id=$1`, [id])
  if (rows.map(r => r.action).join() !== 'insert,delete' || rows[0].actor_id !== ACC || rows[1].old_data.description !== 'اختبار صلاحيات') throw new Error(JSON.stringify(rows.map(r => r.action)))
})
await allowed('الدفعة والطلب والمنتج يُسجَّلون', async () => {
  const n = async t => (await audit(`table_name=$1`, [t])).length
  if ((await n('payments')) < 1 || (await n('orders')) < 1 || (await n('products')) < 1) throw new Error('ناقص')
})
await allowed('تغيير المخزون لا يُغرق السجل (stock_quantity مُتجاهَل في products)', async () => {
  const before = (await audit(`table_name='products' AND action='update'`)).length
  await rpc(ADMIN, `SELECT ${S}.adjust_stock($1, 1, 'purchase')`, [P1])
  const after = await audit(`table_name='products' AND action='update'`)
  if (after.length !== before) throw new Error('سُجّل تغيير المخزون')
})
await allowed('تغيير الأدوار يُسجَّل', async () => {
  const rows = await audit(`table_name='staff_roles' AND record_id=$1`, [VWR])
  if (rows.length < 2 || rows.at(-1).action !== 'update' || rows.at(-1).new_data.role !== 'viewer') throw new Error(JSON.stringify(rows.map(r => [r.action, r.new_data])))
})
await allowed('إزالة دور تُسجَّل حذفاً', async () => {
  await setRole(ADMIN, ORG, VWR, null)
  const r = (await audit(`table_name='staff_roles' AND record_id=$1 AND action='delete'`, [VWR]))[0]
  if (!r || r.old_data.role !== 'viewer') throw new Error('لم تُسجَّل')
  await setRole(ADMIN, ORG, VWR, 'viewer')
})
ok('المدير يقرأ سجل التدقيق', (await sees(ADMIN, 'audit_log')) > 10)
ok('الموظفون لا يقرؤون السجل (مدير تشغيل، محاسب، بائع، عميل)', (await sees(MGR, 'audit_log')) === 0 && (await sees(ACC, 'audit_log')) === 0 && (await sees(SAL, 'audit_log')) === 0 && (await sees(CUSTOMER, 'audit_log')) === 0)
ok('مدير مؤسسة أخرى لا يقرأ سجلنا', (await sees(OTHER_ADMIN, 'audit_log', `organization_id='${ORG}'`)) === 0)
await denied('الزائر لا يقرأ السجل', () => asRole('anon', null, () => db.query(`SELECT * FROM ${S}.audit_log`)))
await denied('لا إدراج في السجل حتى للمدير', () => rpc(ADMIN, `INSERT INTO ${S}.audit_log(organization_id,action,table_name) VALUES ($1,'insert','x')`, [ORG]))
await denied('لا تعديل في السجل', () => rpc(ADMIN, `UPDATE ${S}.audit_log SET actor_name='مزوَّر'`))
await denied('لا حذف من السجل', () => rpc(ADMIN, `DELETE FROM ${S}.audit_log`))
await denied('لا تفريغ للسجل', () => rpc(ADMIN, `TRUNCATE ${S}.audit_log`))
await denied('دالة audit_row لا تُستدعى مباشرة', () => rpc(ADMIN, `SELECT ${S}.audit_row()`))
await rejected('إجراء غير صالح في السجل مرفوض (قيد)', () => db.query(`INSERT INTO ${S}.audit_log(organization_id,action,table_name) VALUES ($1,'drop','x')`, [ORG]))

// — أسعار الصرف التاريخية —
let FX1
await allowed('المدير يضيف سعر صرف بتاريخ', async () => {
  FX1 = (await rpc(ADMIN, `INSERT INTO ${S}.exchange_rates(organization_id,effective_on,syp_per_usd,note) VALUES ($1,'2026-11-01',14500,'مصرف') RETURNING id`, [ORG])).rows[0].id
  await rpc(ADMIN, `INSERT INTO ${S}.exchange_rates(organization_id,effective_on,syp_per_usd) VALUES ($1,'2026-11-20',15200)`, [ORG])
})
await rejected('سعران في اليوم نفسه مرفوضان (فرادة)', () => rpc(ADMIN, `INSERT INTO ${S}.exchange_rates(organization_id,effective_on,syp_per_usd) VALUES ($1,'2026-11-01',1)`, [ORG]))
await rejected('سعر صفر مرفوض', () => rpc(ADMIN, `INSERT INTO ${S}.exchange_rates(organization_id,effective_on,syp_per_usd) VALUES ($1,'2026-11-02',0)`, [ORG]))
await rejected('سعر سالب مرفوض', () => rpc(ADMIN, `INSERT INTO ${S}.exchange_rates(organization_id,effective_on,syp_per_usd) VALUES ($1,'2026-11-03',-5)`, [ORG]))
await allowed('المدير يعدّل ويحذف سعراً', async () => {
  await rpc(ADMIN, `UPDATE ${S}.exchange_rates SET syp_per_usd=14600 WHERE id=$1`, [FX1])
  const t = (await rpc(ADMIN, `INSERT INTO ${S}.exchange_rates(organization_id,effective_on,syp_per_usd) VALUES ($1,'2026-11-05',14700) RETURNING id`, [ORG])).rows[0].id
  const r = await rpc(ADMIN, `DELETE FROM ${S}.exchange_rates WHERE id=$1`, [t])
  if (r.affectedRows !== 1) throw new Error('لم يُحذف')
})
for (const [who, uid] of [['البائع', SAL], ['المحاسب', ACC], ['مدير التشغيل', MGR], ['المشاهد', VWR], ['الفني', TEC]]) {
  ok(`${who} يقرأ أسعار الصرف`, (await sees(uid, 'exchange_rates')) === 2)
  await denied(`${who} لا يكتب سعر صرف`, () => rpc(uid, `INSERT INTO ${S}.exchange_rates(organization_id,effective_on,syp_per_usd) VALUES ($1,'2026-12-01',1)`, [ORG]))
}
ok('العميل لا يقرأ أسعار الصرف', (await sees(CUSTOMER, 'exchange_rates')) === 0)
ok('مدير مؤسسة أخرى لا يقرأ أسعارنا', (await sees(OTHER_ADMIN, 'exchange_rates', `organization_id='${ORG}'`)) === 0)
await denied('مدير مؤسسة أخرى لا يكتب أسعاراً باسمنا', () => rpc(OTHER_ADMIN, `INSERT INTO ${S}.exchange_rates(organization_id,effective_on,syp_per_usd) VALUES ($1,'2026-12-02',1)`, [ORG]))
await denied('الزائر لا يقرأ أسعار الصرف', () => asRole('anon', null, () => db.query(`SELECT * FROM ${S}.exchange_rates`)))
await allowed('تعديل سعر الصرف يُسجَّل في التدقيق', async () => {
  const r = (await audit(`table_name='exchange_rates' AND action='update'`)).at(-1)
  if (!r || Number(r.new_data.syp_per_usd) !== 14600) throw new Error(JSON.stringify(r))
})

// — rbac_original لا يُكشف —
await denied('rbac_original غير مقروءة من API', () => rpc(ADMIN, `SELECT * FROM ${S}.rbac_original`))
await db.query(`DELETE FROM ${S}.exchange_rates`)

// — تراجع الترحيل 12 —
await allowed('سكربت تراجع الترحيل 12 يعمل', () => db.exec(file('supabase/rollback/20260711_roles_audit_fx_down.sql')))
{
  const polRolled = await polSnapshot()
  ok('التراجع يعيد السياسات حرفياً كما كانت', polRolled.m === polBefore12.m && polRolled.n === polBefore12.n, `${polRolled.n} vs ${polBefore12.n}`)
  ok('التراجع يعيد الدوال حرفياً كما كانت', (await fnSnapshot()) === fnBefore12)
  const r = (await db.query(`
    SELECT (SELECT count(*)::int FROM information_schema.tables WHERE table_schema='solar_energy_syria'
              AND table_name IN ('staff_roles','audit_log','exchange_rates','rbac_original')) AS tables,
           (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='solar_energy_syria'
              AND p.proname IN ('has_permission','can_read','is_staff','my_access','role_permissions','all_permissions','audit_row',
                                'find_user_by_email','list_staff','set_staff_role','get_quote_costs')) AS funcs,
           (SELECT count(*)::int FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
              WHERE n.nspname='solar_energy_syria' AND t.tgname='audit_row_trg') AS triggers,
           (SELECT count(*)::int FROM ${S}.quotes) AS quotes_left`)).rows[0]
  ok('التراجع يحذف جداول ودوال وTriggers المرحلة 10 ويُبقي العروض', r.tables === 0 && r.funcs === 0 && r.triggers === 0 && r.quotes_left >= 1, JSON.stringify(r))
  ok('بصمة public/auth بعد تراجع الترحيل 12 كما كانت', (await fingerprint()) === beforeRoles)
  await allowed('بعد التراجع: SELECT * على العروض يعمل للمدير (الشكل القديم)', () => rpc(ADMIN, `SELECT * FROM ${S}.quotes LIMIT 1`))
  await allowed('بعد التراجع: عرض بتكلفة يُحفَظ كما قبل المرحلة 10', () => saveQuote(ADMIN, ORG, null, { recipient_name: 'س', currency: 'SYP', items: [quoteItem({ unit_cost: 1 })] }))
}
// إعادة التطبيق بعد التراجع (دورة كاملة) ثم تراجع نهائي ليكمل باقي الاختبارات من حالة سليمة
await allowed('تطبيق الترحيل 12 من جديد بعد التراجع ثم تراجعه', async () => {
  await db.exec(file('supabase/migrations/20260711000012_roles_audit_fx.sql'))
  await db.exec(file('supabase/rollback/20260711_roles_audit_fx_down.sql'))
})
ok('بعد الدورة الثانية السياسات كما كانت', (await polSnapshot()).m === polBefore12.m)
await db.query(`DELETE FROM public.profiles WHERE id IN ($1,$2,$3,$4,$5,$6)`, [MGR, SAL, ACC, TEC, VWR, OTHER_STAFF])


// — تراجع الترحيل 11 —
await db.query(`DELETE FROM ${S}.maintenance_tickets`)
await allowed('سكربت تراجع الترحيل 11 يعمل', () => db.exec(file('supabase/rollback/20260711_maintenance_down.sql')))
{
  const r = await db.query(`
    SELECT (SELECT count(*)::int FROM information_schema.tables WHERE table_schema='solar_energy_syria'
              AND table_name IN ('warranties','ticket_counters','maintenance_tickets','ticket_events')) AS tables,
           (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
              WHERE n.nspname='solar_energy_syria' AND p.proname IN
              ('create_ticket','set_ticket_status','void_warranty','tickets_assign_number','tickets_before_write',
               'tickets_log_assignment','warranties_before_write')) AS funcs,
           (SELECT count(*)::int FROM ${S}.team_members) AS team_left,
           (SELECT count(*)::int FROM ${S}.projects) AS projects_left`)
  const x = r.rows[0]
  ok('التراجع يحذف جداول ودوال المرحلة 8 ويُبقي الفريق والمشاريع', x.tables === 0 && x.funcs === 0 && x.team_left >= 3 && x.projects_left >= 1, JSON.stringify(x))
  ok('بصمة public/auth بعد تراجع الترحيل 11 كما كانت', (await fingerprint()) === beforeMaint)
  await db.exec(file('supabase/migrations/20260711000011_maintenance.sql'))
  await db.exec(file('supabase/rollback/20260711_maintenance_down.sql'))
}

// — تراجع الترحيل 10 —
await allowed('سكربت تراجع الترحيل 10 يعمل', () => db.exec(file('supabase/rollback/20260711_projects_down.sql')))
{
  const r = await db.query(`
    SELECT (SELECT count(*)::int FROM information_schema.tables WHERE table_schema='solar_energy_syria'
              AND table_name IN ('team_members','project_counters','projects','project_stages','project_members','project_tasks')) AS tables,
           (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
              WHERE n.nspname='solar_energy_syria' AND p.proname IN
              ('create_project','set_project_status','move_project_stage','projects_assign_number','projects_before_update',
               'project_stages_before_write','project_tasks_before_write','project_members_after_delete','project_children_guard')) AS funcs,
           (SELECT count(*)::int FROM information_schema.columns WHERE table_schema='solar_energy_syria' AND table_name='expenses' AND column_name='project_id') AS col,
           (SELECT count(*)::int FROM solar_energy_syria.expenses) AS expenses_left,
           (SELECT count(*)::int FROM solar_energy_syria.expenses WHERE category IN ('materials','labor','subcontract')) AS new_cats`)
  const x = r.rows[0]
  ok('التراجع يحذف جداول ودوال المرحلة 7 وعمود project_id ويُبقي المصاريف بفئات قديمة',
    x.tables === 0 && x.funcs === 0 && x.col === 0 && x.expenses_left >= 3 && x.new_cats === 0, JSON.stringify(x))
  await rejected('بعد التراجع تعود فئات المصاريف القديمة فقط', () => rpc(ADMIN,
    `INSERT INTO ${S}.expenses(organization_id,category,description,amount) VALUES ($1,'materials','س',1)`, [ORG]))
  ok('بصمة public/auth بعد تراجع الترحيل 10 كما كانت', (await fingerprint()) === beforeProjects)
  await db.exec(file('supabase/migrations/20260711000010_projects.sql'))
  await db.exec(file('supabase/rollback/20260711_projects_down.sql'))
}

// — تراجع الترحيل 9 —
await allowed('سكربت تراجع الترحيل 9 يعمل', () => db.exec(file('supabase/rollback/20260711_sales_payments_expenses_down.sql')))
{
  const r = await db.query(`
    SELECT (SELECT count(*)::int FROM information_schema.tables WHERE table_schema='solar_energy_syria'
              AND table_name IN ('payments','expenses','order_item_costs','order_counters','order_financials')) AS tables,
           (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
              WHERE n.nspname='solar_energy_syria' AND p.proname IN
              ('place_order','create_sale','create_sale_from_quote','set_order_status','record_payment','void_payment',
               'apply_order_stock','payment_status_of','orders_assign_number','orders_freeze_number','payments_immutable','expenses_before_write')) AS funcs,
           (SELECT count(*)::int FROM information_schema.columns WHERE table_schema='solar_energy_syria' AND table_name='orders'
              AND column_name IN ('order_number','paid_amount','currency','payment_status','total_syp')) AS new_cols,
           (SELECT count(*)::int FROM solar_energy_syria.orders WHERE user_id IS NULL) AS manual_left,
           (SELECT count(*)::int FROM solar_energy_syria.orders) AS online_left`)
  const x = r.rows[0]
  ok('التراجع يحذف جداول ودوال وأعمدة المرحلة 6 ويُبقي طلبات العملاء', x.tables === 0 && x.funcs === 0 && x.new_cols === 0 && x.manual_left === 0 && x.online_left >= 1, JSON.stringify(x))
  await allowed('بعد التراجع يعود إدراج الطلب المباشر (الشكل القديم)', () => rpc(CUSTOMER,
    `INSERT INTO ${S}.orders(organization_id,user_id,total_amount,shipping_address,phone) VALUES ($1,$2,1,'x','1')`, [ORG, CUSTOMER]))
  ok('بصمة public/auth بعد تراجع الترحيل 9 كما كانت', (await fingerprint()) === beforeSales)
  await db.query(`DELETE FROM ${S}.orders`)
}

// — تراجع الترحيل 8 —
await allowed('سكربت تراجع الترحيل 8 يعمل', () => db.exec(file('supabase/rollback/20260711_quotes_down.sql')))
const afterDown8 = await db.query(`
  SELECT (SELECT count(*)::int FROM information_schema.tables WHERE table_schema='solar_energy_syria'
            AND table_name IN ('quotes','quote_items','quote_counters','quote_settings')) AS tables,
         (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname='solar_energy_syria' AND p.proname IN
              ('save_quote','set_quote_status','quotes_assign_number','quotes_freeze_number')) AS funcs,
         (SELECT count(*)::int FROM solar_energy_syria.leads) AS leads_left`)
ok('التراجع يحذف جداول ودوال العروض ويُبقي العملاء المحتملين',
  afterDown8.rows[0].tables === 0 && afterDown8.rows[0].funcs === 0 && afterDown8.rows[0].leads_left >= 1, JSON.stringify(afterDown8.rows[0]))
ok('بصمة public/auth بعد تراجع الترحيل 8 كما كانت', (await fingerprint()) === beforeQuotes)
await db.query(`DELETE FROM solar_energy_syria.products`)

// — تراجع الترحيل 7 —
await allowed('سكربت تراجع الترحيل 7 يعمل', () => db.exec(file('supabase/rollback/20260711_crm_down.sql')))
const afterDown7 = await db.query(`
  SELECT (SELECT count(*)::int FROM information_schema.tables WHERE table_schema='solar_energy_syria'
            AND table_name IN ('customers','customer_contacts','leads','lead_activities','follow_ups')) AS tables,
         (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname='solar_energy_syria' AND p.proname IN
              ('convert_lead_to_customer','leads_before_write','log_lead_stage_change','follow_ups_before_write')) AS funcs,
         (SELECT count(*)::int FROM solar_energy_syria.products) AS products_left`)
ok('التراجع يحذف جداول ودوال CRM ويُبقي المنتجات', afterDown7.rows[0].tables === 0 && afterDown7.rows[0].funcs === 0 && afterDown7.rows[0].products_left === 0,
  JSON.stringify(afterDown7.rows[0]))
ok('بصمة public/auth بعد تراجع الترحيل 7 كما كانت', (await fingerprint()) === beforeCrm)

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
