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

scope=${1:-telemetry}
case "$scope" in
  telemetry|community|progress) ;;
  *) echo "::error::Unknown migration scope." && exit 1 ;;
esac

for migration in supabase/migrations/*.sql; do
  name=${migration##*/}
  version=${name%%_*}
  case "$scope/$name" in
    telemetry/*_telemetry*.sql|telemetry/*_add_vercel_speed_insights.sql|telemetry/*_create_referral_analytics.sql|community/*_community_program.sql|community/*_community_contributors.sql|community/*_community_leaderboard.sql|progress/20261221120000_schedule_progress_reviews.sql)
      if ! compgen -G "$workdir/supabase/migrations/${version}_*.sql" > /dev/null; then
        cp "$migration" "$workdir/supabase/migrations/"
      fi
      ;;
  esac
done

supabase db push --yes --include-all --remote="$SUPABASE_DB_URL" --workdir "$workdir"
