# بنية قاعدة البيانات — Shams Pro

> الحالة: **وثيقة المرحلة 0** — تصف الوضع الحالي، قواعد العزل على القاعدة المشتركة، والتصميم المقترح.
> لن يُنفَّذ أي ترحيل جديد قبل فحص القاعدة الحيّة (§6) وموافقتك.

---

## 1. البيئة: قاعدة Supabase مشتركة (مؤقتاً)

خلال فترة التطوير والاختبار يبقى المشروع على مشروع Supabase المشترك مع تطبيقات أخرى. **لا يُنشأ مشروع Supabase جديد الآن.**
عند البيع يُنقل المشروع إلى مشروع Supabase مستقل يملكه المشتري (انظر §7).

### قواعد العزل الإلزامية

| # | القاعدة |
|---|---|
| R1 | كل كائنات Shams Pro (جداول، Views، دوال، Triggers، أنواع) تُنشأ **فقط** داخل schema `solar_energy_syria`. هذا هو معرّف المشروع على القاعدة المشتركة. |
| R2 | **ممنوع** إنشاء أو تعديل أو حذف أي شيء في `public` أو `auth` أو `storage` (عدا buckets المشروع وسياساتها — انظر R7). |
| R3 | الجداول المشتركة (`public.profiles`, `public.organizations`, `public.organization_members`, `public.projects`) **للقراءة فقط** عبر Views بـ `security_invoker = true`. |
| R4 | كل جدول جديد: عمود `organization_id NOT NULL` + `ENABLE ROW LEVEL SECURITY` + سياسات تقيّد الوصول بأعضاء المؤسسة. لا سياسة `USING (TRUE)` إلا لبيانات عامة مقصودة وموثقة. |
| R5 | لا دوال في `public`، ولا Triggers على `auth.users`، ولا Event Triggers، ولا تعديل لـ `ALTER DEFAULT PRIVILEGES` خارج schema المشروع. |
| R6 | كل دالة `SECURITY DEFINER` تضبط `SET search_path` صراحةً وتُمنح فقط للأدوار اللازمة. |
| R7 | Buckets التخزين تحمل بادئة `shams-pro-` (أو الموجود حالياً `product-images` بعد التحقق)، وسياساتها على `storage.objects` تُقيَّد بـ `bucket_id` الخاص بالمشروع **حصراً**، وأسماء السياسات تبدأ بـ `shams_pro_`. |
| R8 | كل ترحيل يحتوي قسم `-- DOWN` (تراجع) حيث يمكن، وتعليقاً يصف أثره، ويُختبر على نسخة محلية (`supabase start`) قبل القاعدة المشتركة. |
| R9 | لا معرّفات مشاريع ولا مفاتيح في الكود — كلها من متغيرات البيئة. |

---

## 1.1 نتيجة فحص القاعدة الحيّة (2026-11-28 — قراءة فقط)

| البند | النتيجة |
|---|---|
| المشروع المشترك | "Multi-Tenant-projects" — يعمل. معرّف المؤسسة في `.env` موجود فيه (مؤسسة "solar"، عضو واحد) |
| المشروع القديم "solar energy" | **متوقف (Paused)** — كان `.env` يشير إليه، لذلك فشل الاتصال (النطاق لا يُحلّ). أي بيانات فيه غير متاحة حتى استعادته |
| schema `solar_energy_syria` | **غير موجودة** في القاعدة المشتركة — الترحيلات لم تُطبَّق عليها قط |
| Schemas التطبيقات الأخرى | `clinic`, `cms`, `expense` (+ `public` المشتركة) |
| جداول `public` | `profiles`, `organizations`, `organization_members`, `projects` فقط — لا جداول باسم products/orders (كتلة النقل القديمة لم تكن لتؤثر، وحُذفت احتياطاً) |
| `public.profiles` | `id, email, full_name, avatar_url, created_at` — **لا يوجد `phone`** (عُدّل الـ View) |
| أدوار العضوية | `owner`, `admin`, `member` |
| Triggers على `auth.users` | `public.handle_new_user` (مشترك)، `cms.consume_pending_invitation` |
| سجل الترحيلات `supabase_migrations` | يخص تطبيق clinic (0001–0007). **لا تستخدم `supabase db push` من هذا المستودع** — نُطبّق ترحيلاتنا عبر `supabase db query --linked -f <file>` دون المساس بسجل الآخرين |
| Exposed schemas | `public`, `graphql_public`, `expense` — يجب إضافة `solar_energy_syria` |
| Buckets | `case-media`, `media`, `x-rays` (لتطبيقات أخرى) — لا يوجد `product-images` |

### تعديلات الترحيلات قبل التطبيق
- حُذف `CREATE EXTENSION "uuid-ossp"` واستُبدل بـ `gen_random_uuid()` المدمجة (لا تثبيت شيء في public).
- حُذفت كتلة نقل جداول `public.*` وكتلة `ADD COLUMN organization_id`.
- View `profiles` يُرجع `NULL::text AS phone`.
- الترحيل 2 أصبح قابلاً لإعادة التشغيل (حذف السياسات الحالية قبل إنشائها).
- أُضيف سكربت تراجع: `supabase/rollback/20260711_solar_energy_syria_down.sql` (يحذف schema المشروع فقط).

### تجربة محلية قبل التطبيق (PGlite — PostgreSQL محلي، بدون اتصال بالقاعدة المشتركة)
بيئة مصغّرة بنفس شكل الجداول المشتركة. النتائج: الترحيلان يُطبَّقان ويُعاد تطبيقهما بدون أخطاء · لا كائنات جديدة في `public` · لا extensions · RLS: الزائر يقرأ ولا يكتب، العميل لا يضيف منتجات ولا ينشئ طلباً باسم غيره، مدير مؤسسة أخرى لا يرى ولا يعدّل بياناتنا · التراجع يحذف كل شيء ويترك الجداول المشتركة سليمة · ثغرة S1 (تسعير من المتصفح) ما زالت قائمة كما في التدقيق.

### أثر تطبيق الترحيلين على القاعدة المشتركة
- يُنشئ schema جديدة `solar_energy_syria` وكل كائناتها داخلها فقط.
- المفاتيح الخارجية من جداولنا إلى `public.organizations` و`public.profiles` تضيف قيوداً داخلية (RI triggers) على هذين الجدولين: حذف مؤسسة أو ملف شخصي يحذف بياناته في جداولنا تلقائياً (`ON DELETE CASCADE`). لا يتغير أي سلوك للتطبيقات الأخرى.
- لا تعديل على `supabase_migrations` ولا على أي schema أخرى.

### فحص القاعدة الحيّة قبل المرحلة 3 (2026-11-29 — قراءة فقط)
| البند | النتيجة |
|---|---|
| schema المشروع | 7 كائنات: 5 جداول (products, orders, order_items, saved_calculations, company_settings) + Viewان |
| عدد الصفوف | **صفر في كل جداول المشروع** — لا بيانات حقيقية بعد، فلا حاجة لنقل بيانات مع ترحيل المرحلة 3 |
| أعمدة `products` | 13 عموداً كما في الترحيل 1، وقيد `category` على القيم الأربع ما زال قائماً |
| schemas الأخرى | `clinic`, `cms`, `expense` كما هي — لم يتغير شيء منذ آخر ترحيل |
| Buckets | `case-media`, `media`, `x-rays`, `shams-pro-branding` (لنا) |
| المؤسسات | 14 مؤسسة في `public.organizations` (معظمها شخصية من `handle_new_user`) |

