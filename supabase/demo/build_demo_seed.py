#!/usr/bin/env python3
"""
يولّد supabase/demo/demo_seed.sql — بيانات عرض تجريبية (غير حقيقية) لكل أقسام Shams Pro.

الاستخدام:
    python3 supabase/demo/build_demo_seed.py <organization_id> <admin_user_id>

• الأسماء والأرقام والهواتف وهمية للعرض فقط. أسماء المنتجات والعلامات التجارية حقيقية (موديلات متداولة في السوق)،
  والأسعار تقريبية. الصور من Unsplash (رخصة Unsplash) في public/demo/products — ليست صور المصنّع الرسمية.
• الملف الناتج يعمل كمعاملة واحدة: إما يُطبَّق كاملاً أو لا شيء.
• العمليات الحسّاسة تمر عبر دوال النظام نفسها (create_sale, record_payment, save_quote, create_project, create_ticket…)
  بهوية مالك المؤسسة، فتبقى الأرقام والمخزون والمدفوعات متّسقة تماماً كما لو أُدخلت من الواجهة.
• التواريخ تُوزَّع على الأشهر الستة الماضية حتى تظهر الرسوم البيانية والتحليلات بشكل واقعي.
"""
import json
import random
import sys
import uuid
from datetime import date, datetime, timedelta

if len(sys.argv) != 3:
    sys.exit(__doc__)
ORG, ADMIN = sys.argv[1], sys.argv[2]
uuid.UUID(ORG); uuid.UUID(ADMIN)

random.seed(2026)
TODAY = date(2026, 11, 30)
NS = uuid.UUID('6f1c2b8e-4d3a-4f5e-9a7b-1c2d3e4f5a6b')
S = 'solar_energy_syria'


def uid(key: str) -> str:
    """UUID ثابت لكل مفتاح — إعادة التوليد تعطي نفس المعرّفات."""
    return str(uuid.uuid5(NS, f'{ORG}:{key}'))


def q(v) -> str:
    """قيمة SQL حرفية."""
    if v is None:
        return 'NULL'
    if isinstance(v, bool):
        return 'TRUE' if v else 'FALSE'
    if isinstance(v, (int, float)):
        return repr(v)
    if isinstance(v, (dict, list)):
        return "'" + json.dumps(v, ensure_ascii=False).replace("'", "''") + "'::jsonb"
    if isinstance(v, datetime):
        return f"'{v.isoformat()}+03:00'::timestamptz"
    if isinstance(v, date):
        return f"'{v.isoformat()}'::date"
    return "'" + str(v).replace("'", "''") + "'"


def ts(d: date, h: int = 10, m: int = 0) -> datetime:
    return datetime(d.year, d.month, d.day, h, m)


out: list[str] = []
emit = out.append


def ins(table: str, row: dict):
    cols = ', '.join(row)
    vals = ', '.join(q(v) for v in row.values())
    emit(f'INSERT INTO {S}.{table} ({cols}) VALUES ({vals});')


def ref(key: str) -> str:
    return f"(SELECT id FROM _demo_ids WHERE k = {q(key)})"


# ------------------------------------------------------------------
# أسعار الصرف (أسبوعياً لستة أشهر) — ليرة لكل دولار
# ------------------------------------------------------------------
RATES: dict[date, int] = {}
d, r = date(2026, 6, 1), 11900
while d <= TODAY:
    RATES[d] = int(round(r, -1))
    r += random.uniform(-60, 110)
    d += timedelta(days=7)


def rate_on(day: date) -> int:
    best = min(RATES)
    for k in RATES:
        if k <= day:
            best = k
    return RATES[best]


CUR_RATE = rate_on(TODAY)


def syp(usd: float, day: date = TODAY) -> int:
    return int(round(usd * rate_on(day), -3))


# ------------------------------------------------------------------
# بداية الملف
# ------------------------------------------------------------------
emit(f"""-- ============================================================
-- بيانات عرض تجريبية — Shams Pro (مولَّد آلياً بـ build_demo_seed.py — لا تعدّله يدوياً)
-- المؤسسة: {ORG}
-- كل البيانات وهمية للعرض فقط. للحذف: supabase/demo/demo_reset.sql
-- ============================================================
BEGIN;

-- هوية مالك المؤسسة طوال المعاملة: دوال النظام تتحقق من الصلاحية بـ auth.uid()
SELECT set_config('request.jwt.claims', {q(json.dumps({'sub': ADMIN, 'role': 'authenticated'}))}, true);
SELECT set_config('request.jwt.claim.sub', {q(ADMIN)}, true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);

-- حماية: لا تُطبَّق البيانات فوق مؤسسة فيها منتجات أو طلبات مسبقاً
DO $$
BEGIN
  IF auth.uid() IS DISTINCT FROM {q(ADMIN)}::uuid THEN
    RAISE EXCEPTION 'auth.uid() لم يُضبط على مالك المؤسسة';
  END IF;
  IF EXISTS (SELECT 1 FROM {S}.products WHERE organization_id = {q(ORG)})
     OR EXISTS (SELECT 1 FROM {S}.orders WHERE organization_id = {q(ORG)}) THEN
    RAISE EXCEPTION 'المؤسسة تحتوي بيانات مسبقاً — شغّل demo_reset.sql أولاً إن كانت بيانات عرض';
  END IF;
END $$;

CREATE TEMP TABLE _demo_ids (k text PRIMARY KEY, id uuid NOT NULL) ON COMMIT DROP;
""")

# ------------------------------------------------------------------
# أسعار الصرف
# ------------------------------------------------------------------
emit('\n-- ===== أسعار الصرف =====')
for day, rate in RATES.items():
    ins('exchange_rates', {
        'id': uid(f'fx:{day}'), 'organization_id': ORG, 'effective_on': day, 'syp_per_usd': rate,
        'note': 'سعر السوق الموازي (تقريبي)' if day.day <= 7 else '', 'created_at': ts(day, 9),
    })

# ------------------------------------------------------------------
# إعدادات عروض الأسعار
# ------------------------------------------------------------------
emit('\n-- ===== إعدادات عروض الأسعار =====')
emit(f"""INSERT INTO {S}.quote_settings (organization_id, number_prefix, validity_days, tax_rate, default_terms)
VALUES ({q(ORG)}, 'Q', 15, 0, {q('• الأسعار سارية حتى تاريخ الصلاحية المذكور.' + chr(10) + '• دفعة أولى 50% عند التأكيد، والباقي عند التسليم.' + chr(10) + '• التركيب والتشغيل خلال 3–7 أيام عمل من استلام الدفعة الأولى.' + chr(10) + '• الضمان حسب ضمان الشركة المصنّعة لكل منتج، وسنة على التركيب.')})
ON CONFLICT (organization_id) DO NOTHING;""")

# ------------------------------------------------------------------
# الفئات والعلامات والموردون
# ------------------------------------------------------------------
CATS = [
    ('panels', 'ألواح شمسية', 'panel', 'ألواح أحادية البلورة بتقنيات PERC و TOPCon وثنائية الوجه.'),
    ('inverters', 'إنفرترات', 'inverter', 'إنفرترات هجينة ومستقلة ومرتبطة بالشبكة، أحادية وثلاثية الطور.'),
    ('batteries', 'بطاريات', 'battery', 'بطاريات ليثيوم LiFePO4 وبطاريات جل للتخزين.'),
    ('controllers', 'منظمات شحن', 'accessory', 'منظمات MPPT لشحن البطاريات بكفاءة عالية.'),
    ('cables', 'كابلات وموصلات', 'accessory', 'كابلات سولار معزولة ضد الأشعة فوق البنفسجية وموصلات MC4.'),
    ('protection', 'حماية وقواطع', 'accessory', 'قواطع DC/AC، مانعات صواعق، ولوحات توزيع.'),
    ('mounting', 'هياكل التثبيت', 'accessory', 'هياكل ألمنيوم وحديد مجلفن للأسطح والأرض.'),
    ('tools', 'أدوات وقياس', 'accessory', 'أجهزة قياس وفحص للفنيين.'),
]
emit('\n-- ===== الفئات =====')
for i, (slug, name, legacy, desc) in enumerate(CATS):
    ins('product_categories', {'id': uid(f'cat:{slug}'), 'organization_id': ORG, 'name': name, 'slug': slug,
                               'description': desc, 'legacy_key': legacy, 'sort_order': i + 1})

BRANDS = {
    'jinko': ('Jinko Solar', 'الصين', 'https://www.jinkosolar.com'),
    'longi': ('LONGi', 'الصين', 'https://www.longi.com'),
    'trina': ('Trina Solar', 'الصين', 'https://www.trinasolar.com'),
    'ja': ('JA Solar', 'الصين', 'https://www.jasolar.com'),
    'canadian': ('Canadian Solar', 'كندا', 'https://www.canadiansolar.com'),
    'risen': ('Risen Energy', 'الصين', 'https://www.risenenergy.com'),
    'growatt': ('Growatt', 'الصين', 'https://www.growatt.com'),
    'deye': ('Deye', 'الصين', 'https://www.deyeinverter.com'),
    'must': ('Must', 'الصين', 'https://www.mustpower.com'),
    'voltronic': ('Voltronic Power', 'تايوان', 'https://www.voltronicpower.com'),
    'huawei': ('Huawei', 'الصين', 'https://solar.huawei.com'),
    'pylontech': ('Pylontech', 'الصين', 'https://www.pylontech.com.cn'),
    'felicity': ('Felicity Solar', 'الصين', 'https://www.felicitysolar.com'),
    'narada': ('Narada', 'الصين', 'https://www.naradapower.com'),
    'dyness': ('Dyness', 'الصين', 'https://www.dyness.com'),
    'victron': ('Victron Energy', 'هولندا', 'https://www.victronenergy.com'),
    'chint': ('CHINT', 'الصين', 'https://www.chintglobal.com'),
    'staubli': ('Stäubli', 'سويسرا', 'https://www.staubli.com'),
    'fluke': ('Fluke', 'الولايات المتحدة', 'https://www.fluke.com'),
    'local': ('تصنيع محلي', 'سوريا', ''),
}
emit('\n-- ===== العلامات التجارية =====')
for key, (name, country, web) in BRANDS.items():
    ins('product_brands', {'id': uid(f'brand:{key}'), 'organization_id': ORG, 'name': name, 'country': country, 'website': web})

