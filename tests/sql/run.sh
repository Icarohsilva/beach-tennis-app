#!/usr/bin/env bash
# Harness de testes SQL: sobe um Postgres descartável, aplica o stub do schema do
# Supabase + as migrações novas (202612*, a partir de FIRST_MIGRATION) e roda cada
# tests/sql/*.test.sql numa base recriada. TODA migração do glob roda em TODA base de teste
# (depois só do stub e da semente daquele teste): migração nova tem de aplicar no stub,
# referenciar só o que ele tem e guardar com `to_regclass` o que mexe em tabela que ele não tem.
# Sem credenciais do Supabase: é a única verificação de banco local.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PG_BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
PORT=54329
TMP="$(mktemp -d)"
DATA="$TMP/data"
SOCK="$TMP/sock"
mkdir -p "$SOCK"

# initdb/postgres se recusam a rodar como root: troca de usuário quando preciso.
RUN=()
if [ "$(id -u)" = "0" ]; then
  chown postgres "$TMP" "$SOCK"
  chmod 755 "$TMP"
  RUN=(runuser -u postgres --)
fi

cleanup() {
  "${RUN[@]}" "$PG_BIN/pg_ctl" -D "$DATA" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

"${RUN[@]}" "$PG_BIN/initdb" -D "$DATA" -U postgres --auth=trust >/dev/null || exit 1
"${RUN[@]}" "$PG_BIN/pg_ctl" -D "$DATA" -w -l "$TMP/pg.log" \
  -o "-p $PORT -k $SOCK -c listen_addresses=''" start >/dev/null || { cat "$TMP/pg.log"; exit 1; }

# psql é cliente: pode rodar como root (arquivos lidos por ele, não pelo servidor).
psql_db() { local db="$1"; shift; PGOPTIONS="-c client_min_messages=warning" "$PG_BIN/psql" -X -q -v ON_ERROR_STOP=1 -h "$SOCK" -p $PORT -U postgres -d "$db" "$@"; }

# Primeira migração que o stub sabe aplicar. As anteriores do mesmo mês (20261202, 20261207) mexem
# em tabelas que ele não tem (platform_admin_audit_log...) e não são o que estes testes provam:
# `202612*` só vale a partir daqui. Tudo que vier depois entra sem mexer neste arquivo.
FIRST_MIGRATION=20261208120000

fail=0
shopt -s nullglob
tests=("$ROOT"/tests/sql/*.test.sql)
if [ ${#tests[@]} -eq 0 ]; then echo "nenhum teste em tests/sql"; exit 1; fi

for t in "${tests[@]}"; do
  name="$(basename "$t" .test.sql)"
  db="t_${name//[^a-zA-Z0-9]/_}"
  psql_db postgres -c "drop database if exists $db" -c "create database $db" || { fail=1; continue; }
  ok=1
  psql_db "$db" -f "$ROOT/tests/sql/stub_schema.sql" || ok=0
  seed="$ROOT/tests/sql/$name.seed.sql"
  if [ $ok = 1 ] && [ -f "$seed" ]; then psql_db "$db" -f "$seed" || ok=0; fi
  if [ $ok = 1 ]; then
    for m in "$ROOT"/supabase/migrations/202612*.sql; do
      [[ "$(basename "$m")" < "$FIRST_MIGRATION" ]] && continue
      psql_db "$db" -f "$m" || { ok=0; echo "migração falhou: $m"; break; }
    done
  fi
  # O teste roda com a conexão exportada (PGHOST/PGPORT/PGUSER/PGDATABASE), o `psql` e a pasta dos
  # scripts auxiliares: um .test.sql não abre sessões, mas pode disparar `\!` com dois `psql` em
  # paralelo (a corrida da posse da vaga, em duelos.test.sql) contra a MESMA base de teste.
  if [ $ok = 1 ]; then
    PGHOST="$SOCK" PGPORT=$PORT PGUSER=postgres PGDATABASE="$db" \
      PSQL="$PG_BIN/psql" SQL_DIR="$ROOT/tests/sql" \
      psql_db "$db" -f "$t" || ok=0
  fi
  if [ $ok = 1 ]; then echo "$name.test.sql ... ok"; else echo "$name.test.sql ... FAIL"; fail=1; fi
done

exit $fail