### تجربة محلية لترحيل المرحلة 3 (2026-11-29 — PGlite، بلا اتصال بالقاعدة المشتركة)
`supabase/checks/local-rls/run.mjs` — **71 فحصاً ناجحاً · 0 فاشل** (كانت 29 قبل المرحلة 3):
- الترحيل 5 يُطبَّق ويُعاد تطبيقه بلا أخطاء، وبصمة `public`/`auth`/`storage` قبله وبعده **متطابقة**.
- الفئات والعلامات: الزائر يقرأ ولا يكتب، العميل لا يكتب، المدير يكتب لمؤسسته فقط، وقيود الـ slug و`legacy_key` والفرادة تعمل.
- الموردون وأسعار الشراء: **لا يقرؤها الزائر ولا العميل ولا مدير مؤسسة أخرى** (صفر صفوف أو رفض صلاحية).
- `adjust_stock`: يزيد وينقص ويسجّل الحركة بالرصيد الناتج ومنفّذها؛ يرفض المخزون السالب بلا أي أثر على الرصيد أو السجل؛ يرفض غير المدير ومدير المؤسسة الأخرى والكمية صفر والمنتج غير الموجود.
- `set_stock`: يضبط الرصيد ويسجّل الفرق كتسوية، ولا يسجّل حركة إن لم يتغيّر شيء، ويرفض السالب.
- السجل غير قابل للكتابة ولا التعديل ولا الحذف من أي دور (الكتابة عبر الدالة فقط).
- تعديل `stock_quantity` مباشرة مرفوض (`STOCK_VIA_RPC_ONLY`) بينما تعديل بقية الحقول يعمل.
- `low_stock_products` يُظهر المنتج عند بلوغ حدّه الأدنى ويُخفيه بعد التوريد.
- التراجع يحذف كل كائنات المرحلة 3 ويُبقي المنتجات والجداول المشتركة سليمة.

### فحص القاعدة الحيّة قبل المرحلة 4 (2026-11-29 — قراءة فقط)
| البند | النتيجة |
|---|---|
| كائنات schema المشروع | 13: `company_settings, inventory_movements, low_stock_products, memberships, order_items, orders, product_brands, product_categories, product_costs, products, profiles, saved_calculations, suppliers` |
| الدوال | `adjust_stock, block_direct_stock_change, can_manage_branding, handle_updated_at, is_org_admin, set_stock, sync_product_legacy_category` |
| تعارض أسماء مع CRM | **صفر** (`customers, customer_contacts, leads, lead_activities, follow_ups` غير موجودة) |
| عدد الصفوف | 0 منتجات / 0 طلبات — لا بيانات تُنقل |

### تجربة محلية لترحيل المرحلة 4 — CRM (2026-11-29 — PGlite، بلا اتصال بالقاعدة المشتركة)
`supabase/checks/local-rls/run.mjs` — **142 فحصاً ناجحاً · 0 فاشل** (كانت 80 قبل المرحلة 4):
- الترحيل 7 يُطبَّق ويُعاد تطبيقه بلا أخطاء، وبصمة `public`/`auth`/`storage` قبله وبعده **متطابقة**.
- **كل جداول CRM خاصة**: الزائر مرفوض بالصلاحية، والعميل المسجّل لا يرى صفاً، ومدير مؤسسة أخرى لا يرى ولا يعدّل ولا يحذف ولا ينشئ باسمنا.
- **مفاتيح أجنبية مركّبة** `(organization_id, id)`: لا يمكن ربط جهة اتصال/عميل محتمل/نشاط/متابعة بسجل من مؤسسة أخرى.
- **مراحل البيع**: كل تغيير مرحلة يُسجَّل تلقائياً بمن نفّذه (Trigger)، «مفقود» بلا سبب مرفوض بقيد، `closed_at` يُضبط عند الإغلاق ويُصفَّر عند إعادة الفتح.
- **سجل النشاط إلحاقي**: لا UPDATE ولا DELETE ولا TRUNCATE، ولا يمكن تزوير سجل `stage_change`/`converted` ولا النشر باسم مستخدم آخر.
- **المتابعات**: `completed_at` تلقائي، ولا متابعة يتيمة (بلا عميل ولا عميل محتمل).
- **`convert_lead_to_customer`**: ينشئ العميل ويربطه ويسجّل النشاط في معاملة واحدة، يعيد العميل نفسه عند التكرار (بلا نسخة ثانية)، يرفض العميل المسجّل ومدير مؤسسة أخرى والزائر والعميل المحتمل غير الموجود.
- حذف العميل يحذف جهات اتصاله ومتابعاته ويفصل عملاءه المحتملين دون مسّ `organization_id` (`ON DELETE SET NULL (customer_id)`).
- التراجع يحذف كل كائنات المرحلة 4 ويُبقي ما قبلها سليماً وبصمة الجداول المشتركة كما كانت.

### فحص القاعدة الحيّة قبل المرحلة 5 (2026-11-29 — قراءة فقط)
| البند | النتيجة |
|---|---|
| كائنات schema المشروع | 18: 13 جدولاً من قبل + `customers, customer_contacts, follow_ups, lead_activities, leads` (و`low_stock_products, memberships, profiles` Views) |
| الدوال | 11، منها `convert_lead_to_customer, log_lead_stage_change, leads_before_write, follow_ups_before_write` |
| تعارض أسماء مع العروض | **صفر** (`quotes, quote_items, quote_counters, quote_settings` غير موجودة) |
| عدد الصفوف | 0 منتجات / 0 عملاء / 0 عملاء محتملين — لا بيانات تُنقل |
| قيود `products` | المفتاح الأساسي فقط (لا `UNIQUE(organization_id, id)`) ⇒ التحقق من انتماء المنتج للمؤسسة داخل `save_quote` بدل مفتاح مركّب |
| إصدار PostgreSQL | 17.11 |

### تجربة محلية لترحيل المرحلة 5 — العروض (2026-11-29 — PGlite، بلا اتصال بالقاعدة المشتركة)
`supabase/checks/local-rls/run.mjs` — **214 فحصاً ناجحاً · 0 فاشل** (كانت 142 قبل المرحلة 5):
- الترحيل 8 يُطبَّق ويُعاد تطبيقه بلا أخطاء، وبصمة `public`/`auth`/`storage` قبله وبعده **متطابقة**، وكذلك بعد تراجعه.
- **الحساب في الخادم**: مجموع 2,500,000 − خصم 10% (250,000) + ضريبة 5% (112,500) = 2,362,500؛ تقريب الليرة بلا كسور؛ عرض بالدولار 301.50 − 1.50 = 300.00؛ تكلفة بالدولار تُحوَّل بالضرب وبالليرة بالقسمة على سعر الصرف المثبَّت، والبند بلا تكلفة يُعدّ ولا يُختلق له رقم. **الأرقام نفسها تُختبر في `src/lib/quotes.test.ts`** فيتطابق حساب المتصفح مع الخادم.
- **الرفض**: دولار بلا سعر صرف، تكلفة بعملة مختلفة بلا سعر صرف، عرض بلا بنود، كمية صفر، سعر سالب، مستلم فارغ، خصم يتجاوز المجموع أو نسبة فوق 100%، عملة غير مدعومة، وعميل/عميل محتمل/منتج من مؤسسة أخرى — كلها برسائل واضحة، ولا يبقى عرض ناقص.
- **الخصوصية**: الزائر مرفوض، والعميل المسجّل لا يرى عرضاً ولا بنداً ولا إعدادات (فيها التكلفة)، ومدير مؤسسة أخرى لا يرى ولا يحذف ولا ينشئ ولا يعدّل باسمنا ولا يغيّر حالة عرضنا.
- **لا كتابة مباشرة**: إدراج وتعديل `quotes` و`quote_items` مرفوضان حتى للمدير، وعدّاد الترقيم لا يُقرأ ولا يُكتب من API.
- **الترقيم**: تسلسلي `Q-2026-0001`، لا يُعاد استخدام رقم محذوف، لا يتغير ولا يُفرض يدوياً، وبادئة مخصّصة تُطبَّق على الجديد.
- **الحالات**: مسودة ← مُرسل ← مقبول/مرفوض فقط؛ الإصدار يضبط `issued_at` ويقدّم العميل المحتمل إلى «عرض سعر» بسجل نشاط ولا يُرجع من هو في «تفاوض»؛ العرض الصادر لا يُعدَّل (`QUOTE_LOCKED`) ولا يُحذف؛ المسودة تُحذف مع بنودها.
- حذف العميل يفصل العرض ويُبقي اسم المستلم. التراجع يحذف كل كائنات المرحلة 5 ويُبقي العملاء المحتملين.

