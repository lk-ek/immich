#!/usr/bin/env bash
if [[ ${1:-} == run && $# -eq 1 ]]; then
  exec node ./dist/bin/migrate.js
fi

exec sql-tools -u "${DB_URL:-postgres://postgres:postgres@localhost:5432/immich}" --ignore-prefix futo_backups_ migrations "$@"
