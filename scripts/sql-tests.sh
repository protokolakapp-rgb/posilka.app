#!/usr/bin/env bash
# SQL testy databáze: všechny migrace na čistém Postgresu (napodobené auth / storage / pg_net ze Supabase)
# a testy pravidel přístupu a funkcí v supabase/tests/sql. Každý test očekává přesný počet chyb
# (odmítnuté pokusy = ERROR); jiný počet = něco se změnilo. Nakonec se ověří, že mezipaměť XP (xp_daily)
# sedí s plným výpočtem.
#
# Spuštění: PGHOST=localhost PGUSER=postgres PGPASSWORD=… bash scripts/sql-tests.sh
# (v GitHub Actions: workflow „Kontrola – PR“). Potřebuje psql a Postgres 16+.
set -uo pipefail
export PGOPTIONS="${PGOPTIONS:-} -c client_min_messages=warning"
cd "$(dirname "$0")/.."
Q="psql -X -q -v ON_ERROR_STOP=0"
QS="psql -X -q -v ON_ERROR_STOP=1"
T=supabase/tests
fail=0

# role ze Supabase (v čistém Postgresu nejsou)
$QS -d postgres -c "do \$\$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end \$\$;" || exit 1

# šablona: napodobeniny + všechny migrace (jednou), testy pak dostanou kopii
$QS -d postgres -c "drop database if exists posilka_tpl" -c "create database posilka_tpl" >/dev/null || exit 1
for f in $T/setup/*.sql supabase/migrations/*.sql; do
  if ! $QS -d posilka_tpl -f "$f" >/dev/null 2>/tmp/sqlt_err.txt; then
    echo "::error::Migrace selhala: $f"; cat /tmp/sqlt_err.txt; exit 1
  fi
done
$QS -d posilka_tpl -c "update app_modules set enabled = true where key = 'trainers'" >/dev/null   # testy trenérů
echo "migrace OK ($(ls supabase/migrations/*.sql | wc -l))"

fresh() { $QS -d postgres -c "drop database if exists $1" -c "create database $1 template posilka_tpl" >/dev/null; }
check() {   # check <název> <db> <soubor> <očekávané chyby>
  local n; n=$($Q -d "$2" -f "$3" 2>&1 | grep -c "ERROR")
  if [ "$n" = "$4" ]; then echo "ok $1"; else echo "::error::$1: $n chyb (čekáno $4)"; fail=1; fi
}
xp() {
  local r; r=$($Q -d "$2" -f $T/xpcheck.sql 2>&1 | tr -d ' ' | grep -v '^$')
  [ "$r" = "XPDIFF0" ] || { echo "::error::$1: mezipaměť XP nesedí ($r)"; fail=1; }
}

# testy 1–14 běží po sobě v jedné databázi (navazují na sebe)
fresh posilka_seq
for p in test:14 test2:8 test3:5 test4:5 test5:16 test6:7 test7:4 test8:2 test14:3; do
  check "${p%%:*}" posilka_seq "$T/sql/${p%%:*}.sql" "${p##*:}"
done
xp seq posilka_seq

# ostatní každý ve vlastní databázi
for p in test15:14 test16:4 test17:12 test18:5 test19:8 test20:3 test21:4 test22:9 test23:13 test24:5 test25:5 test26:4 \
         test27:8 test28:13 test29:6 test30:6 test31:11 test32:3 test33:2 test34:8 test35:2 test36:8 test37:14 test38:3 \
         test39:2 test40:6 test41:8 test42:6 test43:14 test44:4 test45:2 test46:2 test47:1 test48:12 test49:13 test50:12 test51:10 test52:12 test53:8 test54:3 test55:4 test56:1 test57:2 test58:5 test59:1 test60:7 test61:1 test62:10 test63:4 test64:8 test65:6 test66:6 test67:8 test68:7 test69:8 test70:3 test71:5 test72:8 test73:4 test74:8 test75:3; do
  t=${p%%:*}; fresh "posilka_$t"
  check "$t" "posilka_$t" "$T/sql/$t.sql" "${p##*:}"
  xp "$t" "posilka_$t"
  $QS -d postgres -c "drop database posilka_$t" >/dev/null
done

[ $fail = 0 ] && echo "SQL testy OK" || echo "SQL testy: CHYBY"
exit $fail
