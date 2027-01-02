-- Private bucket for scheduled GitHub Actions CSV telemetry snapshots.
-- Only server-side callers holding SUPABASE_SERVICE_ROLE_KEY may read or write objects.
do $$
begin
    if to_regclass('storage.buckets') is not null then
        insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
        values (
            'telemetry-csvs',
            'telemetry-csvs',
            false,
            10485760,
            array['text/csv', 'application/json']
        )
        on conflict (id) do update
        set
            public = false,
            file_size_limit = excluded.file_size_limit,
            allowed_mime_types = excluded.allowed_mime_types;
    end if;
end;
$$;

-- No public/anon/authenticated policies are created for this private bucket.
-- Service-role requests bypass RLS automatically in Supabase Storage.