SUPPLIERS = [
    ('sup1', 'مجموعة الأفق للاستيراد (عرض)', 'م. سامر الحلبي', '+963 944 100 201', 'sales@ofuq-demo.example', 'دمشق — المنطقة الصناعية، القدم', 'وكيل ألواح وإنفرترات. توريد خلال 10 أيام.'),
    ('sup2', 'مؤسسة النور للمعدات الكهربائية (عرض)', 'أحمد قباني', '+963 933 220 310', 'info@nour-demo.example', 'حلب — الشيخ نجار', 'قواطع وكابلات ولوحات توزيع.'),
    ('sup3', 'الوطنية للبطاريات والتخزين (عرض)', 'رنا الخطيب', '+963 955 330 412', 'orders@watania-demo.example', 'حمص — طريق طرطوس', 'بطاريات ليثيوم وجل، شحن مجاني فوق 10 قطع.'),
    ('sup4', 'ورشة الشام للهياكل المعدنية (عرض)', 'خالد العمر', '+963 988 440 515', '', 'ريف دمشق — عدرا الصناعية', 'تصنيع هياكل مجلفنة حسب الطلب.'),
]
emit('\n-- ===== الموردون =====')
for key, name, contact, phone, email, addr, notes in SUPPLIERS:
    ins('suppliers', {'id': uid(key), 'organization_id': ORG, 'name': name, 'contact_name': contact, 'phone': phone,
                      'email': email, 'address': addr, 'notes': notes})

# ------------------------------------------------------------------
# المنتجات
# (key, name, model, brand, cat, watts, kwh, volt, usd, cost_usd, stock, min, warranty_m, featured, img, supplier, desc, specs, sku, status)
# ------------------------------------------------------------------
P = [
    ('jinko580', 'لوح Jinko Tiger Neo 580W ثنائي الوجه', 'JKM580N-72HL4-BDV', 'jinko', 'panels', 580, None, 50, 78, 64, 140, 40, 144, True, 'panel-1', 'sup1',
     'لوح N-Type TOPCon ثنائي الوجه بكفاءة عالية وأداء ممتاز في الحرارة المرتفعة. مناسب للأسطح والمزارع.',
     {'الكفاءة': '22.45%', 'نوع الخلايا': 'N-Type TOPCon — 144 خلية نصفية', 'Voc': '51.7 V', 'Isc': '14.32 A', 'الأبعاد': '2278 × 1134 × 30 mm', 'الوزن': '32 kg', 'ضمان الأداء': '30 سنة'}),
    ('longi555', 'لوح LONGi Hi-MO 6 555W', 'LR5-72HTH-555M', 'longi', 'panels', 555, None, 50, 74, 61, 96, 30, 144, True, 'panel-2', 'sup1',
     'لوح أحادي البلورة بتقنية HPBC بمظهر أنيق وكفاءة تحويل مرتفعة، مثالي للمنازل.',
     {'الكفاءة': '21.5%', 'نوع الخلايا': 'Mono HPBC — 144 خلية', 'Voc': '50.2 V', 'Isc': '14.0 A', 'الأبعاد': '2278 × 1134 × 35 mm', 'الوزن': '27.2 kg'}),
    ('trina445', 'لوح Trina Vertex S+ 445W أسود بالكامل', 'TSM-NEG9R.28', 'trina', 'panels', 445, None, 40, 62, 50, 60, 20, 180, False, 'panel-3', 'sup1',
     'لوح زجاج-زجاج بإطار أسود، خفيف ومناسب للأسطح الصغيرة والمساحات المحدودة.',
     {'الكفاءة': '22.3%', 'نوع الخلايا': 'N-Type i-TOPCon — 144 خلية', 'الأبعاد': '1762 × 1134 × 30 mm', 'الوزن': '21 kg'}),
    ('ja620', 'لوح JA Solar DeepBlue 4.0 Pro 620W', 'JAM66D45-620/LB', 'ja', 'panels', 620, None, 50, 88, 72, 38, 40, 144, False, 'panel-4', 'sup1',
     'لوح عالي القدرة للمشاريع التجارية والزراعية، ثنائي الوجه مع كسب إضافي من الجهة الخلفية.',
     {'الكفاءة': '22.9%', 'نوع الخلايا': 'N-Type Bycium+ — 132 خلية', 'الأبعاد': '2382 × 1134 × 30 mm', 'الوزن': '33.1 kg'}),
    ('canadian600', 'لوح Canadian Solar HiKu7 600W', 'CS7N-600MS', 'canadian', 'panels', 600, None, 50, 82, 67, 0, 20, 144, False, 'panel-5', 'sup1',
     'لوح أحادي البلورة PERC بقدرة 600 واط، اعتمادية عالية ومعروف في السوق.',
     {'الكفاءة': '21.2%', 'نوع الخلايا': 'Mono PERC — 132 خلية', 'الأبعاد': '2172 × 1303 × 35 mm', 'الوزن': '34.4 kg'}),
    ('risen550', 'لوح Risen Titan 550W', 'RSM110-8-550M', 'risen', 'panels', 550, None, 50, 68, 55, 75, 25, 144, False, 'panel-6', 'sup1',
     'خيار اقتصادي بقدرة 550 واط وأداء موثوق، مناسب لمنظومات ضخ المياه.',
     {'الكفاءة': '21.0%', 'نوع الخلايا': 'Mono PERC — 110 خلية', 'الأبعاد': '2384 × 1096 × 35 mm', 'الوزن': '28.6 kg'}),

    ('growatt6k', 'إنفرتر Growatt SPF 6000 ES Plus هجين', 'SPF 6000ES PLUS', 'growatt', 'inverters', 6000, None, 48, 640, 520, 14, 5, 24, True, 'inverter-2', 'sup1',
     'إنفرتر هجين 6 كيلوواط بمنظّمي MPPT، يعمل مع أو بدون بطاريات، مع شاشة لمس وواي فاي للمراقبة.',
     {'القدرة القصوى للألواح': '8000 W', 'عدد MPPT': '2', 'جهد الدخل PV': '60–450 V', 'جهد البطارية': '48 V', 'الطور': 'أحادي', 'المراقبة': 'Wi-Fi / تطبيق ShinePhone'}),
    ('deye8k', 'إنفرتر Deye SUN-8K-SG04LP3 هجين ثلاثي الطور', 'SUN-8K-SG04LP3-EU', 'deye', 'inverters', 8000, None, 48, 1650, 1390, 6, 2, 60, True, 'inverter-1', 'sup1',
     'إنفرتر هجين ثلاثي الطور للورش والمحلات والمنازل الكبيرة، يدعم التوازي حتى 16 جهازاً.',
     {'القدرة القصوى للألواح': '10400 W', 'عدد MPPT': '2', 'جهد البطارية': '40–60 V', 'الطور': 'ثلاثي', 'الكفاءة القصوى': '97.6%'}),
    ('must5k', 'إنفرتر Must PV1800 VPM 5.5kW', 'PV1800 VPM-5500', 'must', 'inverters', 5500, None, 48, 420, 340, 22, 6, 18, False, 'inverter-3', 'sup1',
     'إنفرتر مستقل اقتصادي بمنظّم MPPT مدمج، خيار شائع للمنازل.',
     {'جهد الدخل PV': '60–450 V', 'تيار الشحن': '100 A', 'جهد البطارية': '48 V', 'الطور': 'أحادي'}),
    ('axpert8k', 'إنفرتر Voltronic Axpert MAX II 8kW', 'Axpert MAX II 8K', 'voltronic', 'inverters', 8000, None, 48, 890, 735, 3, 4, 24, False, 'inverter-4', 'sup1',
     'إنفرتر مستقل بقدرة 8 كيلوواط ومنظّمَي MPPT، يعمل بدون بطاريات أيضاً.',
     {'القدرة القصوى للألواح': '10000 W', 'عدد MPPT': '2', 'جهد البطارية': '48 V', 'الطور': 'أحادي'}),
    ('huawei10k', 'إنفرتر Huawei SUN2000-10KTL-M1 مرتبط بالشبكة', 'SUN2000-10KTL-M1', 'huawei', 'inverters', 10000, None, None, 1380, 1150, 5, 2, 120, False, 'inverter-1', 'sup1',
     'إنفرتر شبكي ثلاثي الطور للمشاريع التجارية، كفاءة عالية ومراقبة عبر FusionSolar.',
     {'الكفاءة القصوى': '98.6%', 'عدد MPPT': '2', 'الطور': 'ثلاثي', 'الحماية': 'IP65'}),

    ('pylon5k', 'بطارية Pylontech US5000 ليثيوم 4.8kWh', 'US5000', 'pylontech', 'batteries', None, 4.8, 48, 1150, 960, 18, 6, 120, True, 'battery-1', 'sup3',
     'بطارية LiFePO4 قابلة للتوسعة حتى 16 وحدة، متوافقة مع معظم الإنفرترات الهجينة.',
     {'الكيمياء': 'LiFePO4', 'السعة': '100 Ah', 'عمق التفريغ': '95%', 'عدد الدورات': '6000+', 'الوزن': '39.7 kg'}),
    ('felicity10k', 'بطارية Felicity LPBF48200 ليثيوم 10kWh', 'LPBF48200', 'felicity', 'batteries', None, 10.24, 48, 2150, 1820, 7, 3, 60, False, 'battery-4', 'sup3',
     'بطارية جدارية كبيرة السعة مع BMS ذكي وشاشة عرض، تكفي منزلاً كاملاً ليلاً.',
     {'الكيمياء': 'LiFePO4', 'السعة': '200 Ah', 'عدد الدورات': '6000+', 'الوزن': '90 kg'}),
    ('deyebat', 'بطارية Deye SE-G5.1 Pro ليثيوم 5.12kWh', 'SE-G5.1 Pro-B', 'deye', 'batteries', None, 5.12, 51, 1080, 900, 2, 4, 120, False, 'battery-2', 'sup3',
     'بطارية رفّية بجهد 51.2 فولت مصممة للعمل مع إنفرترات Deye الهجينة.',
     {'الكيمياء': 'LiFePO4', 'السعة': '100 Ah', 'عمق التفريغ': '90%', 'عدد الدورات': '6000+'}),
    ('narada200', 'بطارية Narada جل 12V 200Ah', 'MPG12V200', 'narada', 'batteries', None, 2.4, 12, 230, 185, 40, 10, 12, False, 'battery-3', 'sup3',
     'بطارية جل للتفريغ العميق، خيار اقتصادي للمنظومات الصغيرة.',
     {'الكيمياء': 'جل (VRLA)', 'السعة': '200 Ah', 'العمر التصميمي': '10 سنوات (Float)', 'الوزن': '58 kg'}),
    ('dyness', 'بطارية Dyness B4850 ليثيوم 2.4kWh', 'B4850', 'dyness', 'batteries', None, 2.4, 48, 640, 520, 0, 4, 60, False, 'battery-4', 'sup3',
     'وحدة ليثيوم صغيرة قابلة للتوسعة، مناسبة للبدء بمنظومة صغيرة وزيادة السعة لاحقاً.',
     {'الكيمياء': 'LiFePO4', 'السعة': '50 Ah', 'عدد الدورات': '6000+'}),

    ('victron150', 'منظم شحن Victron SmartSolar MPPT 150/60', 'SCC115060210', 'victron', 'controllers', None, None, 48, 390, 310, 12, 4, 60, False, 'controller-1', 'sup1',
     'منظّم MPPT عالي الجودة مع بلوتوث مدمج للمراقبة من الهاتف.',
     {'أقصى جهد PV': '150 V', 'تيار الشحن': '60 A', 'جهد البطارية': '12/24/36/48 V', 'الكفاءة': '98%'}),
    ('cable6', 'كابل سولار 6 ملم² (بكرة 100 متر)', 'PV1-F 1×6', 'local', 'cables', None, None, None, 95, 72, 30, 10, None, False, 'cable-1', 'sup2',
     'كابل نحاس معلّب بعزل مزدوج مقاوم للأشعة فوق البنفسجية، للتوصيل بين الألواح والإنفرتر.',
     {'المقطع': '6 mm²', 'جهد العمل': '1500 V DC', 'الطول': '100 m'}),
    ('cable4', 'كابل سولار 4 ملم² أحمر/أسود (بكرة 100 متر)', 'PV1-F 1×4', 'local', 'cables', None, None, None, 72, 55, 25, 10, None, False, 'cable-2', 'sup2',
     'كابل سولار للمسافات القصيرة والمنظومات المنزلية.',
     {'المقطع': '4 mm²', 'جهد العمل': '1500 V DC', 'الطول': '100 m'}),
    ('mc4', 'موصلات MC4 أصلية (زوج)', 'PV-KST4/KBT4', 'staubli', 'cables', None, None, None, 4, 2.5, 600, 100, 12, False, 'cable-1', 'sup2',
     'موصلات أصلية بمقاومة تماس منخفضة، تمنع السخونة والاحتراق في الوصلات.',
     {'التيار': 'حتى 39 A', 'جهد العمل': '1500 V DC', 'الحماية': 'IP68'}),
    ('breaker32', 'قاطع DC CHINT NB1-63DC 2P 32A', 'NB1-63DC 2P C32', 'chint', 'protection', None, None, None, 9, 6, 150, 30, 12, False, 'breaker-1', 'sup2',
     'قاطع تيار مستمر لحماية خطوط الألواح والبطاريات.',
     {'الأقطاب': '2P', 'التيار': '32 A', 'الجهد': '550 V DC'}),
    ('spd', 'مانعة صواعق DC CHINT NU6-II 1000V', 'NU6-II 2P 1000VDC', 'chint', 'protection', None, None, None, 18, 12, 80, 20, 12, False, 'breaker-2', 'sup2',
     'حماية الإنفرتر والألواح من الصواعق والارتفاعات المفاجئة في الجهد.',
     {'الجهد': '1000 V DC', 'تيار التفريغ': '20/40 kA'}),
    ('distbox', 'لوحة حماية وتوزيع متكاملة للمنظومة (DC/AC)', 'SP-BOX-6K', 'local', 'protection', None, None, None, 145, 110, 10, 3, 12, False, 'dist-1', 'sup2',
     'لوحة مجمّعة تشمل قواطع DC و AC ومانعة صواعق وعدادات، جاهزة للتركيب.',
     {'مناسبة لـ': 'منظومات حتى 8 kW', 'الحماية': 'IP65'}),
    ('mount', 'هيكل تثبيت ألمنيوم لسطح مستوٍ (لكل لوحين)', 'AL-FLAT-2P', 'local', 'mounting', None, None, None, 38, 28, 120, 30, 120, False, 'mount-1', 'sup4',
     'هيكل ألمنيوم بزاوية قابلة للضبط مع براغي ستانلس ستيل، مقاوم للصدأ والرياح.',
     {'المادة': 'ألمنيوم 6005-T5', 'الزاوية': '15°–35°', 'مقاومة الرياح': '160 km/h'}),
    ('fluke117', 'جهاز قياس متعدد Fluke 117', 'FLUKE-117', 'fluke', 'tools', None, None, None, 210, 170, 6, 2, 36, False, 'tool-1', 'sup2',
     'جهاز قياس احترافي للفنيين بقياس True-RMS وكاشف جهد بدون تلامس.',
     {'القياس': 'True-RMS', 'الجهد': 'حتى 600 V', 'فئة السلامة': 'CAT III 600V'}),
]
PRODUCTS = {}
emit('\n-- ===== المنتجات (المخزون يبدأ صفراً ثم يُضاف بحركات شراء) =====')
for (key, name, model, brand, cat, watts, kwh, volt, usd, cost, stock, mn, wm, feat, img, sup, desc, specs) in P:
    pid = uid(f'prod:{key}')
    price = syp(usd)
    PRODUCTS[key] = dict(id=pid, name=name, usd=usd, cost=cost, price=price, stock=stock, sup=sup, cat=cat)
    ins('products', {
        'id': pid, 'organization_id': ORG, 'name': name, 'description': desc, 'price': price,
        'category': 'accessory', 'category_id': uid(f'cat:{cat}'), 'brand_id': uid(f'brand:{brand}'),
        'image_url': f'/demo/products/{img}.jpg', 'power_watts': watts, 'capacity_kwh': kwh, 'voltage': volt,
        'is_featured': feat, 'sku': f'SP-{cat[:3].upper()}-{key.upper()[:8]}', 'model': model, 'specs': specs,
        'min_stock': mn, 'status': 'active', 'warranty_months': wm, 'created_at': ts(date(2026, 5, 20), 9),
    })
    ins('product_costs', {'product_id': pid, 'organization_id': ORG, 'purchase_price': syp(cost),
                          'cost_currency': 'SYP', 'supplier_id': uid(sup), 'updated_by': ADMIN})

