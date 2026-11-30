-- عدد الصفوف الدقيق لكل جدول في المخطط (قراءة فقط) — يُقارَن قبل النسخ وبعد الاستعادة.
select c.relname || E'\t' || (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'solar_energy_syria' and c.relkind = 'r'
 order by c.relname;
