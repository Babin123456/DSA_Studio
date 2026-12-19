#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
  echo "::error::Set SUPABASE_DB_URL to the Supabase Session pooler connection string."
  exit 1
fi

history=$(supabase migration list --remote="$SUPABASE_DB_URL")
applied_versions=$(awk -F '│|[|]' 'NF >= 3 {
  gsub(/[[:space:]]/, "", $2)
  if ($2 ~ /^[0-9]+$/) print $2
}' <<< "$history")

workdir=$(mktemp -d)
mkdir -p "$workdir/supabase/migrations"
cp supabase/config.jsonc "$workdir/supabase/"

# Keep tracked history visible to the CLI while limiting pending work to telemetry.
for migration in supabase/migrations/*.sql; do
  name=${migration##*/}
  version=${name%%_*}
  case "$name" in
    *_telemetry*.sql|*_add_vercel_speed_insights.sql|*_create_referral_analytics.sql)
      cp "$migration" "$workdir/supabase/migrations/"
      ;;
    *)
      if grep -qxF "$version" <<< "$applied_versions"; then
        cp "$migration" "$workdir/supabase/migrations/"
      fi
      ;;
  esac
done

supabase db push --yes --include-all --remote="$SUPABASE_DB_URL" --workdir "$workdir"
