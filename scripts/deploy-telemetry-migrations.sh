#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
  echo "::error::Set SUPABASE_DB_URL to the Supabase Session pooler connection string."
  exit 1
fi

workdir=$(mktemp -d)
mkdir -p "$workdir/supabase/migrations"
cp supabase/config.jsonc "$workdir/supabase/"

# Fetch the applied history into the temporary project so the CLI can match it.
supabase migration fetch --yes --remote="$SUPABASE_DB_URL" --workdir "$workdir"

for migration in supabase/migrations/*.sql; do
  name=${migration##*/}
  version=${name%%_*}
  case "$name" in
    *_telemetry*.sql|*_add_vercel_speed_insights.sql|*_create_referral_analytics.sql)
      if ! compgen -G "$workdir/supabase/migrations/${version}_*.sql" > /dev/null; then
        cp "$migration" "$workdir/supabase/migrations/"
      fi
      ;;
  esac
done

supabase db push --yes --include-all --remote="$SUPABASE_DB_URL" --workdir "$workdir"