### فحص القاعدة الحيّة قبل المرحلة 6 (2026-11-29 — قراءة فقط)
| البند | النتيجة |
|---|---|
| عدد الصفوف | **صفر** في `orders` و`order_items` و`products` و`quotes` — لا بيانات تُنقل ولا طلبات حقيقية تتأثر بتغيير أنواع الأعمدة |
| تعارض أسماء | **صفر** (`payments, expenses, order_item_costs, order_counters` والدوال الست غير موجودة، وأعمدة `orders` الجديدة غير موجودة) |
| إصدار PostgreSQL | 17.11 (يدعم `ON DELETE SET NULL (col)` المستخدم في المفاتيح المركّبة) |
| تنبيه | الترحيل 9 **يسحب** `INSERT/UPDATE/DELETE` عن `orders`/`order_items` من `authenticated`: الكود القديم (إدراج مباشر) يتوقف عند التطبيق، فيُنشر الكود الجديد معه في وقت واحد |

### تجربة محلية لترحيل المرحلة 6 — المبيعات والمدفوعات والمصاريف (2026-11-29 — PGlite، بلا اتصال بالقاعدة المشتركة)
`supabase/checks/local-rls/run.mjs` — **369 فحصاً ناجحاً · 0 فاشل** (كانت 214 قبل المرحلة 6):
- الترحيل 9 يُطبَّق ويُعاد تطبيقه بلا أخطاء، وبصمة `public`/`auth`/`storage` قبله وبعده **متطابقة**، وكذلك بعد تراجعه.
- **إغلاق S1**: إدراج مباشر في `orders`/`order_items` مرفوض للعميل والمدير والزائر. `place_order` تتجاهل سعر المتصفح
  (المجموع 2,500,000 من جدول المنتجات)، وتدمج البنود المكررة، وترفض: منتجاً معطَّلاً أو من مؤسسة أخرى، مخزوناً غير كافٍ،
  كمية صفراً/كسرية/سالبة، عنواناً أو هاتفاً فارغاً، وزائراً. الرفض لا يُبقي طلباً ولا يستهلك رقماً.
- **المخزون**: لا خصم عند الطلب؛ التأكيد يخصم (حركات `sale` مرتبطة بالطلب) ولا يخصم مرتين؛ **فشل بند واحد في التأكيد ذرّي**
  (المخزون والسجل والحالة كما كانت)؛ إلغاء المؤكَّد يعيد المخزون بحركة `return`؛ إلغاء المعلّق لا يمسّه؛ تعديل `stock_quantity` مباشرة ما زال مرفوضاً.
- **الحالات**: الانتقالات المسموحة فقط (لا قفز، لا رجوع من «سُلّم» أو «ملغى»)؛ العميل ومدير مؤسسة أخرى لا يغيّران حالة.
- **`create_sale`**: 2,333,333 − خصم 10% (233,333) + ضريبة 5% (105,000) = 2,205,000؛ عملة الدولار 451.50$ والإجمالي بالليرة 6,321,000؛
  تكلفة بالليرة تُحوَّل للدولار (150$ ⇒ ربح 301.50$)؛ العميل المحتمل ⇒ «تم البيع» بسجل نشاط، و«مفقود» لا يتغير؛ يرفض (ذرّياً):
  دولاراً بلا سعر صرف، بلا بنود، مشترياً بلا اسم، كمية صفراً، سعراً سالباً، خصماً يتجاوز المجموع، كمية كسرية لبند مخزني،
  منتجاً/عميلاً من مؤسسة أخرى، مخزوناً غير كافٍ، وغير المدير.
- **التحويل من عرض**: لا يُحوَّل إلا العرض المقبول؛ ينسخ المجاميع والبنود والتكلفة كما ثُبّتت؛ مرة واحدة (`QUOTE_ALREADY_CONVERTED` + فهرس فريد جزئي)؛
  بعد إلغاء الأمر يُعاد التحويل؛ يخصم المخزون ويعيده عند الإلغاء.
- **المدفوعات**: جزئية ثم كاملة (`partial` ⇒ `paid`)؛ دولار على طلب بالليرة يتطلب سعر صرف (50$ × 14,000 = 700,000)؛ ليرة على طلب بالدولار
  (3,000,000 ÷ 14,000 = 214.29$) والإكمال بالقرش 451.50$؛ يرفض: الزيادة عن المتبقي (حتى بقرش)، مبلغاً صفراً/سالباً، طريقة غير معروفة،
  طلباً ملغى، وغير المدير؛ إلغاء الدفعة بسبب إلزامي يخفّض المدفوع ويسجّل من ألغى؛ لا إلغاء ثانٍ؛ **الإلغاء مرفوض مع دفعات فعّالة** ويعمل بعد إلغائها.
- **السجل إلحاقي**: INSERT/UPDATE/DELETE المباشرة على `payments` مرفوضة، وTrigger يمنع تعديل المبلغ أو سبب الإلغاء حتى للدور الإداري.
- **الخصوصية**: العميل يرى طلباته وبنودها فقط، ولا يرى `order_item_costs` ولا `order_financials` ولا `payments`؛ مدير مؤسسة أخرى لا يرى طلباتنا ولا ربحنا
  ولا دفعاتنا ولا مصاريفنا ولا يعدّلها؛ الزائر مرفوض على الدفعات والربح والمصاريف؛ عدّاد الترقيم غير مقروء من API.
- **الربح** (`order_financials`): التكلفة 1,200,000 وبند بلا تكلفة والربح 900,000 قبل الضريبة؛ لقطة التكلفة من سعر الشراء لطلب المتجر.
- **المصاريف**: إنشاء وتعديل وحذف للمدير، `updated_at`، ومرفوض: مبلغ صفر، فئة/عملة غير معروفة، وصف فارغ، مورّد من مؤسسة أخرى، العميل والزائر ومدير مؤسسة أخرى.
- **الترقيم**: `S-السنة-NNNN` بلا تكرار وبلا فجوات، لا يُفرض يدوياً ولا يتغير؛ قيود: المدفوع ≤ الإجمالي، طلب بلا مشترٍ مرفوض.
- التراجع يحذف كل كائنات المرحلة 6 ويعيد `orders`/`order_items` إلى شكلهما السابق ويُبقي طلبات العملاء، وبصمة الجداول المشتركة كما كانت.
- ملاحظة على الاختبار: بعد تراجع الكتالوج (قبل CRM) يُعاد تطبيق الترحيلين 5 و6 في بداية قسم المرحلة 6 لأن أوامر البيع تعتمد عليه.
  وثُبّت ترتيب فحص سجل النشاط (كان يعتمد على تساوي `created_at` فيتبدّل أحياناً).

### تجربة محلية لترحيلَي R4 (2026-11-28 — PGlite، بلا اتصال بالقاعدة المشتركة)
`supabase/checks/local-rls/` — 29 فحصاً ناجحاً · 0 فاشل:
- الترحيلان 3 و4 يُطبَّقان ويُعاد تطبيقهما بلا أخطاء، وبصمة `public`/`auth` قبلهما وبعدهما **متطابقة**.
- `company_settings`: الزائر يقرأ ولا يكتب · العميل (عضو عادي) لا يكتب · المدير ينشئ ويعدّل صف مؤسسته · مدير مؤسسة أخرى يقرأ (بيانات عامة) ولا يعدّل ولا يحذف · لا يمكن إنشاء صف باسم مؤسسة أخرى · صف واحد لكل مؤسسة · قيود اللون وjsonb تعمل · Trigger `updated_at` يعمل.
- التخزين: المدير يرفع في `<org_id>/` لمؤسسته فقط، العميل لا يرفع، وسياساتنا لا تفتح أي bucket آخر، والشعار مقروء للزوار.
- التراجع يحذف الجدول والـ bucket والسياسات ويترك جداول المشروع السابقة والمشتركة سليمة.