# ------------------------------------------------------------------
# الفريق
# ------------------------------------------------------------------
TEAM = [
    ('t1', 'م. ماهر السيد', 'engineer', '+963 944 501 601', 'مهندس كهرباء — تصميم المنظومات والكشوف الميدانية'),
    ('t2', 'م. لينا حداد', 'engineer', '+963 933 502 602', 'مهندسة طاقة — دراسات المشاريع التجارية'),
    ('t3', 'أبو علي الشامي', 'supervisor', '+963 955 503 603', 'مشرف فرق التركيب'),
    ('t4', 'يوسف درويش', 'electrician', '+963 988 504 604', 'كهربائي لوحات وتمديدات'),
    ('t5', 'حسن المصري', 'installer', '+963 944 505 605', 'تركيب هياكل وألواح'),
    ('t6', 'عمر الأحمد', 'technician', '+963 933 506 606', 'فني صيانة وإنفرترات'),
    ('t7', 'باسل نجار', 'driver', '+963 955 507 607', 'سائق ونقل معدات'),
]
emit('\n-- ===== الفريق الميداني =====')
for key, name, spec, phone, notes in TEAM:
    ins('team_members', {'id': uid(f'team:{key}'), 'organization_id': ORG, 'full_name': name, 'specialty': spec,
                         'phone': phone, 'notes': notes, 'created_at': ts(date(2026, 5, 15))})

