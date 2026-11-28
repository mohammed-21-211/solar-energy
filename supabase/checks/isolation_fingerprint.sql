-- بصمة كائنات التطبيقات الأخرى على القاعدة المشتركة (قراءة فقط).
-- شغّلها قبل أي ترحيل وبعده: supabase db query --linked -f supabase/checks/isolation_fingerprint.sql
-- يجب أن تتطابق النتيجتان تماماً.
select
 (select md5(string_agg(schemaname||'.'||tablename||'.'||policyname||coalesce(qual,'')||coalesce(with_check,''), '|' order by 1)) from pg_policies where schemaname<>'solar_energy_syria') as policies_md5,
 (select md5(string_agg(n.nspname||'.'||p.proname||md5(coalesce(p.prosrc,'')), '|' order by 1)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not in ('pg_catalog','information_schema','solar_energy_syria')) as funcs_md5,
 (select md5(string_agg(table_schema||'.'||table_name||'.'||column_name||data_type, '|' order by 1)) from information_schema.columns where table_schema not in ('pg_catalog','information_schema','solar_energy_syria')) as columns_md5,
 (select md5(string_agg(event_object_schema||'.'||event_object_table||'.'||trigger_name, '|' order by 1)) from information_schema.triggers where event_object_schema<>'solar_energy_syria') as triggers_md5,
 (select md5(string_agg(nspname||':'||coalesce(nspacl::text,''), '|' order by 1)) from pg_namespace where nspname<>'solar_energy_syria') as schemas_md5;