## 2. الوضع الحالي (من ملفات الترحيل في المستودع)

### الترحيلات الفعّالة
| الملف | المحتوى |
|---|---|
| `20260711000001_solar_energy_syria_schema.sql` | إنشاء الـ schema، نقل الجداول من public إن وجدت، الجداول، الفهارس، Views، الدوال |
| `20260711000002_solar_energy_syria_rls.sql` | تفعيل RLS، السياسات، الصلاحيات (GRANT) |

### الجداول
```
solar_energy_syria.products
  id uuid PK · organization_id → public.organizations · name · description
  price numeric(12,2) ≥0 · category ∈ {panel,battery,inverter,accessory}
  image_url · power_watts · capacity_kwh · voltage · stock_quantity ≥0
  is_featured · created_at

solar_energy_syria.orders
  id · organization_id · user_id → public.profiles · status ∈ {pending,confirmed,shipped,delivered,cancelled}
  total_amount · shipping_address · phone · notes · created_at · updated_at

solar_energy_syria.order_items
  id · organization_id · order_id → orders (CASCADE) · product_id → products (RESTRICT)
  quantity >0 · unit_price ≥0

solar_energy_syria.saved_calculations
  id · organization_id · user_id → public.profiles · name · input_data jsonb · result_data jsonb · created_at
```

### Views
- `solar_energy_syria.profiles` ← `public.profiles(id, email, full_name, phone, created_at)`
- `solar_energy_syria.memberships` ← `public.organization_members(organization_id, user_id, role)`

### الدوال والـ Triggers
- `solar_energy_syria.handle_updated_at()` + trigger `orders_updated_at`
- `solar_energy_syria.is_org_admin(org_id uuid)` — `SECURITY DEFINER`، `search_path = public`، يتحقق من `role IN ('owner','admin')`

### السياسات الحالية
| الجدول | السياسة | ملاحظة |
|---|---|---|
| products | قراءة للجميع `USING (TRUE)` | انظر S6 في التدقيق |
| products | كتابة لأدمن المؤسسة | ✅ |
| orders | العميل يقرأ/ينشئ طلباته؛ الأدمن كل شيء لمؤسسته | ❌ لا تحقق من الأسعار ولا من organization_id عند الإنشاء |
| order_items | العميل يقرأ/ينشئ بنود طلباته؛ الأدمن كل شيء | ❌ unit_price من العميل |
| saved_calculations | المالك فقط | ✅ |

### Storage
- `product-images` — يستخدمه الكود، **غير معرّف في أي ترحيل**. حالته وسياساته مجهولة حتى الفحص الحيّ.

### الأثر على التطبيقات الأخرى (الوضع الحالي)
الترحيلان الفعّالان لا يعدّلان شيئاً في public، **باستثناء**: الكتلة الأولى في الترحيل 1 التي تنقل `public.products/orders/order_items/saved_calculations` إلى schema المشروع **إن وُجدت**. إذا كان تطبيق آخر يملك جدولاً باسم `public.products` فهذا الترحيل كان سينقله! يجب التأكد عبر الفحص الحيّ أن هذا لم يحدث، ولن تُعاد كتابة هذا النمط في أي ترحيل جديد.

### ملفات قديمة معزولة
`supabase/legacy/` تحتوي `schema.sql`, `fix_missing_profiles.sql`, `fix_rls_recursion.sql` — **تعدّل كائنات مشتركة في public ويُمنع تشغيلها**.

---

## 3. التصميم المقترح (للمراحل 3–11)

كل الجداول أدناه في `solar_energy_syria`، وكلها `organization_id NOT NULL` + RLS + `created_at/updated_at` + `deleted_at` (حذف ناعم) حيث يلزم.
الجداول الموجودة **تُوسَّع ولا تُكرَّر**.

| المجموعة | الجداول | ملاحظة |
|---|---|---|
| الصلاحيات | `roles`, `role_permissions`, `member_roles` | أدوار Shams Pro مستقلة عن `organization_members.role` المشترك. `owner/admin` في المؤسسة يبقيان "مدير الشركة" تلقائياً. دالة `has_permission(org, perm)` بـ SECURITY DEFINER. |
| الإعدادات | `company_settings` (صف لكل مؤسسة), `currencies`, `exchange_rates` (تاريخية + من حدّثها) | |
| الكتالوج | `product_categories`, `product_brands`, `suppliers` + توسيع `products` (sku, barcode, brand_id, category_id, model, specs jsonb, purchase_price, currency, min_stock, supplier_id, status, warranty, datasheet_path) | ترحيل `category` النصي إلى `category_id` مع الإبقاء على العمود القديم حتى انتهاء التحويل |
| المخزون | `inventory_movements` (سجل غير قابل للتعديل), `purchases`, `purchase_items` | `stock_quantity` يُحدَّث فقط عبر دالة تسجّل الحركة داخل Transaction وترفض المخزون السالب |
| CRM | `customers`, `customer_contacts`, `leads`, `lead_activities` | المحافظات قائمة قابلة للتهيئة |
| العروض | `quotations`, `quotation_items` | ترقيم تسلسلي لكل مؤسسة، تثبيت سعر الصرف وقت الإصدار |
| المبيعات | توسيع `orders` → أوامر بيع (customer_id, currency, payment_status…) + `payments` | التسعير يُحسب في الخادم (دالة RPC) — يغلق S1 |
| المشاريع | `projects_install` (اسم مختلف لتجنّب الالتباس مع `public.projects`), `project_stages`, `project_tasks`, `project_expenses`, `employees` | |
| الصيانة | `maintenance_tickets`, `ticket_events`, `ticket_counters`, `warranties` (الفنيون = `team_members`) | نُفِّذ في الترحيل 11 (`MAINTENANCE.md`): الحالة والإنشاء والإبطال عبر دوال، السجل إلحاقي، لقطة تغطية الضمان لحظة الفتح |
| المالية | `expenses`, `supplier_payments` + Views للتقارير | ليس نظاماً محاسبياً قانونياً |
| النظام | `notifications`, `audit_logs` (يُكتب عبر Triggers فقط) | |

العمليات المالية والمخزنية تُنفَّذ عبر دوال PostgreSQL (RPC) تعمل داخل Transaction واحدة، وليس عبر عدة طلبات من المتصفح.

---

## 4. جرد كائنات Shams Pro (يُحدَّث مع كل ترحيل)