# ------------------------------------------------------------------
# حركات المخزون: رصيد افتتاحي + مشتريات (بتواريخ سابقة)
# المخزون النهائي = stock المطلوب + ما سيُباع لاحقاً؛ لذلك نحسب المبيعات أولاً
# ------------------------------------------------------------------
GOVS = ['damascus', 'damascus', 'damascus', 'aleppo', 'homs', 'hama', 'latakia', 'tartus', 'daraa', 'sweida']
CUSTOMERS = [
    ('c1', 'individual', 'محمد خير العلي', '', 'damascus', 'دمشق — المزة، فيلات غربية', 'website'),
    ('c2', 'individual', 'سلمى الحسن', '', 'damascus', 'دمشق — مشروع دمر', 'calculator'),
    ('c3', 'company', 'م. فراس الطويل', 'مطعم بيت جدي', 'damascus', 'دمشق — باب توما', 'referral'),
    ('c4', 'individual', 'عبد الرحمن قاسم', '', 'aleppo', 'حلب — الفرقان', 'whatsapp'),
    ('c5', 'company', 'نادر شعبان', 'معمل الشهباء للبلاستيك', 'aleppo', 'حلب — الشيخ نجار، المنطقة الثانية', 'phone'),
    ('c6', 'individual', 'هالة عيسى', '', 'homs', 'حمص — الإنشاءات', 'social'),
    ('c7', 'company', 'د. وائل سليمان', 'عيادات الشفاء التخصصية', 'homs', 'حمص — الحمرا', 'referral'),
    ('c8', 'individual', 'أبو سامر الزعبي', '', 'daraa', 'درعا — مزرعة على طريق إزرع', 'walk_in'),
    ('c9', 'company', 'جمعية الريف الزراعية', 'جمعية الريف الزراعية', 'hama', 'حماة — سهل الغاب', 'phone'),
    ('c10', 'individual', 'رامي ديوب', '', 'latakia', 'اللاذقية — الزراعة', 'website'),
    ('c11', 'individual', 'نور الهدى عثمان', '', 'tartus', 'طرطوس — الكورنيش البحري', 'calculator'),
    ('c12', 'company', 'سمير الأطرش', 'فندق جبل العرب', 'sweida', 'السويداء — طريق قنوات', 'referral'),
    ('c13', 'individual', 'غسان مراد', '', 'damascus', 'ريف دمشق — جرمانا', 'whatsapp'),
    ('c14', 'company', 'لمى الشريف', 'مدرسة المستقبل الخاصة', 'damascus', 'ريف دمشق — صحنايا', 'social'),
    ('c15', 'individual', 'أيمن كيالي', '', 'aleppo', 'حلب — الموكامبو', 'website'),
    ('c16', 'individual', 'ريم صباغ', '', 'damascus', 'دمشق — الشعلان', 'calculator'),
    ('c17', 'company', 'زياد حمدان', 'صيدلية حمدان', 'hama', 'حماة — ساحة العاصي', 'walk_in'),
    ('c18', 'individual', 'خالد العبدالله', '', 'homs', 'ريف حمص — تلكلخ، مزرعة', 'phone'),
]


def phone(i: int) -> str:
    return f'+963 9{[3, 4, 5, 8][i % 4]}{i % 10} {100 + i * 37 % 900:03d} {200 + i * 53 % 800:03d}'


emit('\n-- ===== العملاء =====')
for i, (key, ctype, name, company, gov, addr, src) in enumerate(CUSTOMERS):
    created = date(2026, 6, 1) + timedelta(days=i * 9)
    ins('customers', {'id': uid(f'cust:{key}'), 'organization_id': ORG, 'customer_type': ctype, 'name': name,
                      'company_name': company, 'phone': phone(i + 1), 'email': f'{key}@demo-customer.example' if ctype == 'company' else '',
                      'governorate': gov, 'address': addr, 'source': src,
                      'notes': 'عميل مهتم بالتوسعة لاحقاً' if i % 5 == 0 else '', 'created_at': ts(created, 11)})
    if ctype == 'company':
        ins('customer_contacts', {'id': uid(f'contact:{key}'), 'organization_id': ORG, 'customer_id': uid(f'cust:{key}'),
                                  'name': name, 'job_title': 'المدير', 'phone': phone(i + 1), 'is_primary': True,
                                  'created_at': ts(created, 11)})

# ------------------------------------------------------------------
# حزم البيع (منظومات نموذجية) — كل سطر: (product, qty)
# ------------------------------------------------------------------
KITS = {
    'home3': [('longi555', 6), ('must5k', 1), ('narada200', 4), ('cable4', 1), ('mc4', 6), ('breaker32', 2), ('mount', 3)],
    'home5': [('jinko580', 10), ('growatt6k', 1), ('pylon5k', 2), ('cable6', 1), ('mc4', 10), ('spd', 1), ('distbox', 1), ('mount', 5)],
    'home5b': [('trina445', 12), ('growatt6k', 1), ('deyebat', 2), ('cable4', 1), ('mc4', 8), ('breaker32', 2), ('mount', 6)],
    'shop8': [('jinko580', 16), ('deye8k', 1), ('felicity10k', 1), ('cable6', 2), ('mc4', 16), ('spd', 2), ('distbox', 1), ('mount', 8)],
    'farm': [('risen550', 18), ('axpert8k', 1), ('cable6', 2), ('mc4', 18), ('breaker32', 3), ('mount', 9)],
    'grid10': [('ja620', 18), ('huawei10k', 1), ('cable6', 2), ('mc4', 18), ('spd', 2), ('mount', 9)],
    'battery_add': [('pylon5k', 1)],
    'panels_only': [('jinko580', 4), ('mc4', 4)],
    'parts': [('mc4', 20), ('breaker32', 4), ('spd', 2)],
}

# الطلبات: (key, customer, day, kit, currency, final_status, payments[(days_after, fraction, method)], discount%)
ORDERS = [
    ('o1', 'c1', date(2026, 6, 8), 'home5', 'SYP', 'delivered', [(0, .5, 'cash'), (6, .5, 'cash')], 0),
    ('o2', 'c2', date(2026, 6, 15), 'home3', 'SYP', 'delivered', [(0, 1, 'cash')], 5),
    ('o3', 'c3', date(2026, 6, 24), 'shop8', 'USD', 'delivered', [(0, .5, 'transfer_office'), (10, .5, 'cash')], 0),
    ('o4', 'c4', date(2026, 7, 3), 'home5b', 'SYP', 'delivered', [(0, .6, 'cash'), (8, .4, 'bank_transfer')], 0),
    ('o5', 'c5', date(2026, 7, 11), 'shop8', 'USD', 'delivered', [(0, .4, 'bank_transfer'), (12, .6, 'bank_transfer')], 3),
    ('o6', 'c6', date(2026, 7, 19), 'home3', 'SYP', 'delivered', [(0, 1, 'cash')], 0),
    ('o7', 'c8', date(2026, 7, 27), 'farm', 'SYP', 'delivered', [(0, .5, 'cash'), (15, .5, 'cash')], 0),
    ('o8', 'c7', date(2026, 8, 5), 'grid10', 'USD', 'delivered', [(0, .5, 'transfer_office'), (14, .5, 'transfer_office')], 0),
    ('o9', 'c10', date(2026, 8, 12), 'home5', 'SYP', 'delivered', [(0, 1, 'cash')], 5),
    ('o10', 'c9', date(2026, 8, 21), 'farm', 'SYP', 'delivered', [(0, .3, 'cheque'), (20, .4, 'cheque'), (40, .3, 'cheque')], 0),
    ('o11', 'c11', date(2026, 8, 29), 'battery_add', 'SYP', 'delivered', [(0, 1, 'cash')], 0),
    ('o12', 'c12', date(2026, 9, 6), 'shop8', 'USD', 'delivered', [(0, .5, 'transfer_office'), (9, .5, 'cash')], 0),
    ('o13', 'c13', date(2026, 9, 13), 'home5b', 'SYP', 'delivered', [(0, 1, 'cash')], 0),
    ('o14', 'c14', date(2026, 9, 22), 'grid10', 'USD', 'delivered', [(0, .5, 'bank_transfer'), (18, .5, 'bank_transfer')], 2),
    ('o15', 'c15', date(2026, 9, 30), 'panels_only', 'SYP', 'delivered', [(0, 1, 'cash')], 0),
    ('o16', 'c16', date(2026, 10, 7), 'home5', 'SYP', 'delivered', [(0, .5, 'cash'), (7, .5, 'cash')], 0),
    ('o17', 'c17', date(2026, 10, 14), 'home3', 'SYP', 'delivered', [(0, 1, 'cash')], 0),
    ('o18', 'c18', date(2026, 10, 21), 'farm', 'SYP', 'shipped', [(0, .5, 'cash')], 0),
    ('o19', 'c1', date(2026, 10, 28), 'battery_add', 'SYP', 'delivered', [(0, 1, 'cash')], 0),
    ('o20', 'c5', date(2026, 11, 4), 'parts', 'SYP', 'delivered', [(0, 1, 'cash')], 0),
    ('o21', 'c3', date(2026, 11, 9), 'battery_add', 'USD', 'shipped', [(0, 1, 'cash')], 0),
    ('o22', 'c6', date(2026, 11, 14), 'home5b', 'SYP', 'confirmed', [(0, .5, 'cash')], 0),
    ('o23', 'c13', date(2026, 11, 19), 'shop8', 'USD', 'confirmed', [], 0),
    ('o24', 'c2', date(2026, 11, 24), 'panels_only', 'SYP', 'confirmed', [(0, .3, 'cash')], 0),
    ('o25', 'c11', date(2026, 11, 27), 'parts', 'SYP', 'confirmed', [], 0),
    ('o26', 'c15', date(2026, 10, 2), 'home3', 'SYP', 'cancelled', [], 0),
    ('o27', 'c17', date(2026, 11, 2), 'battery_add', 'SYP', 'cancelled', [], 0),
]

# كم يُباع من كل منتج (الطلبات غير الملغاة تخصم المخزون)
sold: dict[str, int] = {k: 0 for k in PRODUCTS}
for o in ORDERS:
    if o[5] != 'cancelled':
        for pk, qty in KITS[o[3]]:
            sold[pk] += qty
# عروض مقبولة ستُحوَّل لأوامر بيع (q7: grid10, q9: home5)
for kit in ('grid10', 'home5'):
    for pk, qty in KITS[kit]:
        sold[pk] += qty

