#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/server/src/"{utils,repositories,schema/migrations}
cp private-albums-test.mjs private-albums-check.sql "$work/"
cp server/src/utils/private-{access,visibility}.ts "$work/server/src/utils/"
cp server/src/repositories/private-library.repository.ts "$work/server/src/repositories/"
cp server/src/schema/migrations/*-Private*.ts "$work/server/src/schema/migrations/"
cd "$work"
echo '{"type":"module","private":true}' > package.json
npm install --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.3 kysely@0.29.5 @nestjs/common@11.2.12 reflect-metadata@0.2.2 rxjs@7.8.2
node private-albums-test.mjs