| النوع | الاسم | أُنشئ في |
|---|---|---|
| Schema | `solar_energy_syria` | 000001 |
| Table | `products`, `orders`, `order_items`, `saved_calculations` | 000001 |
| View | `profiles`, `memberships` | 000001 |
| Function | `handle_updated_at()`, `is_org_admin(uuid)` | 000001 |
| Trigger | `orders_updated_at` على `orders` | 000001 |
| Policies | 11 سياسة على جداول المشروع (انظر §2) | 000002 |
| Grants | USAGE/SELECT/ALL/EXECUTE على schema المشروع لـ anon/authenticated/service_role | 000002 |
| Storage bucket | `product-images` (⚠️ غير موثّق — للتحقق) | يدوي |
| Table | `company_settings` (+ Trigger `company_settings_updated_at` + سياستا RLS) | 000003 ✅ مطبّق 2026-11-28 |
| Function | `can_manage_branding(text)` | 000004 ✅ مطبّق 2026-11-28 |
| Storage bucket | `shams-pro-branding` + 4 سياسات `shams_pro_branding_*` على `storage.objects` (مقيّدة بـ bucket المشروع) | 000004 ✅ مطبّق 2026-11-28 |
| Table | `product_categories`, `product_brands`, `suppliers`, `product_costs`, `inventory_movements` | 000005 ✅ مطبّق 2026-11-29 |
| Columns | أعمدة جديدة على `products`: sku, barcode, category_id, brand_id, model, specs, min_stock, status, warranty_months, datasheet_url, updated_at | 000005 ✅ مطبّق 2026-11-29 |
| View | `low_stock_products` (security_invoker) | 000005 ✅ مطبّق 2026-11-29 |
| Function | `adjust_stock(...)`, `set_stock(...)` (SECURITY DEFINER)، `sync_product_legacy_category()`, `block_direct_stock_change()` | 000005 ✅ مطبّق 2026-11-29 |
| Trigger | `products_updated_at`, `products_sync_legacy_category`, `products_block_direct_stock_change` | 000005 ✅ مطبّق 2026-11-29 |
| Policies | 7 سياسات: قراءة عامة + كتابة للمدير على الفئات والعلامات، ومدير فقط على الموردين والتكاليف، وقراءة المدير لسجل الحركات (بلا أي سياسة كتابة) | 000005 ✅ مطبّق 2026-11-29 |
| Grants | `inventory_movements`: سحب كل الصلاحيات عن `authenticated`/`anon` وإبقاء `SELECT` فقط (الكتابة عبر `adjust_stock`/`set_stock` حصراً) | 000006 ✅ مطبّق 2026-11-29 |
| Table | `customers`, `customer_contacts`, `leads`, `lead_activities`, `follow_ups` | 000007 ✅ مطبّق 2026-11-29 |
| Function | `convert_lead_to_customer(uuid)` (SECURITY DEFINER)، `log_lead_stage_change()` (SECURITY DEFINER، Trigger)، `leads_before_write()`, `follow_ups_before_write()` | 000007 ✅ مطبّق 2026-11-29 |
| Trigger | `customers_updated_at`, `leads_before_write`, `leads_updated_at`, `leads_log_stage_change`, `follow_ups_before_write`, `follow_ups_updated_at` | 000007 ✅ مطبّق 2026-11-29 |
| Policies | 6 سياسات، كلها لمدير المؤسسة فقط (لا قراءة عامة إطلاقاً)؛ `lead_activities`: قراءة + إدراج للملاحظات اليدوية فقط (بلا UPDATE/DELETE) | 000007 ✅ مطبّق 2026-11-29 |
| Grants | سحب الصلاحيات الافتراضية عن `anon`/`authenticated` ثم منح صريح: `ALL` على 4 جداول، و`SELECT, INSERT` فقط على `lead_activities`؛ دوال الـ Trigger بلا `EXECUTE` لأحد | 000007 ✅ مطبّق 2026-11-29 |
| Table | `quote_settings`, `quote_counters`, `quotes`, `quote_items` | 000008 ✅ مطبّق 2026-11-29 |
| Function | `save_quote(uuid, uuid, jsonb)`, `set_quote_status(uuid, text)` (SECURITY DEFINER)، `quotes_assign_number()` (SECURITY DEFINER، Trigger)، `quotes_freeze_number()` | 000008 ✅ مطبّق 2026-11-29 |
| Trigger | `quote_settings_updated_at`, `quotes_updated_at`, `quotes_assign_number`, `quotes_freeze_number` | 000008 ✅ مطبّق 2026-11-29 |
| Policies | 4 سياسات، كلها لمدير المؤسسة فقط: `quote_settings` كاملة، و`quotes` قراءة + حذف المسودات فقط، و`quote_items` قراءة فقط؛ `quote_counters` بلا أي سياسة (لا وصول من API) | 000008 ✅ مطبّق 2026-11-29 |
| Grants | سحب الصلاحيات الافتراضية ثم منح صريح: `ALL` على `quote_settings`، و`SELECT, DELETE` على `quotes`، و`SELECT` على `quote_items`؛ لا شيء على `quote_counters`؛ `EXECUTE` على الدالتين للمصادَقين فقط | 000008 ✅ مطبّق 2026-11-29 |

| Columns | أعمدة جديدة على `orders`: order_number, channel, customer_id, customer_name, lead_id, source_quote_id, currency, exchange_rate, subtotal, discount_*, tax_*, total_syp, paid_amount, payment_status, stock_deducted, *_at, cancel_reason, created_by (و`user_id` أصبح اختيارياً)؛ وعلى `order_items`: position, name, description, unit, line_total (و`product_id` اختياري، `quantity` عشري) | 000009 ✅ مطبّق 2026-11-29 |
| Table | `order_counters`, `order_item_costs`, `payments`, `expenses` | 000009 ✅ مطبّق 2026-11-29 |
| View | `order_financials` (security_invoker + شرط مدير المؤسسة) | 000009 ✅ مطبّق 2026-11-29 |
| Function | `place_order(...)`, `create_sale(uuid, jsonb)`, `create_sale_from_quote(uuid)`, `set_order_status(uuid, text, text)`, `record_payment(...)`, `void_payment(uuid, text)` (كلها SECURITY DEFINER)، و`apply_order_stock(uuid, integer)`, `payment_status_of(...)`, `orders_assign_number()`, `orders_freeze_number()`, `payments_immutable()`, `expenses_before_write()` | 000009 ✅ مطبّق 2026-11-29 |
| Trigger | `orders_assign_number`, `orders_freeze_number`, `payments_immutable`, `expenses_before_write`, `expenses_updated_at` | 000009 ✅ مطبّق 2026-11-29 |
| Policies | `orders`/`order_items`: قراءة العميل لطلباته (القائمة) + قراءة المدير (استُبدلت `*_admin_all` وحُذفت `*_insert_own`)؛ `order_item_costs` و`payments`: قراءة المدير فقط؛ `expenses`: المدير كاملة؛ `order_counters`: بلا سياسة | 000009 ✅ مطبّق 2026-11-29 |
| Grants | **سحب `INSERT/UPDATE/DELETE/TRUNCATE` عن `orders`/`order_items`** من `authenticated`/`anon` (القراءة فقط) ⇒ الكتابة عبر الدوال حصراً؛ `payments`/`order_item_costs`: `SELECT` فقط؛ `expenses`: `ALL` (محكومة بالسياسة)؛ `EXECUTE` على الدوال العامة للمصادَقين فقط (بلا `anon`)، ودوال الـ Trigger والمساعدة بلا `EXECUTE` لأحد | 000009 ✅ مطبّق 2026-11-29 |
| Table | `team_members`, `project_counters`, `projects`, `project_stages`, `project_members`, `project_tasks` | 000010 ✅ مطبّق 2026-11-29 |
| Columns | عمود `project_id` على `expenses` (مفتاح مركّب إلى `projects`) + فئات جديدة في قيد `expenses_category_valid`: materials, labor, subcontract | 000010 ✅ مطبّق 2026-11-29 |
| Function | `create_project(uuid, jsonb)`, `set_project_status(uuid, text, text)`, `move_project_stage(uuid, integer)` (SECURITY DEFINER)، و`projects_assign_number()` (SECURITY DEFINER، Trigger)، `project_children_guard()` (SECURITY DEFINER، Trigger)، `projects_before_update()`, `project_stages_before_write()`, `project_tasks_before_write()`, `project_members_after_delete()` | 000010 ✅ مطبّق 2026-11-29 |
| Trigger | `team_members_updated_at`, `projects_assign_number`, `projects_before_update`, `projects_updated_at`, `project_stages_before_write`, `project_stages_updated_at`, `project_tasks_before_write`, `project_tasks_updated_at`, `project_members_after_delete`, و`project_{stages,tasks,members}_closed_guard` | 000010 ✅ مطبّق 2026-11-29 |
| Policies | كلها لمدير المؤسسة فقط: `team_members`/`project_stages`/`project_members`/`project_tasks` كاملة؛ `projects`: قراءة + تعديل + حذف (للتخطيط/الملغى فقط) وبلا سياسة INSERT؛ `project_counters` بلا سياسة | 000010 ✅ مطبّق 2026-11-29 |
| Grants | `projects`: `SELECT, DELETE` + `UPDATE` بأعمدة محددة (بلا status/project_number/order_id/organization_id)؛ الباقي `ALL` للمصادَقين (محكومة بالسياسات)؛ `project_counters` للـ service_role فقط؛ `EXECUTE` على الدوال الثلاث للمصادَقين فقط، ودوال الـ Trigger بلا `EXECUTE` لأحد | 000010 ✅ مطبّق 2026-11-29 |
| Table | `warranties`, `ticket_counters`, `maintenance_tickets`, `ticket_events` | 000011 ✅ مطبّق 2026-11-29 |
| Function | `create_ticket(uuid, jsonb)`, `set_ticket_status(uuid, text, text)`, `void_warranty(uuid, text)` (SECURITY DEFINER)، و`tickets_assign_number()` (SECURITY DEFINER، Trigger)، `tickets_log_assignment()` (SECURITY DEFINER، Trigger)، `tickets_before_write()`, `warranties_before_write()` | 000011 ✅ مطبّق 2026-11-29 |
| Trigger | `warranties_before_write`, `warranties_updated_at`, `tickets_assign_number`, `tickets_before_write`, `tickets_updated_at`, `tickets_log_assignment` | 000011 ✅ مطبّق 2026-11-29 |
| Policies | كلها لمدير المؤسسة فقط: `warranties` كاملة؛ `maintenance_tickets`: قراءة + تعديل + حذف (للمفتوحة/الملغاة فقط) وبلا سياسة INSERT؛ `ticket_events`: قراءة + إدراج `kind='note'` فقط؛ `ticket_counters` بلا سياسة | 000011 ✅ مطبّق 2026-11-29 |
| Grants | `warranties`: `SELECT, DELETE` + `INSERT`/`UPDATE` بأعمدة محددة (بلا status/end_date/void_*)؛ `maintenance_tickets`: `SELECT, DELETE` + `UPDATE` بأعمدة محددة (بلا status/ticket_number/ارتباطات/warranty_covered)؛ `ticket_events`: `SELECT` + `INSERT(organization_id, ticket_id, kind, body)` فقط؛ `EXECUTE` على الدوال الثلاث للمصادَقين، ودوال الـ Trigger بلا `EXECUTE` لأحد | 000011 ✅ مطبّق 2026-11-29 |