emit('\n-- ===== المخزون: رصيد افتتاحي ومشتريات بتواريخ سابقة =====')
emit("SELECT set_config('shams_pro.stock_ctx', 'on', true);")
for key, p in PRODUCTS.items():
    need = p['stock'] + sold[key]          # إجمالي ما يجب أن يدخل المخزون
    if need <= 0:
        continue
    opening = max(1, round(need * .55))
    batches = [(date(2026, 5, 25), opening, 'initial', 'رصيد افتتاحي — جرد بداية التشغيل')]
    rest = need - opening
    if rest > 0:
        first = round(rest * .6)
        if first > 0:
            batches.append((date(2026, 8, 18), first, 'purchase', 'فاتورة شراء — دفعة الصيف'))
        if rest - first > 0:
            batches.append((date(2026, 10, 12), rest - first, 'purchase', 'فاتورة شراء — دفعة الخريف'))
    running = 0
    for day, qty, mtype, note in batches:
        running += qty
        emit(f"UPDATE {S}.products SET stock_quantity = {running} WHERE id = {q(p['id'])};")
        ins('inventory_movements', {'id': uid(f'mv:{key}:{day}'), 'organization_id': ORG, 'product_id': p['id'],
                                    'movement_type': mtype, 'quantity_change': qty, 'resulting_stock': running,
                                    'unit_cost': syp(p['cost'], day), 'reference_type': 'purchase' if mtype == 'purchase' else None,
                                    'note': note, 'created_by': ADMIN, 'created_at': ts(day, 12)})
emit("SELECT set_config('shams_pro.stock_ctx', '', true);")

# ------------------------------------------------------------------
# الطلبات (عبر create_sale) + الحالات + الدفعات
# ------------------------------------------------------------------
emit('\n-- ===== أوامر البيع =====')


def kit_items(kit: str, currency: str, day: date) -> list[dict]:
    items = []
    for pk, qty in KITS[kit]:
        p = PRODUCTS[pk]
        if currency == 'USD':
            price, cost, ccur = p['usd'], p['cost'], 'USD'
        else:
            price, cost, ccur = syp(p['usd'], day), syp(p['cost'], day), 'SYP'
        items.append({'product_id': p['id'], 'name': p['name'], 'quantity': qty, 'unit_price': price,
                      'unit_cost': cost, 'cost_currency': ccur, 'unit': 'بكرة' if pk.startswith('cable') else ('زوج' if pk == 'mc4' else 'قطعة')})
    if kit not in ('battery_add', 'panels_only', 'parts'):
        fee = 150 if currency == 'USD' else syp(150, day)
        items.append({'name': 'أجور التركيب والتشغيل', 'description': 'تركيب الهياكل والألواح، التمديدات، البرمجة والاختبار',
                      'quantity': 1, 'unit_price': fee, 'unit': 'خدمة'})
    return items


cust_by_key = {c[0]: c for c in CUSTOMERS}
for i, (key, ck, day, kit, cur, status, pays, disc) in enumerate(ORDERS):
    c = cust_by_key[ck]
    rate = rate_on(day)
    payload = {
        'customer_id': uid(f'cust:{ck}'), 'recipient_name': c[3] or c[2], 'recipient_phone': phone(int(ck[1:])),
        'recipient_address': c[5], 'currency': cur, 'exchange_rate': rate if cur == 'USD' else None,
        'discount_type': 'percent' if disc else 'none', 'discount_value': disc, 'tax_rate': 0,
        'notes': 'التركيب خلال أسبوع من الدفعة الأولى' if kit not in ('parts', 'battery_add') else '',
        'items': kit_items(kit, cur, day),
    }
    emit(f"INSERT INTO _demo_ids VALUES ({q('order:' + key)}, {S}.create_sale({q(ORG)}, {q(payload)}));")
    oid = ref('order:' + key)
    # الدفعات أولاً (الإلغاء يُمنع مع وجود دفعات)
    for j, (after, frac, method) in enumerate(pays):
        paid_on = min(day + timedelta(days=after), TODAY)
        last_full = j == len(pays) - 1 and sum(p[1] for p in pays) >= 0.999
        amount_sql = ('total_amount - paid_amount' if last_full
                      else f"round(total_amount * {frac}, CASE currency WHEN 'SYP' THEN -3 ELSE 0 END)")
        note = 'دفعة كاملة' if len(pays) == 1 else ('دفعة أولى' if j == 0 else ('دفعة نهائية' if last_full else 'دفعة ثانية'))
        emit(f"""SELECT {S}.record_payment({oid},
  (SELECT {amount_sql} FROM {S}.orders WHERE id = {oid}),
  (SELECT currency FROM {S}.orders WHERE id = {oid}), NULL, {q(method)}, {q(paid_on)},
  {q('إيصال ' + str(1000 + i * 10 + j))}, {q(note)});""")
    if status in ('shipped', 'delivered'):
        emit(f"SELECT {S}.set_order_status({oid}, 'shipped');")
    if status == 'delivered':
        emit(f"SELECT {S}.set_order_status({oid}, 'delivered');")
    if status == 'cancelled':
        emit(f"SELECT {S}.set_order_status({oid}, 'cancelled', {q('العميل أجّل المشروع لأسباب مالية')});")
    created = ts(day, 10 + i % 6, (i * 13) % 60)
    emit(f"""UPDATE {S}.orders SET created_at = {q(created)}, confirmed_at = {q(created)},
  shipped_at = CASE WHEN shipped_at IS NULL THEN NULL ELSE {q(ts(min(day + timedelta(days=2), TODAY), 9))} END,
  delivered_at = CASE WHEN delivered_at IS NULL THEN NULL ELSE {q(ts(min(day + timedelta(days=5), TODAY), 16))} END,
  cancelled_at = CASE WHEN cancelled_at IS NULL THEN NULL ELSE {q(ts(min(day + timedelta(days=3), TODAY), 13))} END
  WHERE id = {oid};""")
    emit(f"UPDATE {S}.inventory_movements SET created_at = {q(created)} WHERE reference_id = {oid} AND movement_type = 'sale';")
    emit(f"UPDATE {S}.inventory_movements SET created_at = {q(ts(min(day + timedelta(days=3), TODAY), 13))} WHERE reference_id = {oid} AND movement_type = 'return';")

# حركة تالف واحدة (واقعية)
emit(f"SELECT {S}.adjust_stock({q(PRODUCTS['jinko580']['id'])}, -2, 'damage', 'لوحان مكسوران أثناء النقل — بلاغ للمورد');")
emit(f"UPDATE {S}.inventory_movements SET created_at = {q(ts(date(2026, 9, 3), 15))} WHERE product_id = {q(PRODUCTS['jinko580']['id'])} AND movement_type = 'damage';")
emit(f"SELECT {S}.adjust_stock({q(PRODUCTS['jinko580']['id'])}, 2, 'adjustment', 'تعويض من المورد عن اللوحين التالفين');")
emit(f"UPDATE {S}.inventory_movements SET created_at = {q(ts(date(2026, 9, 20), 11))} WHERE product_id = {q(PRODUCTS['jinko580']['id'])} AND movement_type = 'adjustment';")

# ------------------------------------------------------------------
# العملاء المحتملون + النشاطات + المتابعات
# ------------------------------------------------------------------
LEADS = [
    ('l1', 'وسيم الحلاق', 'damascus', 'website', 'منظومة 5 كيلو مع بطاريات ليثيوم لشقة', 6500, 'USD', 'new', 2),
    ('l2', 'منى الخوري', 'damascus', 'calculator', 'منظومة 3 كيلو للإنارة والثلاجة', 32_000_000, 'SYP', 'new', 1),
    ('l3', 'جورج عبود', 'latakia', 'whatsapp', 'منظومة هجينة 8 كيلو لفيلا', 11000, 'USD', 'contacted', 5),
    ('l4', 'معمل الأمل للخياطة', 'aleppo', 'phone', 'منظومة تجارية 15 كيلو ثلاثي الطور', 21000, 'USD', 'site_visit', 9),
    ('l5', 'عدنان الصالح', 'hama', 'referral', 'ضخ مياه بئر 7.5 حصان', 9000, 'USD', 'quoted', 14),
    ('l6', 'سوبر ماركت الريان', 'homs', 'walk_in', 'منظومة لبرادات العرض', 14000, 'USD', 'negotiation', 18),
    ('l7', 'كنان يوسف', 'tartus', 'social', 'إضافة بطاريات لمنظومة قائمة', 2400, 'USD', 'contacted', 4),
    ('l8', 'روضة الأطفال السعداء', 'damascus', 'website', 'منظومة للتدفئة والإنارة', 7000, 'USD', 'quoted', 11),
    ('l9', 'فادي حمود', 'daraa', 'phone', 'منظومة زراعية مستقلة', 8000, 'USD', 'lost', 40),
    ('l10', 'نسرين بدر', 'damascus', 'calculator', 'منظومة 2 كيلو لشقة صغيرة', 18_000_000, 'SYP', 'new', 0),
    ('l11', 'مخبز الشام الآلي', 'damascus', 'referral', 'منظومة 20 كيلو لأفران كهربائية', 30000, 'USD', 'site_visit', 7),
    ('l12', 'طارق الجاسم', 'aleppo', 'whatsapp', 'تبديل إنفرتر قديم بهجين', 900, 'USD', 'won', 30),
    ('l13', 'هبة العلي', 'sweida', 'social', 'منظومة للمزرعة مع خزان', 6000, 'USD', 'negotiation', 16),
    ('l14', 'أحمد النجار', 'homs', 'website', 'استفسار عن الأسعار فقط', 3000, 'USD', 'lost', 35),
    ('l15', 'مستوصف الرحمة', 'hama', 'phone', 'منظومة احتياطية للأجهزة الطبية', 12000, 'USD', 'quoted', 10),
    ('l16', 'لؤي إسماعيل', 'latakia', 'calculator', 'منظومة 4 كيلو', 4500, 'USD', 'contacted', 3),
]
STAGE_PATH = ['new', 'contacted', 'site_visit', 'quoted', 'negotiation']
emit('\n-- ===== العملاء المحتملون =====')
for i, (key, name, gov, src, interest, val, cur, stage, age) in enumerate(LEADS):
    created = TODAY - timedelta(days=age + 3)
    ins('leads', {'id': uid(f'lead:{key}'), 'organization_id': ORG, 'name': name, 'phone': phone(40 + i), 'governorate': gov,
                  'source': src, 'interest': interest, 'expected_value': val, 'currency': cur, 'stage': 'new',
                  'expected_close_date': TODAY + timedelta(days=10 + i * 3) if stage not in ('won', 'lost') else None,
                  'notes': '', 'created_at': ts(created, 10 + i % 7)})
    # نشاطات يدوية
    acts = [('call', 'اتصال أولي — شرح الخيارات المتاحة وطلب تفاصيل الأحمال.')]
    if stage in ('site_visit', 'quoted', 'negotiation', 'won'):
        acts.append(('visit', 'كشف ميداني على الموقع: السطح مناسب، اتجاه جنوبي، لا ظلال.'))
    if stage in ('quoted', 'negotiation'):
        acts.append(('whatsapp', 'أُرسل عرض السعر عبر واتساب مع ملف PDF.'))
    if stage == 'negotiation':
        acts.append(('note', 'العميل يطلب خصماً إضافياً أو تقسيط الدفعة الثانية.'))
    for j, (atype, body) in enumerate(acts):
        ins('lead_activities', {'id': uid(f'act:{key}:{j}'), 'organization_id': ORG, 'lead_id': uid(f'lead:{key}'),
                                'activity_type': atype, 'body': body, 'created_at': ts(created + timedelta(days=j + 1), 12)})
    if stage != 'new':
        lost = 'السعر أعلى من ميزانية العميل' if key == 'l9' else ('اختار عرضاً أرخص من منافس' if stage == 'lost' else '')
        emit(f"UPDATE {S}.leads SET stage = {q(stage)}, lost_reason = {q(lost)} WHERE id = {q(uid(f'lead:{key}'))};")
        emit(f"UPDATE {S}.lead_activities SET created_at = {q(ts(created + timedelta(days=2), 13))} WHERE lead_id = {q(uid(f'lead:{key}'))} AND activity_type = 'stage_change';")
        if stage in ('won', 'lost'):
            emit(f"UPDATE {S}.leads SET closed_at = {q(ts(TODAY - timedelta(days=max(age - 10, 1)), 15))} WHERE id = {q(uid(f'lead:{key}'))};")

