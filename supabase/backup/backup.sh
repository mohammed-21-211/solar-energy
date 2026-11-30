#!/usr/bin/env bash
# نسخ احتياطي لبيانات مخطط solar_energy_syria وحده — لا يلمس public/auth ولا تطبيقات القاعدة المشتركة.
# البنية (الجداول والسياسات والدوال والصلاحيات) مصدرها ملفات supabase/migrations وهي مُختبرة؛ فالنسخة بيانات فقط
# (+ نسخة بنية مرجعية للمقارنة). هكذا لا تتسرّب صلاحيات قديمة ولا يعاد إنشاء ما يخالف الترحيلات.
# المتطلبات: pg_dump/psql (PostgreSQL client 15+) وسلسلة اتصال في DATABASE_URL.
# الاستخدام:  DATABASE_URL='postgresql://...' ./supabase/backup/backup.sh [مجلد_الإخراج]
set -euo pipefail

: "${DATABASE_URL:?عيّن DATABASE_URL (سلسلة الاتصال المباشرة بالقاعدة)}"
OUT_DIR="${1:-backups}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$OUT_DIR/shams-pro-$STAMP.dump"
mkdir -p "$OUT_DIR"

pg_dump "$DATABASE_URL" --schema=solar_energy_syria --data-only --no-owner --no-privileges -Fc -f "$FILE"
pg_dump "$DATABASE_URL" --schema=solar_energy_syria --schema-only --no-owner --no-privileges -f "$FILE.schema.sql"
psql "$DATABASE_URL" -X -A -t -f "$(dirname "$0")/verify_counts.sql" > "$FILE.counts.tsv"
shasum -a 256 "$FILE" > "$FILE.sha256"

echo "تم: $FILE ($(du -h "$FILE" | cut -f1)) — $(wc -l < "$FILE.counts.tsv") جدولاً في ملف الأعداد"
echo "⚠️ الملف يحوي بيانات العملاء والتكاليف: احفظه مشفّراً خارج المستودع (لا تضعه في git)."