### الاعتماد على كائنات مشتركة (قراءة فقط)
`public.organizations(id)`, `public.profiles(id, email, full_name, phone, created_at)`, `public.organization_members(organization_id, user_id, role)`, `auth.uid()`.
عند النقل لمشروع مستقل يجب توفير هذه الجداول بنفس الشكل (سيُكتب ترحيل "bootstrap" منفصل للتثبيت النظيف).

---

## 5. الإعداد اليدوي المطلوب في Supabase Dashboard
- Settings → API → Exposed schemas: إضافة `solar_energy_syria`.

---

## 6. استعلامات فحص القاعدة الحيّة (قراءة فقط — آمنة)

شغّلها في SQL Editor وأرسل لي النتائج قبل المرحلة 3. لا تعدّل شيئاً.

```sql
-- 1) كل الـ schemas وعدد جداولها
select table_schema, count(*) from information_schema.tables
where table_schema not in ('pg_catalog','information_schema') group by 1 order by 1;

-- 2) كائنات schema المشروع
select table_name, table_type from information_schema.tables
where table_schema = 'solar_energy_syria' order by 1;

-- 3) هل ما زالت هناك جداول بأسماء مشابهة في public؟ (للتأكد أن الترحيل 1 لم ينقل جداول تطبيقات أخرى)
select table_name from information_schema.tables
where table_schema = 'public' and table_name in ('products','orders','order_items','saved_calculations');

-- 4) شكل الجداول المشتركة التي نعتمد عليها
select table_name, column_name, data_type, is_nullable from information_schema.columns
where table_schema = 'public' and table_name in ('profiles','organizations','organization_members')
order by table_name, ordinal_position;

-- 5) قيم الأدوار المستخدمة في العضويات
select role, count(*) from public.organization_members group by 1;

-- 6) سياسات RLS على schema المشروع
select tablename, policyname, cmd, roles, qual, with_check from pg_policies
where schemaname = 'solar_energy_syria' order by 1, 2;

-- 7) دوال schema المشروع
select p.proname, p.prosecdef as security_definer from pg_proc p
join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'solar_energy_syria';

-- 8) Buckets وسياسات التخزين
select id, name, public, file_size_limit, allowed_mime_types from storage.buckets order by 1;
select policyname, cmd, qual, with_check from pg_policies where schemaname = 'storage' and tablename = 'objects';

-- 9) سجل الترحيلات المطبّقة (إن كان CLI مستخدماً)
select version, name from supabase_migrations.schema_migrations order by version;
```

---

## 7. خطة النقل إلى مشروع المشتري (لن تُنفَّذ الآن)

ما سيُجهَّز خلال المراحل القادمة:
1. ✅ (أُنجز في المرحلة 12: `supabase/bootstrap/01_standalone_shared_tables.sql` و`02_first_company.sql`، مختبر بـ `install.mjs`) ترحيل `bootstrap` يُنشئ الجداول المشتركة الدنيا (`organizations`, `profiles`, `organization_members` + trigger إنشاء profile) — **يُشغَّل فقط على مشروع جديد مستقل، ولا يُشغَّل على القاعدة المشتركة أبداً**.
2. كل ترحيلات `solar_energy_syria` بالترتيب.
3. سكربت إنشاء Buckets وسياساتها.
4. بيانات تجريبية في `supabase/seed/` منفصلة تماماً عن الترحيلات.
5. دليل التثبيت، المتغيرات، النسخ الاحتياطي والاستعادة.
6. اختبار تثبيت نظيف: ✅ محاكاة محلية (PGlite) في المرحلة 12؛ ⬜ على `supabase start` أو مشروع فعلي لم يُجرَ بعد.

## 8. سجل التطبيق على القاعدة المشتركة

### 2026-11-28: تطبيق الترحيلين 1 و2 (بموافقة صاحب المشروع)
- **الطريقة:** `supabase db query --linked -f <ملف>` لكل ترحيل. **لم يُستخدم `db push`**، لأن جدول `supabase_migrations` المشترك يخص تطبيقاً آخر.
- **ما أُنشئ (داخل `solar_energy_syria` فقط):**
  - 4 جداول بـ RLS مفعّل: products (4 سياسات)، orders (3)، order_items (3)، saved_calculations (1).
  - Viewان: `profiles` و`memberships`، كلاهما بـ `security_invoker`.
  - دالتان: `handle_updated_at` و`is_org_admin`.
  - Trigger واحد على `orders`.
- **إثبات العزل:** أُخذت بصمة MD5 قبل التطبيق وبعده لكل ما هو خارج الـ schema: السياسات، الدوال، الأعمدة، الـ Triggers، وصلاحيات الـ schemas. **البصمات متطابقة**، أي لم يتغير شيء يخص التطبيقات الأخرى. الاستعلام في `supabase/checks/isolation_fingerprint.sql`، ويُعاد بنفس المنطق قبل كل ترحيل قادم.
- **فحص RLS حيّ** داخل معاملة أُلغيت بعدها، دون أي بيانات متبقية:
  - الزائر يقرأ المنتجات، والكتابة عليها مرفوضة (42501). قراءة الطلبات تُرجع 0 صفوف.
  - المستخدم غير العضو: الكتابة مرفوضة، ويرى 0 طلبات، و`is_org_admin = false`.
  - المالك: لم يُختبر، لأن صف المالك الوحيد للمؤسسة بلا مستخدم (`user_id = NULL`). انظر B5 في FEATURE_STATUS.