FOLLOW = [
    ('l1', None, 'اتصال لتحديد موعد الكشف', -2, 'pending'),
    ('l3', None, 'إرسال كتالوج الإنفرترات الهجينة', 0, 'pending'),
    ('l4', None, 'تجهيز دراسة الأحمال للمعمل', 1, 'pending'),
    ('l5', None, 'متابعة قرار العميل على العرض', 2, 'pending'),
    ('l6', None, 'اجتماع تفاوض مع الإدارة', 3, 'pending'),
    ('l8', None, 'تأكيد استلام العرض', -1, 'pending'),
    ('l11', None, 'زيارة ثانية مع المهندسة لينا', 5, 'pending'),
    ('l13', None, 'عرض خيار التقسيط', 7, 'pending'),
    ('l15', None, 'الرد على أسئلة المدير الطبي', 0, 'pending'),
    (None, 'c1', 'صيانة دورية — تنظيف الألواح', 12, 'pending'),
    (None, 'c5', 'عرض توسعة المنظومة للمعمل', 20, 'pending'),
    (None, 'c3', 'متابعة رضا العميل بعد شهر', -40, 'done'),
    (None, 'c7', 'تذكير بموعد فحص الإنفرتر', -15, 'done'),
    ('l9', None, 'محاولة أخيرة قبل الإغلاق', -30, 'cancelled'),
]
emit('\n-- ===== المتابعات =====')
for i, (lk, ck, title, offset, st) in enumerate(FOLLOW):
    due = ts(TODAY + timedelta(days=offset), 11 + i % 5)
    ins('follow_ups', {'id': uid(f'fu:{i}'), 'organization_id': ORG, 'lead_id': uid(f'lead:{lk}') if lk else None,
                       'customer_id': uid(f'cust:{ck}') if ck else None, 'title': title,
                       'note': 'أولوية عالية' if offset <= 0 and st == 'pending' else '', 'due_at': due, 'status': st,
                       'completed_at': due if st == 'done' else None, 'created_at': ts(TODAY + timedelta(days=min(offset, 0) - 5), 9)})

# ------------------------------------------------------------------
# عروض الأسعار (save_quote) + الحالات + تحويل المقبول لأمر بيع
# ------------------------------------------------------------------
QUOTES = [
    ('q1', 'lead', 'l1', 'منظومة سكنية 5 كيلوواط — ليثيوم', 'home5', 'USD', 'draft', 1),
    ('q2', 'lead', 'l2', 'منظومة اقتصادية 3 كيلوواط', 'home3', 'SYP', 'draft', 0),
    ('q3', 'lead', 'l5', 'منظومة ضخ مياه 10 كيلوواط', 'farm', 'USD', 'sent', 12),
    ('q4', 'lead', 'l8', 'منظومة روضة أطفال 5 كيلوواط', 'home5b', 'USD', 'sent', 9),
    ('q5', 'lead', 'l15', 'منظومة احتياطية لمستوصف 8 كيلوواط', 'shop8', 'USD', 'sent', 8),
    ('q6', 'lead', 'l6', 'منظومة سوبر ماركت 8 كيلوواط', 'shop8', 'USD', 'sent', 25),
    ('q7', 'cust', 'c5', 'توسعة منظومة معمل الشهباء', 'grid10', 'USD', 'accepted', 6),
    ('q8', 'lead', 'l13', 'منظومة مزرعة مستقلة', 'farm', 'SYP', 'sent', 14),
    ('q9', 'cust', 'c16', 'منظومة 5 كيلوواط — الشعلان', 'home5', 'SYP', 'accepted', 50),
    ('q10', 'lead', 'l9', 'منظومة زراعية — درعا', 'farm', 'USD', 'rejected', 45),
    ('q11', 'lead', 'l14', 'منظومة منزلية 3 كيلوواط', 'home3', 'SYP', 'rejected', 38),
    ('q12', 'cust', 'c12', 'منظومة فندق جبل العرب 8 كيلوواط', 'shop8', 'USD', 'accepted', 85),
]
emit('\n-- ===== عروض الأسعار =====')
lead_by_key = {l[0]: l for l in LEADS}
for i, (key, kind, target, title, kit, cur, status, age) in enumerate(QUOTES):
    issue = TODAY - timedelta(days=age)
    rate = rate_on(issue)
    if kind == 'lead':
        l = lead_by_key[target]
        who = {'lead_id': uid(f'lead:{target}'), 'recipient_name': l[1], 'recipient_phone': phone(40 + LEADS.index(l))}
    else:
        c = cust_by_key[target]
        who = {'customer_id': uid(f'cust:{target}'), 'recipient_name': c[3] or c[2], 'recipient_phone': phone(int(target[1:])), 'recipient_address': c[5]}
    payload = {**who, 'title': title, 'currency': cur, 'exchange_rate': rate if cur == 'USD' else None,
               'issue_date': str(issue), 'valid_until': str(issue + timedelta(days=15)),
               'discount_type': 'percent' if i % 3 == 0 else 'none', 'discount_value': 3 if i % 3 == 0 else 0, 'tax_rate': 0,
               'notes': 'الأسعار تشمل النقل ضمن المحافظة.', 'terms': '', 'items': kit_items(kit, cur, issue)}
    emit(f"INSERT INTO _demo_ids VALUES ({q('quote:' + key)}, {S}.save_quote({q(ORG)}, NULL, {q(payload)}));")
    qid = ref('quote:' + key)
    if status != 'draft':
        emit(f"SELECT {S}.set_quote_status({qid}, 'sent');")
    if status in ('accepted', 'rejected'):
        emit(f"SELECT {S}.set_quote_status({qid}, {q(status)});")
    emit(f"""UPDATE {S}.quotes SET created_at = {q(ts(issue, 10))},
  issued_at = CASE WHEN issued_at IS NULL THEN NULL ELSE {q(ts(issue, 11))} END,
  responded_at = CASE WHEN responded_at IS NULL THEN NULL ELSE {q(ts(min(issue + timedelta(days=4), TODAY), 14))} END
  WHERE id = {qid};""")
    if status == 'accepted' and key in ('q7', 'q9'):
        emit(f"INSERT INTO _demo_ids VALUES ({q('order:from-' + key)}, {S}.create_sale_from_quote({qid}));")
        oid = ref('order:from-' + key)
        conv = min(issue + timedelta(days=5), TODAY)
        emit(f"""SELECT {S}.record_payment({oid},
  (SELECT round(total_amount * 0.5, CASE currency WHEN 'SYP' THEN -3 ELSE 0 END) FROM {S}.orders WHERE id = {oid}),
  (SELECT currency FROM {S}.orders WHERE id = {oid}), NULL, 'bank_transfer', {q(conv)}, {q('حوالة ' + key.upper())}, 'دفعة أولى 50%');""")
        if key == 'q9':
            emit(f"SELECT {S}.set_order_status({oid}, 'shipped');")
        emit(f"UPDATE {S}.orders SET created_at = {q(ts(conv, 12))}, confirmed_at = {q(ts(conv, 12))}, shipped_at = CASE WHEN shipped_at IS NULL THEN NULL ELSE {q(ts(min(conv + timedelta(days=2), TODAY), 9))} END WHERE id = {oid};")
        emit(f"UPDATE {S}.inventory_movements SET created_at = {q(ts(conv, 12))} WHERE reference_id = {oid};")

