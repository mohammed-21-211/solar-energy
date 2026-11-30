#!/usr/bin/env bash
# استعادة نسخة shams-pro-*.dump (بيانات فقط) إلى قاعدة هدف طُبّقت عليها ترحيلات المشروع 1–13.
# ⚠️ تُفرِّغ جداول solar_energy_syria في الهدف ثم تملؤها من النسخة. لا تشغّله على القاعدة الحيّة المشتركة؛
#    المسار الآمن: استعد أولاً إلى مشروع Supabase تجريبي/محلي، قارن الأعداد، ثم قرّر.
# الاستخدام: TARGET_DATABASE_URL='postgresql://...' ./supabase/backup/restore.sh ملف.dump --yes-truncate
set -euo pipefail

: "${TARGET_DATABASE_URL:?عيّن TARGET_DATABASE_URL (قاعدة الهدف)}"
FILE="${1:?مرّر مسار ملف .dump}"
if [[ "${2:-}" != "--yes-truncate" ]]; then
  echo "سيُفرَّغ كل جداول solar_energy_syria في الهدف قبل الاستعادة. أعد التشغيل مع --yes-truncate للتأكيد."
  exit 2
fi
[[ -f "$FILE.sha256" ]] && shasum -a 256 -c "$FILE.sha256"

# 1) الهدف يجب أن يحوي البنية: تحقق أن المخطط موجود
psql "$TARGET_DATABASE_URL" -X -v ON_ERROR_STOP=1 -tA -c "select 1 from pg_namespace where nspname='solar_energy_syria'" | grep -q 1 \
  || { echo "المخطط غير موجود في الهدف: طبّق supabase/migrations/*.sql بالترتيب أولاً"; exit 1; }

# 2) تفريغ ثم استعادة البيانات مع تعطيل المحفزات (حتى لا تُعاد حسابات/سجلات التدقيق ولا تُرفض صفوف مؤرشفة)
export PGOPTIONS='-c session_replication_role=replica'
TABLES="$(psql "$TARGET_DATABASE_URL" -X -tA -c "select string_agg(format('%I.%I', schemaname, tablename), ', ') from pg_tables where schemaname='solar_energy_syria'")"
psql "$TARGET_DATABASE_URL" -X -v ON_ERROR_STOP=1 -c "TRUNCATE $TABLES CASCADE"
pg_restore --dbname="$TARGET_DATABASE_URL" --data-only --no-owner --exit-on-error "$FILE"

# 3) عدّادات الهوية (identity): تُضبط على أعلى قيمة مستعادة
psql "$TARGET_DATABASE_URL" -X -v ON_ERROR_STOP=1 <<'SQL'
do $$ declare r record; begin
  for r in select c.relname t, a.attname col from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace
            where n.nspname='solar_energy_syria' and a.attidentity<>'' and not a.attisdropped loop
    execute format('select setval(pg_get_serial_sequence(%L, %L), greatest(coalesce((select max(%I) from solar_energy_syria.%I),0),1))',
                   'solar_energy_syria.'||r.t, r.col, r.col, r.t);
  end loop; end $$;
SQL

echo "تم. تحقق الآن:"
echo "  psql \"\$TARGET_DATABASE_URL\" -X -A -t -f supabase/backup/verify_counts.sql | diff - \"$FILE.counts.tsv\"   # لا فروق"
echo "  psql \"\$TARGET_DATABASE_URL\" -X -f supabase/checks/security_audit.sql                                        # لا صفوف"