- **ملاحظة مهمة عن البنية المشتركة:** `public.handle_new_user` تنشئ لكل مستخدم جديد مؤسسة شخصية ويصبح مالكها. لذلك عميل المتجر الذي يسجّل حساباً يصبح "مالكاً" لمؤسسته الشخصية فقط، وليس لمؤسسة Shams Pro. هذا لا يمنحه أي صلاحية هنا، لأن `is_org_admin` تفحص `VITE_ORGANIZATION_ID` تحديداً.
- **التراجع:** `supabase/rollback/20260711_solar_energy_syria_down.sql`.
- **Exposed schemas:** أضافها صاحب المشروع من اللوحة. تحققت عبر الـ API أن المكشوفة الآن هي `public, graphql_public, expense, solar_energy_syria`، أي لم يُحذف شيء.

### 2026-11-28: ربط حساب المدير (بموافقة صاحب المشروع)
- **الحساب:** أُنشئ من Authentication ← Users. أنشأ له `handle_new_user` الملف الشخصي ومؤسسة شخصية تلقائياً.
- **الأمر:** `UPDATE public.organization_members SET user_id = <الحساب> WHERE organization_id = <المؤسسة> AND role = 'owner' AND user_id IS NULL`.
- **أثره:** صف واحد. لا توجد Triggers على الجدول.
- **التحقق:** داخل معاملة أُلغيت بعدها: `is_org_admin = true`، والإضافة والتعديل والحذف على المنتجات نجحت، ولم تبقَ بيانات تجريبية.
- **التراجع:** `UPDATE public.organization_members SET user_id = NULL WHERE organization_id = <المؤسسة> AND role = 'owner'`.

### 2026-11-28: تطبيق ترحيلَي R4 (3 و4) على القاعدة المشتركة (بموافقة صاحب المشروع)
- **الطريقة:** `supabase db query --linked -f <ملف>` لكل ترحيل. **لم يُستخدم `db push`** ولم يُمسّ `supabase_migrations`.
- **ما أُنشئ:**
  - داخل `solar_energy_syria`: جدول `company_settings` (RLS مفعّل، سياستان: قراءة عامة + كتابة لمدير المؤسسة)، Trigger `company_settings_updated_at`، ودالة `can_manage_branding(text)`.
  - خارجها وبشكل مقصود وضيّق: bucket `shams-pro-branding` (عام، ١ ميغابايت، صور فقط) و4 سياسات `shams_pro_branding_*` على `storage.objects` مقيّدة بـ `bucket_id` الخاص بنا.
- **إثبات العزل:** بصمة `supabase/checks/isolation_fingerprint.sql` قبل وبعد:
  - بعد الترحيل 3: **كل البصمات متطابقة** (columns / funcs / policies / schemas / triggers).
  - بعد الترحيل 4: تغيّرت `policies_md5` فقط، والفرق المُقارَن سطراً بسطر هو **إضافة سياساتنا الأربع لا غير** (سياسات `case-media` و`cms` و`x-rays` كما هي)، وbuckets التطبيقات الأخرى بلا تغيير.
- **فحص RLS حيّ** داخل معاملة أُلغيت بعدها (لم يبقَ أي صف — `count = 0` بعدها):
  - الزائر: يقرأ الإعدادات، والكتابة مرفوضة (42501).
  - مدير المؤسسة: `is_org_admin = true`، الإنشاء والتعديل ناجحان، والكتابة باسم مؤسسة أخرى مرفوضة (42501)، وقيد صيغة اللون يرفض نصاً (23514).
  - `can_manage_branding`: `true` لمسار مؤسسته فقط، و`false` لمسار مؤسسة أخرى أو مسار بلا مجلد.
  - مستخدم غير عضو: `is_org_admin = false`، تعديله لا يصيب أي صف (`rows=0`)، ورفع ملف في bucket الهوية مرفوض (42501)، لكنه يقرأ الهوية (بيانات عامة بقصد).
- **ذاكرة PostgREST:** الجدول ظهر في الـ API مباشرة (`GET /rest/v1/company_settings` ⇒ 200) بلا أي إعداد يدوي إضافي، لأن `solar_energy_syria` مكشوفة أصلاً.
- **التراجع:** `supabase/rollback/20260711_company_settings_down.sql` و`20260711_branding_storage_down.sql` (احذف ملفات الـ bucket قبل الثاني).

### 2026-11-29: تطبيق الترحيل 9 (المبيعات والمدفوعات والمصاريف) بموافقة صاحب المشروع
- **الطريقة:** `supabase db query --linked -f <ملف>`؛ لم يُستخدم `db push` ولم يُمسّ `supabase_migrations`.
- **إثبات العزل:** بصمة `isolation_fingerprint.sql` قبل التطبيق وبعده **متطابقة** (columns / funcs / policies / schemas / triggers).
- **الأثر:** 4 جداول و6 دوال عامة، وتوسيع `orders`/`order_items`، وView `order_financials`؛ صفر صفوف تأثرت (لا طلبات سابقة).
- **تحقّق حيّ بعد التطبيق (قراءة فقط):** `authenticated` و`anon` بلا `INSERT/UPDATE` على `orders`/`order_items`؛ بلا `UPDATE/DELETE` على `payments`؛
  `order_counters` غير مقروء؛ `anon` بلا `SELECT` على `payments` و`expenses`؛ `place_order` للمصادَقين فقط؛ `apply_order_stock` بلا `EXECUTE` لأحد.
- **التراجع:** `supabase/rollback/20260711_sales_payments_expenses_down.sql` (يعيد ثغرة S1).

### 2026-11-29: تطبيق الترحيل 10 (مشاريع التركيب) بموافقة صاحب المشروع
- **الطريقة:** `supabase db query --linked -f <ملف>`؛ لم يُستخدم `db push` ولم يُمسّ `supabase_migrations`.
- **إثبات العزل:** بصمة `isolation_fingerprint.sql` قبل التطبيق وبعده **متطابقة** (columns / funcs / policies / schemas / triggers).
- **الأثر:** 6 جداول و3 دوال عامة، وعمود `project_id` وفئات جديدة على `expenses`؛ صفر صفوف تأثرت (لا مصاريف سابقة).
- **تحقّق حيّ بعد التطبيق (قراءة فقط):** RLS مفعّل على الجداول الستة؛ `authenticated` على `projects` بـ `SELECT, DELETE` فقط (بلا INSERT) وبلا UPDATE على عمود `status`؛ `anon` بلا `SELECT`؛
  `project_counters` غير مقروء؛ `create_project` للمصادَقين فقط (بلا `anon`).
- **التراجع:** `supabase/rollback/20260711_projects_down.sql`.

### 2026-11-29: فحص القاعدة الحيّة قبل الترحيل 11 (الصيانة) — قراءة فقط
- **النتيجة:** لا تعارض أسماء (لا `maintenance_tickets`/`ticket_events`/`ticket_counters`/`warranties` ولا دوال `create_ticket`/`set_ticket_status`/`void_warranty`)؛
  33 كائناً في schema المشروع (29 جدولاً بعد المرحلة 7)؛ صفر صفوف في الفريق والمشاريع والعملاء والطلبات.
- **جُرّب محلياً (PGlite):** 551 فحصاً ناجحاً، منها 94 جديداً للترحيل 11 (تطبيق وإعادة تطبيق، بصمة `public`/`auth`/`storage` متطابقة، العزل والخصوصية،
  الانتقالات وشروطها، التجميد، لقطة التغطية، السجل الإلحاقي، التراجع). 
- **عند التطبيق:** بصمة `isolation_fingerprint.sql` قبل/بعد، ثم `supabase db query --linked -f supabase/migrations/20260711000011_maintenance.sql` (لا `db push`).
- **التراجع:** `supabase/rollback/20260711_maintenance_down.sql`.