# ------------------------------------------------------------------
# المشاريع (create_project) + المراحل والمهام والفريق
# ------------------------------------------------------------------
STAGES = ['الكشف والتصميم', 'التوريد', 'تركيب الهياكل والألواح', 'التمديدات واللوحات', 'التشغيل والاختبار', 'التسليم والتدريب']
PROJECTS = [
    # (key, order, name, system, kw, status, manager, members, stages_done)
    ('p1', 'o1', 'منظومة فيلا المزة — 5.8 kW', 'hybrid', 5.8, 'completed', 't1', ['t3', 't5', 't4'], 6),
    ('p2', 'o3', 'مطعم بيت جدي — 9.3 kW', 'hybrid', 9.3, 'completed', 't2', ['t3', 't5', 't4', 't7'], 6),
    ('p3', 'o5', 'معمل الشهباء — المرحلة الأولى', 'hybrid', 9.3, 'completed', 't2', ['t3', 't4', 't5'], 6),
    ('p4', 'o8', 'عيادات الشفاء — منظومة شبكية 11 kW', 'on_grid', 11.2, 'completed', 't1', ['t4', 't5'], 6),
    ('p5', 'o10', 'جمعية الريف — ضخ مياه سهل الغاب', 'off_grid', 9.9, 'in_progress', 't1', ['t3', 't5', 't7'], 4),
    ('p6', 'o14', 'مدرسة المستقبل — 11 kW', 'on_grid', 11.2, 'in_progress', 't2', ['t4', 't5', 't6'], 3),
    ('p7', 'o18', 'مزرعة تلكلخ — ضخ مياه', 'off_grid', 9.9, 'scheduled', 't1', ['t3', 't5'], 1),
    ('p8', 'o22', 'منزل الإنشاءات — حمص', 'hybrid', 5.3, 'planning', 't6', ['t5'], 0),
    ('p9', 'o23', 'فرع جرمانا التجاري — 9.3 kW', 'hybrid', 9.3, 'on_hold', 't2', ['t3', 't4'], 2),
]
order_day = {o[0]: o[2] for o in ORDERS}
order_cust = {o[0]: o[1] for o in ORDERS}
emit('\n-- ===== المشاريع =====')
for key, ok, name, system, kw, status, mgr, members, done in PROJECTS:
    start = order_day[ok] + timedelta(days=3)
    due = start + timedelta(days=21)
    c = cust_by_key[order_cust[ok]]
    payload = {'name': name, 'order_id': None, 'manager_id': uid(f'team:{mgr}'), 'system_type': system, 'capacity_kw': kw,
               'governorate': c[4], 'start_date': str(start), 'due_date': str(due), 'notes': 'مشروع عرض تجريبي', 'stages': STAGES}
    emit(f"INSERT INTO _demo_ids VALUES ({q('project:' + key)}, {S}.create_project({q(ORG)}, {q(payload)} || jsonb_build_object('order_id', {ref('order:' + ok)})));")
    pid = ref('project:' + key)
    for m in members:
        ins('project_members', {'organization_id': ORG, 'project_id': '__PID__', 'member_id': uid(f'team:{m}'), 'role_title': {
            't3': 'مشرف التركيب', 't4': 'كهربائي', 't5': 'فني تركيب', 't6': 'فني', 't7': 'نقل المعدات'}.get(m, 'عضو')})
        out[-1] = out[-1].replace("'__PID__'", pid)
    # المراحل المنجزة
    for n in range(done):
        when = ts(min(start + timedelta(days=n * 3 + 1), TODAY), 15)
        emit(f"UPDATE {S}.project_stages SET status = 'done', completed_at = {q(when)} WHERE project_id = {pid} AND position = {n + 1};")
    if 0 < done < len(STAGES) and status == 'in_progress':
        emit(f"UPDATE {S}.project_stages SET status = 'in_progress' WHERE project_id = {pid} AND position = {done + 1};")
    # مهام
    tasks = [
        ('تثبيت الهياكل على السطح', 't5', 'high', 'done' if done >= 3 else 'doing'),
        ('سحب الكابلات وتركيب اللوحة', 't4' if 't4' in members else members[0], 'normal', 'done' if done >= 4 else 'todo'),
        ('برمجة الإنفرتر وربط التطبيق', mgr, 'normal', 'done' if done >= 5 else 'todo'),
        ('تدريب العميل وتسليم الضمانات', mgr, 'low', 'done' if done >= 6 else 'todo'),
    ]
    if status == 'on_hold':
        tasks.append(('بانتظار موافقة البلدية على تعديل السطح', mgr, 'urgent', 'blocked'))
    for j, (title, who, prio, tst) in enumerate(tasks):
        if who not in members and who != mgr:
            who = mgr
        ins('project_tasks', {'organization_id': ORG, 'project_id': '__PID__', 'stage_id': None, 'title': title,
                              'assignee_id': uid(f'team:{who}'), 'priority': prio, 'status': tst,
                              'due_date': start + timedelta(days=4 + j * 4),
                              'completed_at': ts(min(start + timedelta(days=4 + j * 4), TODAY), 17) if tst == 'done' else None})
        out[-1] = out[-1].replace("'__PID__'", pid)
    # الحالة
    path = {'planning': [], 'scheduled': ['scheduled'], 'in_progress': ['in_progress'], 'on_hold': ['in_progress', 'on_hold'],
            'completed': ['in_progress', 'completed']}[status]
    for st in path:
        emit(f"SELECT {S}.set_project_status({pid}, {q(st)});")
    emit(f"""UPDATE {S}.projects SET created_at = {q(ts(order_day[ok] + timedelta(days=1), 10))},
  completed_at = CASE WHEN completed_at IS NULL THEN NULL ELSE {q(ts(min(due - timedelta(days=4), TODAY), 16))} END
  WHERE id = {pid};""")

# ------------------------------------------------------------------
# الضمانات
# ------------------------------------------------------------------
emit('\n-- ===== الضمانات =====')
WARR = [
    # (key, customer, project, item, serial, coverage, start, months, void)
    ('w1', 'c1', 'p1', 'ألواح Jinko Tiger Neo 580W × 10', 'JK580-2606-0412..0421', 'performance', date(2026, 6, 14), 360, None),
    ('w2', 'c1', 'p1', 'إنفرتر Growatt SPF 6000 ES Plus', 'GW6K-ES-24A11873', 'product', date(2026, 6, 14), 24, None),
    ('w3', 'c1', 'p1', 'بطاريات Pylontech US5000 × 2', 'PYL-US5-77120, PYL-US5-77121', 'product', date(2026, 6, 14), 120, None),
    ('w4', 'c1', 'p1', 'أعمال التركيب والتمديدات', '', 'installation', date(2026, 6, 14), 12, None),
    ('w5', 'c3', 'p2', 'إنفرتر Deye SUN-8K-SG04LP3', 'DY8K-2406-55102', 'product', date(2026, 7, 2), 60, None),
    ('w6', 'c3', 'p2', 'بطارية Felicity 10kWh', 'FLC-48200-90881', 'product', date(2026, 7, 2), 60, None),
    ('w7', 'c3', 'p2', 'ضمان شامل للمنظومة', '', 'full', date(2026, 7, 2), 12, None),
    ('w8', 'c5', 'p3', 'منظومة المعمل — ضمان شامل', '', 'full', date(2026, 7, 20), 24, None),
    ('w9', 'c7', 'p4', 'إنفرتر Huawei SUN2000-10KTL', 'HW10K-6T2290031', 'product', date(2026, 8, 14), 120, None),
    ('w10', 'c7', 'p4', 'أعمال التركيب', '', 'installation', date(2026, 8, 14), 12, None),
    ('w11', 'c2', None, 'إنفرتر Must PV1800 5.5kW', 'MST-PV18-12093', 'product', date(2026, 6, 20), 18, None),
    ('w12', 'c6', None, 'بطاريات Narada جل × 4', 'NAR-200-A11..A14', 'product', date(2025, 12, 10), 12, None),
    ('w13', 'c10', None, 'منظومة اللاذقية — تركيب', '', 'installation', date(2025, 11, 20), 12, None),
    ('w14', 'c4', None, 'إنفرتر Growatt SPF 6000 ES Plus', 'GW6K-ES-24A12011', 'product', date(2026, 7, 8), 24, 'رقم تسلسلي مكرر — أُدخل بالخطأ'),
    ('w15', 'c11', None, 'بطارية Pylontech US5000', 'PYL-US5-80455', 'product', date(2026, 9, 2), 120, None),
    ('w16', 'c13', None, 'بطاريات Deye SE-G5.1 × 2', 'DY-SEG5-30121..22', 'product', date(2026, 9, 18), 120, None),
    ('w17', 'c8', None, 'منظومة ضخ المياه — درعا', '', 'full', date(2025, 10, 5), 12, None),
]
for key, ck, pk, item, serial, cov, start, months, void in WARR:
    ins('warranties', {'id': uid(f'war:{key}'), 'organization_id': ORG, 'customer_id': uid(f'cust:{ck}'),
                       'project_id': None, 'item_name': item, 'serial_number': serial, 'coverage_type': cov,
                       'start_date': start, 'months': months, 'end_date': start, 'notes': '',
                       'created_at': ts(min(start + timedelta(days=1), TODAY), 12)})
    if pk:
        emit(f"UPDATE {S}.warranties SET project_id = {ref('project:' + pk)} WHERE id = {q(uid(f'war:{key}'))};")
    if void:
        emit(f"SELECT {S}.void_warranty({q(uid(f'war:{key}'))}, {q(void)});")

# ------------------------------------------------------------------
# تذاكر الصيانة
# ------------------------------------------------------------------
emit('\n-- ===== تذاكر الصيانة =====')
TICKETS = [
    # (key, customer, project, warranty, title, desc, category, type, priority, assignee, status_path, age, sched)
    ('k1', 'c1', 'p1', 'w2', 'الإنفرتر يعطي إنذار Fault 03', 'العميل أبلغ عن انطفاء متكرر مساءً مع رمز خطأ 03.', 'inverter', 'corrective', 'high', 't6', [('in_progress', ''), ('resolved', 'تحديث برنامج الإنفرتر وضبط إعدادات البطارية — عاد للعمل.'), ('closed', '')], 60, None),
    ('k2', 'c3', 'p2', 'w7', 'انخفاض إنتاج الألواح بشكل ملحوظ', 'الإنتاج انخفض 30% مقارنة بالشهر الماضي.', 'panels', 'corrective', 'normal', 't6', [('in_progress', ''), ('resolved', 'تنظيف الألواح من الغبار وإزالة ظل لافتة جديدة.')], 25, None),
    ('k3', 'c5', 'p3', 'w8', 'صيانة دورية ربع سنوية', 'فحص التوصيلات وتنظيف الألواح وفحص البطاريات.', 'inspection', 'preventive', 'normal', 't6', [], 2, 6),
    ('k4', 'c6', None, 'w12', 'بطارية لا تحتفظ بالشحن', 'البطاريات تفرغ بعد ساعتين فقط.', 'battery', 'corrective', 'urgent', 't6', [('waiting_parts', 'بانتظار وصول بطاريات بديلة من المورد.')], 6, None),
    ('k5', 'c7', 'p4', 'w9', 'انقطاع الاتصال بتطبيق المراقبة', 'التطبيق لا يعرض بيانات منذ أسبوع.', 'monitoring', 'corrective', 'low', 't6', [('in_progress', '')], 4, None),
    ('k6', 'c10', None, None, 'كابل مكشوف قرب الخزان', 'العميل لاحظ تلفاً في عزل الكابل.', 'wiring', 'corrective', 'high', 't4', [], 1, None),
    ('k7', 'c2', None, 'w11', 'صوت مرتفع من مروحة الإنفرتر', '', 'inverter', 'corrective', 'normal', 't6', [('in_progress', ''), ('resolved', 'تنظيف المروحة من الغبار وتبديل حامل مهترئ.'), ('closed', '')], 45, None),
    ('k8', 'c13', None, None, 'طلب تنظيف ألواح', 'تنظيف قبل فصل الشتاء.', 'cleaning', 'preventive', 'low', 't5', [], 3, 4),
    ('k9', 'c8', None, 'w17', 'المضخة لا تعمل صباحاً', 'المضخة تبدأ متأخرة ساعتين.', 'inverter', 'corrective', 'normal', 't6', [('cancelled', 'العميل حلّ المشكلة بنفسه — كان القاطع مفصولاً.')], 20, None),
    ('k10', 'c12', None, None, 'فحص المنظومة بعد عاصفة', 'رياح قوية في المنطقة — فحص الهياكل.', 'inspection', 'preventive', 'high', 't3', [('in_progress', '')], 2, -1),
]
for i, (key, ck, pk, wk, title, desc, cat, ttype, prio, who, path, age, sched) in enumerate(TICKETS):
    c = cust_by_key[ck]
    created = TODAY - timedelta(days=age)
    payload = {'title': title, 'description': desc, 'category': cat, 'ticket_type': ttype, 'priority': prio,
               'customer_id': uid(f'cust:{ck}'), 'warranty_id': uid(f'war:{wk}') if wk else None,
               'assignee_id': uid(f'team:{who}'), 'governorate': c[4], 'site_address': c[5],
               'scheduled_date': str(TODAY + timedelta(days=sched)) if sched is not None else None}
    extra = f" || jsonb_build_object('project_id', {ref('project:' + pk)})" if pk else ''
    emit(f"INSERT INTO _demo_ids VALUES ({q('ticket:' + key)}, {S}.create_ticket({q(ORG)}, {q(payload)}{extra}));")
    tid = ref('ticket:' + key)
    # المغلقة/الملغاة مجمّدة: نضبط التواريخ قبل الحالة النهائية
    terminal = [x for x in path if x[0] in ('closed', 'cancelled')]
    for st, note in path:
        if (st, note) not in terminal:
            emit(f"SELECT {S}.set_ticket_status({tid}, {q(st)}, {q(note)});")
    emit(f"""UPDATE {S}.maintenance_tickets SET created_at = {q(ts(created, 9 + i % 6))},
  resolved_at = CASE WHEN resolved_at IS NULL THEN NULL ELSE {q(ts(min(created + timedelta(days=3), TODAY), 15))} END,
  closed_at = CASE WHEN closed_at IS NULL THEN NULL ELSE {q(ts(min(created + timedelta(days=5), TODAY), 12))} END
  WHERE id = {tid};""")
    emit(f"""UPDATE {S}.ticket_events SET created_at = {q(ts(created, 9 + i % 6))} + (row_n * interval '1 day')
  FROM (SELECT id AS eid, row_number() OVER (ORDER BY created_at, id) - 1 AS row_n FROM {S}.ticket_events WHERE ticket_id = {tid}) x
  WHERE ticket_events.id = x.eid;""")
    for st, note in terminal:
        emit(f"SELECT {S}.set_ticket_status({tid}, {q(st)}, {q(note)});")

# ------------------------------------------------------------------
# المصاريف
# ------------------------------------------------------------------
emit('\n-- ===== المصاريف =====')
m = date(2026, 6, 1)
n = 0
while m <= TODAY:
    rows = [
        ('rent', 'إيجار المستودع والصالة', 4_500_000, 'SYP', 1, 'bank_transfer', None),
        ('salaries', 'رواتب الفريق الميداني', 18_000_000 + (m.month - 6) * 400_000, 'SYP', 28, 'cash', None),
        ('salaries', 'رواتب الإدارة والمبيعات', 9_500_000, 'SYP', 28, 'bank_transfer', None),
        ('fuel', 'مازوت سيارات النقل', 1_200_000 + (m.month * 70_000), 'SYP', 10, 'cash', None),
        ('transport', 'نقل بضاعة من المرفأ', 2_300_000, 'SYP', 14, 'cash', 'sup1'),
        ('utilities', 'كهرباء وإنترنت واتصالات', 650_000, 'SYP', 5, 'cash', None),
        ('marketing', 'إعلانات ممولة على فيسبوك وإنستغرام', 150, 'USD', 3, 'transfer_office', None),
        ('supplies', 'عدد ومستهلكات تركيب (براغي، روابط، أشرطة)', 900_000, 'SYP', 18, 'cash', 'sup2'),
    ]
    if m.month in (7, 10):
        rows.append(('maintenance', 'صيانة سيارة النقل', 2_800_000, 'SYP', 21, 'cash', None))
    if m.month == 9:
        rows.append(('taxes', 'رسوم وضرائب سنوية', 6_000_000, 'SYP', 15, 'bank_transfer', None))
    if m.month == 8:
        rows.append(('other', 'معرض الطاقة البديلة — حجز جناح', 400, 'USD', 24, 'cash', None))
    for cat, desc, amt, cur, dd, meth, sup in rows:
        day = date(m.year, m.month, dd)
        if day > TODAY:
            continue
        n += 1
        ins('expenses', {'id': uid(f'exp:{day}:{cat}:{n}'), 'organization_id': ORG, 'category': cat, 'description': desc,
                         'amount': amt, 'currency': cur, 'expense_date': day, 'payment_method': meth,
                         'supplier_id': uid(sup) if sup else None, 'reference': f'EXP-{day:%y%m}-{n:03d}',
                         'created_at': ts(day, 17)})
    m = date(m.year + (m.month // 12), m.month % 12 + 1, 1)

# ------------------------------------------------------------------
# تحقق نهائي داخل المعاملة
# ------------------------------------------------------------------
emit(f"""
DO $$
DECLARE v_bad int;
BEGIN
  SELECT count(*) INTO v_bad FROM {S}.orders o
   WHERE o.organization_id = {q(ORG)}
     AND o.paid_amount <> coalesce((SELECT sum(applied_amount) FROM {S}.payments p WHERE p.order_id = o.id AND p.voided_at IS NULL), 0);
  IF v_bad > 0 THEN RAISE EXCEPTION 'عدم تطابق المدفوعات: %', v_bad; END IF;

  SELECT count(*) INTO v_bad FROM {S}.products p
   WHERE p.organization_id = {q(ORG)}
     AND p.stock_quantity <> coalesce((SELECT sum(quantity_change) FROM {S}.inventory_movements m WHERE m.product_id = p.id), 0);
  IF v_bad > 0 THEN RAISE EXCEPTION 'عدم تطابق المخزون مع الحركات: %', v_bad; END IF;
END $$;

SELECT 'products' AS t, count(*) FROM {S}.products WHERE organization_id = {q(ORG)}
UNION ALL SELECT 'orders', count(*) FROM {S}.orders WHERE organization_id = {q(ORG)}
UNION ALL SELECT 'payments', count(*) FROM {S}.payments WHERE organization_id = {q(ORG)}
UNION ALL SELECT 'quotes', count(*) FROM {S}.quotes WHERE organization_id = {q(ORG)}
UNION ALL SELECT 'customers', count(*) FROM {S}.customers WHERE organization_id = {q(ORG)}
UNION ALL SELECT 'leads', count(*) FROM {S}.leads WHERE organization_id = {q(ORG)}
UNION ALL SELECT 'follow_ups', count(*) FROM {S}.follow_ups WHERE organization_id = {q(ORG)}
UNION ALL SELECT 'projects', count(*) FROM {S}.projects WHERE organization_id = {q(ORG)}
UNION ALL SELECT 'warranties', count(*) FROM {S}.warranties WHERE organization_id = {q(ORG)}
UNION ALL SELECT 'tickets', count(*) FROM {S}.maintenance_tickets WHERE organization_id = {q(ORG)}
UNION ALL SELECT 'expenses', count(*) FROM {S}.expenses WHERE organization_id = {q(ORG)}
UNION ALL SELECT 'exchange_rates', count(*) FROM {S}.exchange_rates WHERE organization_id = {q(ORG)}
UNION ALL SELECT 'movements', count(*) FROM {S}.inventory_movements WHERE organization_id = {q(ORG)};
""")
emit('COMMIT;')

with open('supabase/demo/demo_seed.sql', 'w', encoding='utf-8') as f:
    f.write('\n'.join(out) + '\n')
print(f'demo_seed.sql: {len(out)} statements, rate now {CUR_RATE}')