### 2026-11-29: تطبيق الترحيل 11 (الصيانة) بموافقة صاحب المشروع
- **الطريقة:** `supabase db query --linked -f <ملف>`؛ لم يُستخدم `db push`.
- **إثبات العزل:** بصمة `isolation_fingerprint.sql` قبل وبعد **متطابقة** (columns / funcs / policies / schemas / triggers).
- **تحقّق صلاحيات حيّ:** RLS مفعّل على الجداول الأربعة؛ `authenticated` بلا INSERT على التذاكر وبلا UPDATE على عمود `status`، بلا INSERT على `end_date`، بلا UPDATE/DELETE على السجل، بلا SELECT على العدّاد؛ `anon` بلا SELECT ولا EXECUTE؛ دوال الإنشاء/الحالة/الإبطال `EXECUTE` للمصادَقين.
- **فحص سلوك حيّ بدخول المدير (معاملة أُلغيت، 0 صفوف متبقية):** نهاية الضمان بعد 12 شهراً، التغطية مثبَّتة، بدء المعالجة بلا فني مرفوض، حل وإغلاق، سجل من 5 أحداث، تعديل المغلقة مرفوض (`TICKET_CLOSED`)، تغيير الحالة مباشرة مرفوض.

### 2026-11-29: المرحلة 9 (التحليلات) — بلا ترحيل
- لا كائنات جديدة ولا تغيير على القاعدة. الكود يقرأ فقط من جداول المراحل 3–8 (`orders`, `order_items`, `payments`, `expenses`, `leads`, `quotes`, `projects`, `maintenance_tickets`, `warranties`).
- **فحص حيّ (قراءة فقط):** استعلام على `information_schema.columns` تأكد أن كل الأعمدة التي تختارها التقارير موجودة في `solar_energy_syria` (صفر أعمدة ناقصة).
- الصلاحيات كما هي: الجداول الحساسة (دفعات، مصاريف، عملاء محتملون، عروض، مشاريع، تذاكر، ضمانات) بسياسات مدير المؤسسة فقط، فلا تُقرأ التقارير بدونه.

### 2026-11-29: المرحلة 10 (الأدوار وسجل التدقيق وأسعار الصرف) — الترحيل 12 جاهز، غير مطبَّق
- **كائنات جديدة (داخل schema المشروع فقط):** جداول `staff_roles`, `audit_log`, `exchange_rates`, `rbac_original`؛ دوال `role_permissions, all_permissions, has_permission, can_read, is_staff, my_access, find_user_by_email, list_staff, set_staff_role, get_quote_costs, audit_row`؛ Triggers `audit_row_trg` على 12 جدولاً.
- **تعديل على كائنات موجودة:** إعادة كتابة آلية لكل سياسة RLS ودالة كتابة تشترط `is_org_admin` (27 جدولاً و16 دالة) إلى الصلاحيات، وView `order_financials`، وصلاحيات أعمدة `quotes`/`quote_items` (حجب أعمدة التكلفة)، وتعديل نصي واحد في `save_quote`. الأصل محفوظ في `rbac_original`.
- **جُرّب محلياً (PGlite):** 699 فحصاً ناجحاً، منها 148 جديداً (تطبيق وإعادة تطبيق، بصمة `public/auth/storage` ثابتة، لا بقايا `is_org_admin`، مصفوفة كل دور، العزل بين المؤسسات، خصوصية التكلفة، السجل الإلحاقي، أسعار الصرف، تراجع حرفي، دورة تطبيق/تراجع ثانية).
- **قبل التطبيق على القاعدة الحيّة:** فحص قراءة فقط لتعارض الأسماء وأسماء السياسات الحالية (القائمة تُعاد كتابتها بالاسم من `pg_policies` فتتبع الواقع)، بصمة `isolation_fingerprint.sql` قبل/بعد، `supabase db query --linked -f`، ثم فحص حيّ بدخول المدير (لا انحدار) وحساب موظف تجريبي.
- **التراجع:** `supabase/rollback/20260711_roles_audit_fx_down.sql` (يعيد السياسات والدوال حرفياً). ⚠️ يفقد الأدوار وسجل التدقيق وأسعار الصرف.

### 2026-11-30: تطبيق الترحيل 12 (الأدوار وسجل التدقيق وأسعار الصرف) بموافقة صاحب المشروع
- **فحص حيّ قبل التطبيق (قراءة فقط):** لا تعارض أسماء؛ الدوال الـ16 والـ View هدف الإعادة الكتابة؛ نقطة تعديل `save_quote` موجودة؛ صفر صفوف في العروض والطلبات.
- **الطريقة:** `supabase db query --linked -f`؛ بلا `db push`. بصمة `isolation_fingerprint.sql` قبل وبعد **متطابقة**.
- **تحقّق حيّ بعد التطبيق:** صفر سياسات أو دوال قسم تشترط `is_org_admin` خارج المقصود؛ 12 Trigger تدقيق؛ 54 تعريفاً أصلياً محفوظاً؛ `audit_log` و`staff_roles` بـ `SELECT` فقط لـ authenticated؛ `rbac_original` بلا أي صلاحية API؛ أعمدة التكلفة في العروض غير مقروءة؛ `save_quote` معدَّل.
- **تشديد بعد التطبيق:** سُحب تنفيذ الدوال الإدارية الخمس (`find_user_by_email, list_staff, set_staff_role, get_quote_costs, my_access`) من PUBLIC وanon (كان الافتراضي يتيحه وإن رفضته الدالة داخلياً)؛ طُبّق حياً وثُبّت في ملف الترحيل، والبصمة ما زالت متطابقة.


### 2026-12-01: تطبيق الترحيل 14 (إشعارات لوحة التحكم) بموافقة صاحب المشروع
- **كائنات جديدة (داخل schema المشروع فقط):** جدولا `notifications` و`notification_reads`؛ دوال `orders_notify_after_insert` (Trigger)، `notifications_unread_count`، `mark_notifications_read`، `mark_all_notifications_read`؛ Trigger `orders_notify_new` على `orders` (AFTER INSERT، فقط `channel = 'online'`).
- **الصلاحيات:** القراءة لمن يقرأ القسم `area` (الطلبات → `sales`): المالك/المدير، مدير التشغيل، المبيعات، المحاسب، المشاهد. الفني والعميل لا يرون شيئاً. لا كتابة مباشرة لأي دور؛ حالة القراءة لكل مستخدم على حدة وتُكتب عبر الدالتين فقط.
- **تنظيف:** الإشعارات الأقدم من 180 يوماً تُحذف عند وصول إشعار جديد للمؤسسة.
- **لا Realtime:** الواجهة تحدّث كل 30 ثانية وعند العودة للتبويب، فلا حاجة لتعديل `supabase_realtime` (كائن مشترك على مستوى المشروع).
- **جُرّب محلياً (PGlite):** `notifications.mjs` 34 فحصاً + `security.mjs` 31 + `run.mjs` 699 + `install.mjs` 14، والتدقيق الأمني صفر مخالفات.
- **التطبيق:** بصمة `isolation_fingerprint.sql` قبل/بعد، `supabase db query --linked -f supabase/migrations/20260711000014_notifications.sql`، بلا `db push`.
- **التراجع:** `supabase/rollback/20260711_notifications_down.sql`.
- **طُبّق 2026-12-01:** فحص حيّ قبل التطبيق (قراءة فقط) بلا تعارض أسماء؛ بصمة `isolation_fingerprint.sql` قبل وبعد **متطابقة**؛ `security_audit.sql` الحيّ فارغ. تحقّق سلوكي داخل معاملة تراجعت (ROLLBACK): طلب متجر تجريبي ولّد إشعاراً واحداً، المالك يراه، العدّاد 1 ثم 0 بعد «تعليم الكل»، والزائر بلا صلاحية على الجدول أو الدوال؛ لا بقايا بعد التراجع.
